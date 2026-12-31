-- ============================================================================
-- PuntualPOS — Seguridad Integral de Caja, PIN Inteligente, PIN Master,
-- Turnos Blindados, Auditoría y Multi-Caja (30–40+ Negocios en Paralelo)
-- Ejecutar en Supabase -> SQL Editor (100% idempotente, no borra datos).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. CONFIGURACIÓN DE SEGURIDAD EN ORGANIZATIONS
-- ============================================================================

alter table public.organizations
  add column if not exists cash_security_config jsonb not null default '{}'::jsonb;

-- Actualizar rpc_patch_organization_config para permitir cash_security_config
create or replace function public.rpc_patch_organization_config(
  p_org_id uuid,
  p_column text,
  p_patch jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_allowed text[] := array[
    'devices_config', 'clip_config', 'tickets_config', 'sales_config',
    'quotes_config', 'product_prefs', 'customer_prefs', 'recharges_config',
    'banking_prefs', 'whatsapp_config', 'catalog_config', 'wallet_config',
    'bank_transfer_info', 'setup_tasks', 'cash_security_config'
  ];
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para modificar esta organización';
  end if;

  if not (p_column = any(v_allowed)) then
    raise exception 'Columna de configuración no permitida: %', p_column;
  end if;

  execute format(
    'update public.organizations set %I = coalesce(%I, ''{}''::jsonb) || $1 where id = $2 returning %I',
    p_column, p_column, p_column
  )
  into v_result
  using coalesce(p_patch, '{}'::jsonb), p_org_id;

  return coalesce(v_result, '{}'::jsonb);
end;
$$;

grant execute on function public.rpc_patch_organization_config to authenticated;

-- ============================================================================
-- 2. PIN DE 4 DÍGITOS, PIN MASTER Y BLOQUEO ANTI-FUERZA BRUTA EN MIEMBROS
-- ============================================================================

alter table public.organization_members
  add column if not exists pin_hash text,
  add column if not exists is_pin_master boolean not null default false,
  add column if not exists max_discount_percent numeric(5,2),
  add column if not exists pin_failed_attempts integer not null default 0,
  add column if not exists pin_locked_until timestamptz;

-- Por defecto, propietarios son autorizadores PIN Master
update public.organization_members
set is_pin_master = true
where role = 'propietario' and is_pin_master = false;

-- ============================================================================
-- 3. TURNOS DE CAJA BLINDADOS (DEVICE ID, HEARTBEAT, CIERRE FORZADO, SHIFT_ID)
-- ============================================================================

alter table public.cash_register_sessions
  add column if not exists device_id text,
  add column if not exists device_label text,
  add column if not exists last_seen_at timestamptz default now(),
  add column if not exists forced_closed boolean not null default false,
  add column if not exists forced_by_name text,
  add column if not exists conflict_status text check (conflict_status in ('none', 'offline_conflict', 'resolved')) default 'none';

alter table public.sales
  add column if not exists shift_id uuid references public.cash_register_sessions(id) on delete set null;

alter table public.money_movements
  add column if not exists shift_id uuid references public.cash_register_sessions(id) on delete set null;

create index if not exists idx_cash_sessions_org_user_open
  on public.cash_register_sessions(organization_id, opened_by_user_id)
  where status = 'open';

create index if not exists idx_sales_org_shift
  on public.sales(organization_id, shift_id)
  where shift_id is not null;

create index if not exists idx_money_movements_org_shift
  on public.money_movements(organization_id, shift_id)
  where shift_id is not null;

-- ============================================================================
-- 4. BITÁCORA DE AUDITORÍA DE SEGURIDAD (SECURITY_AUDIT_LOGS)
-- ============================================================================

create table if not exists public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_name text not null default '',
  register_name text not null default 'Caja Principal',
  shift_id uuid references public.cash_register_sessions(id) on delete set null,
  action text not null,
  severity text not null check (severity in ('info', 'warning', 'critical')) default 'info',
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  authorized_by_user_id uuid references public.profiles(id) on delete set null,
  authorized_by_name text,
  reason text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_security_audit_org_created
  on public.security_audit_logs(organization_id, created_at desc);

alter table public.security_audit_logs enable row level security;

drop policy if exists "security_audit_org_member_select" on public.security_audit_logs;
create policy "security_audit_org_member_select" on public.security_audit_logs
  for select to authenticated
  using (public.is_org_member(organization_id));

drop policy if exists "security_audit_org_member_insert" on public.security_audit_logs;
create policy "security_audit_org_member_insert" on public.security_audit_logs
  for insert to authenticated
  with check (public.is_org_member(organization_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.security_audit_logs;
  end if;
exception when duplicate_object then
  null;
end $$;

-- ============================================================================
-- 5. RPCs DE PIN SEGURO (ESTABLECER, VERIFICAR, BLOQUEAR 10 INTENTOS / 10 MIN)
-- ============================================================================

create or replace function public.rpc_set_member_pin(
  p_org_id uuid,
  p_member_id uuid,
  p_pin_hash text,
  p_is_pin_master boolean default null,
  p_max_discount_percent numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target_user_id uuid;
begin
  select user_id into v_target_user_id
  from public.organization_members
  where id = p_member_id and organization_id = p_org_id;

  if v_target_user_id is null then
    raise exception 'Miembro no encontrado';
  end if;

  if not public.is_org_admin(p_org_id) and v_target_user_id <> (select auth.uid()) then
    raise exception 'No autorizado para configurar este PIN';
  end if;

  update public.organization_members
  set pin_hash = case when p_pin_hash is null or trim(p_pin_hash) = '' then null else trim(p_pin_hash) end,
      is_pin_master = coalesce(p_is_pin_master, is_pin_master),
      max_discount_percent = p_max_discount_percent,
      pin_failed_attempts = 0,
      pin_locked_until = null
  where id = p_member_id and organization_id = p_org_id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.rpc_set_member_pin to authenticated;

create or replace function public.rpc_verify_security_pin(
  p_org_id uuid,
  p_pin_hash text,
  p_mode text default 'unlock', -- 'unlock' (usuario actual) | 'master' (cualquier autorizador master)
  p_max_attempts integer default 10,
  p_lockout_minutes integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_self record;
  v_master record;
  v_attempts integer;
  v_locked_until timestamptz;
  v_max integer := greatest(3, coalesce(p_max_attempts, 10));
  v_lock_mins integer := greatest(1, coalesce(p_lockout_minutes, 10));
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado';
  end if;

  select m.id, m.user_id, m.role, m.pin_hash, m.is_pin_master, m.pin_failed_attempts, m.pin_locked_until,
         coalesce(nullif(trim(p.first_name || ' ' || p.last_name), ''), p.email, 'Usuario') as full_name
  into v_self
  from public.organization_members m
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org_id
    and m.user_id = v_uid
    and m.active = true
  limit 1;

  if v_self.id is null then
    return jsonb_build_object('ok', false, 'error', 'Membresía no encontrada');
  end if;

  -- 1. Si el modo es 'master', verificar si coincide con algún autorizador Master (también permite desbloqueo de emergencia)
  if p_mode = 'master' then
    select m.id, m.user_id, m.role,
           coalesce(nullif(trim(p.first_name || ' ' || p.last_name), ''), p.email, 'Supervisor') as full_name
    into v_master
    from public.organization_members m
    left join public.profiles p on p.id = m.user_id
    where m.organization_id = p_org_id
      and m.active = true
      and (m.is_pin_master = true or m.role = 'propietario')
      and m.pin_hash is not null
      and m.pin_hash = p_pin_hash
    limit 1;

    if v_master.id is not null then
      -- Si un Master desbloquea de emergencia, limpiar bloqueo del usuario actual
      update public.organization_members
      set pin_failed_attempts = 0, pin_locked_until = null
      where id = v_self.id;

      return jsonb_build_object(
        'ok', true,
        'authorizedByUserId', v_master.user_id,
        'authorizedByName', v_master.full_name,
        'role', v_master.role
      );
    end if;

    return jsonb_build_object('ok', false, 'error', 'PIN Master incorrecto');
  end if;

  -- 2. Modo 'unlock': revisar si la caja/usuario está en penalización de 10 minutos
  if v_self.pin_locked_until is not null and v_self.pin_locked_until > now() then
    return jsonb_build_object(
      'ok', false,
      'locked', true,
      'lockedUntil', v_self.pin_locked_until,
      'remainingAttempts', 0,
      'error', 'Caja bloqueada temporalmente por exceso de intentos'
    );
  end if;

  -- Coincidencia directa con el usuario actual o con un PIN Master (emergencia)
  if v_self.pin_hash is not null and v_self.pin_hash = p_pin_hash then
    update public.organization_members
    set pin_failed_attempts = 0, pin_locked_until = null
    where id = v_self.id;

    return jsonb_build_object(
      'ok', true,
      'authorizedByUserId', v_self.user_id,
      'authorizedByName', v_self.full_name,
      'isMasterOverride', false
    );
  end if;

  select m.id, m.user_id,
         coalesce(nullif(trim(p.first_name || ' ' || p.last_name), ''), p.email, 'Supervisor') as full_name
  into v_master
  from public.organization_members m
  left join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org_id
    and m.active = true
    and (m.is_pin_master = true or m.role = 'propietario')
    and m.pin_hash is not null
    and m.pin_hash = p_pin_hash
  limit 1;

  if v_master.id is not null then
    update public.organization_members
    set pin_failed_attempts = 0, pin_locked_until = null
    where id = v_self.id;

    return jsonb_build_object(
      'ok', true,
      'authorizedByUserId', v_master.user_id,
      'authorizedByName', v_master.full_name,
      'isMasterOverride', true
    );
  end if;

  -- Fallo de PIN: incrementar intentos y aplicar bloqueo si llega al límite
  v_attempts := coalesce(v_self.pin_failed_attempts, 0) + 1;
  if v_attempts >= v_max then
    v_locked_until := now() + make_interval(mins => v_lock_mins);
    update public.organization_members
    set pin_failed_attempts = v_attempts,
        pin_locked_until = v_locked_until
    where id = v_self.id;

    return jsonb_build_object(
      'ok', false,
      'locked', true,
      'lockedUntil', v_locked_until,
      'attempts', v_attempts,
      'remainingAttempts', 0,
      'error', format('Límite de %s intentos alcanzado. Caja bloqueada por %s minutos.', v_max, v_lock_mins)
    );
  else
    update public.organization_members
    set pin_failed_attempts = v_attempts
    where id = v_self.id;

    return jsonb_build_object(
      'ok', false,
      'locked', false,
      'attempts', v_attempts,
      'remainingAttempts', greatest(0, v_max - v_attempts),
      'error', format('PIN incorrecto. Te quedan %s intentos.', greatest(0, v_max - v_attempts))
    );
  end if;
end;
$$;

grant execute on function public.rpc_verify_security_pin to authenticated;

-- ============================================================================
-- 6. ACTUALIZAR rpc_open_cash_shift (1 TURNO POR USUARIO + DEVICE ID + FONDO > 0)
-- ============================================================================

-- Eliminar firma anterior de 8 parámetros para evitar sobrecarga ambigua en PostgreSQL/PostgREST
drop function if exists public.rpc_open_cash_shift(uuid, uuid, text, text, numeric, text, text, uuid);

create or replace function public.rpc_open_cash_shift(
  p_org_id uuid,
  p_branch_id uuid,
  p_register_name text,
  p_user_name text,
  p_opening_cash numeric default 0,
  p_notes text default null,
  p_idempotency_key text default null,
  p_session_id uuid default null,
  p_device_id text default null,
  p_device_label text default null,
  p_master_override_by text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_reg text := coalesce(nullif(trim(p_register_name), ''), 'Caja Principal');
  v_existing record;
  v_user_open record;
  v_sec jsonb;
  v_allow_zero boolean := true;
  v_one_per_user boolean := true;
  v_session_id uuid;
  v_cash numeric := round(greatest(0, coalesce(p_opening_cash, 0)), 2);
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para abrir turno en esta organización';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select coalesce(cash_security_config, '{}'::jsonb) into v_sec
  from public.organizations
  where id = p_org_id;

  v_allow_zero := coalesce((v_sec->>'allowZeroOpeningCash')::boolean, true);
  v_one_per_user := coalesce((v_sec->>'oneOpenShiftPerUser')::boolean, true);

  -- Validar fondo inicial en $0 si la organización no lo permite (salvo PIN Master)
  if v_cash <= 0 and not v_allow_zero and coalesce(trim(p_master_override_by), '') = '' then
    raise exception 'OPENING_CASH_REQUIRED:Se requiere un fondo inicial mayor a $0.00 MXN o autorización con PIN Master.';
  end if;

  -- Validar que no exista turno abierto en la misma caja
  select id, opened_by_name, opened_at, device_label into v_existing
  from public.cash_register_sessions
  where organization_id = p_org_id
    and branch_id = p_branch_id
    and register_name = v_reg
    and status = 'open'
  limit 1;

  if v_existing.id is not null then
    raise exception 'SHIFT_ALREADY_OPEN:Ya existe un turno abierto en % por % (Terminal: %)',
      v_reg,
      coalesce(v_existing.opened_by_name, 'otro cajero'),
      coalesce(nullif(v_existing.device_label, ''), 'No especificada');
  end if;

  -- Validar regla: máximo 1 turno abierto por usuario entre sucursales/cajas
  if v_one_per_user and coalesce(trim(p_master_override_by), '') = '' then
    select cs.id, cs.register_name, b.name as branch_name
    into v_user_open
    from public.cash_register_sessions cs
    join public.branches b on b.id = cs.branch_id
    where cs.organization_id = p_org_id
      and cs.opened_by_user_id = (select auth.uid())
      and cs.status = 'open'
    limit 1;

    if v_user_open.id is not null then
      raise exception 'USER_ALREADY_HAS_OPEN_SHIFT:Ya tienes un turno abierto en % (%). Ciérralo antes de abrir otra caja.',
        v_user_open.register_name, v_user_open.branch_name;
    end if;
  end if;

  insert into public.cash_register_sessions (
    id, organization_id, branch_id, register_name, status,
    opened_by_user_id, opened_by_name, opening_cash, opening_notes, opened_at,
    device_id, device_label, last_seen_at
  ) values (
    coalesce(p_session_id, gen_random_uuid()),
    p_org_id, p_branch_id, v_reg, 'open',
    (select auth.uid()), coalesce(nullif(trim(p_user_name), ''), 'Cajero'),
    v_cash, p_notes, now(),
    p_device_id, p_device_label, now()
  ) returning id into v_session_id;

  if v_cash > 0 then
    insert into public.money_movements (
      organization_id, branch_id, register_name, shift_id, concept, method, type, category, amount, user_name
    ) values (
      p_org_id, p_branch_id, v_reg, v_session_id,
      'Apertura de turno (Fondo inicial)', 'Efectivo', 'entrada', 'inicio',
      v_cash, coalesce(nullif(trim(p_user_name), ''), 'Cajero')
    );
  end if;

  v_result := jsonb_build_object(
    'sessionId', v_session_id,
    'registerName', v_reg,
    'openingCash', v_cash,
    'status', 'open'
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'open_cash_shift', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_open_cash_shift(
  uuid, uuid, text, text, numeric, text, text, uuid, text, text, text
) to authenticated;

-- ============================================================================
-- 7. RPC: HEARTBEAT DE TURNO Y CIERRE FORZADO / TRANSFERENCIA TRAS APAGÓN
-- ============================================================================

create or replace function public.rpc_heartbeat_cash_shift(
  p_org_id uuid,
  p_session_id uuid,
  p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado';
  end if;

  update public.cash_register_sessions
  set last_seen_at = now(),
      device_id = coalesce(p_device_id, device_id)
  where id = p_session_id
    and organization_id = p_org_id
    and status = 'open';

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.rpc_heartbeat_cash_shift to authenticated;

create or replace function public.rpc_force_close_cash_shift(
  p_org_id uuid,
  p_session_id uuid,
  p_actor_name text,
  p_reason text default 'Cierre forzado por supervisor'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift record;
begin
  if not public.has_org_permission(p_org_id, 'cajas.forzar_cierre') then
    raise exception 'No autorizado para forzar cierre de turnos';
  end if;

  select cs.*, b.name as branch_name into v_shift
  from public.cash_register_sessions cs
  join public.branches b on b.id = cs.branch_id
  where cs.id = p_session_id and cs.organization_id = p_org_id and cs.status = 'open'
  for update;

  if v_shift.id is null then
    return jsonb_build_object('ok', false, 'error', 'El turno ya está cerrado o no existe.');
  end if;

  update public.cash_register_sessions
  set status = 'closed',
      closed_by_user_id = (select auth.uid()),
      closed_by_name = coalesce(nullif(trim(p_actor_name), ''), 'Supervisor'),
      closing_notes = coalesce(p_reason, 'Cierre forzado'),
      forced_closed = true,
      forced_by_name = coalesce(nullif(trim(p_actor_name), ''), 'Supervisor'),
      closed_at = now()
  where id = p_session_id;

  insert into public.security_audit_logs (
    organization_id, branch_name, register_name, shift_id, action, severity,
    actor_user_id, actor_name, authorized_by_user_id, authorized_by_name, reason, details
  ) values (
    p_org_id, v_shift.branch_name, v_shift.register_name, p_session_id,
    'force_close_shift', 'critical',
    (select auth.uid()), coalesce(nullif(trim(p_actor_name), ''), 'Supervisor'),
    (select auth.uid()), coalesce(nullif(trim(p_actor_name), ''), 'Supervisor'),
    p_reason,
    jsonb_build_object('openedBy', v_shift.opened_by_name, 'openedAt', v_shift.opened_at)
  );

  return jsonb_build_object('ok', true, 'sessionId', p_session_id);
end;
$$;

grant execute on function public.rpc_force_close_cash_shift to authenticated;

-- Actualizar estadísticas del optimizador
analyze public.cash_register_sessions;
analyze public.organization_members;
analyze public.security_audit_logs;
