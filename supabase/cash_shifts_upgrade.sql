-- ============================================================================
-- PuntualPOS — Turnos Formales de Caja (Apertura / Cierre por Cajero)
-- Ejecutar en Supabase -> SQL Editor (100% idempotente).
--
-- Garantiza:
--   1. Máximo 1 turno abierto a la vez por (organization_id, branch_id, register_name)
--   2. Registro exacto de quién abrió, cuándo, con cuánto efectivo inicial y quién cerró
--   3. RPCs atómicas con idempotencia (rpc_open_cash_shift y rpc_close_cash_shift)
--   4. Realtime habilitado para que todas las cajas vean el estado del turno en vivo
-- ============================================================================

create table if not exists public.cash_register_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  register_name text not null default 'Caja Principal',
  status text not null check (status in ('open', 'closed')) default 'open',
  opened_by_user_id uuid references public.profiles(id) on delete set null,
  opened_by_name text not null default '',
  opening_cash numeric(12,2) not null default 0,
  opening_notes text,
  opened_at timestamptz not null default now(),
  closed_by_user_id uuid references public.profiles(id) on delete set null,
  closed_by_name text,
  closing_cash numeric(12,2),
  expected_cash numeric(12,2),
  difference_total numeric(12,2),
  closing_notes text,
  cash_cut_id uuid references public.cash_cuts(id) on delete set null,
  closed_at timestamptz
);

create index if not exists idx_cash_sessions_org_status
  on public.cash_register_sessions(organization_id, status, opened_at desc);

-- Regla estricta: solo puede existir UN turno abierto por caja y sucursal a la vez
create unique index if not exists idx_cash_sessions_one_open_per_register
  on public.cash_register_sessions(organization_id, branch_id, register_name)
  where status = 'open';

alter table public.cash_register_sessions enable row level security;

drop policy if exists "cash_register_sessions_org_member_all" on public.cash_register_sessions;
create policy "cash_register_sessions_org_member_all" on public.cash_register_sessions
  for all to authenticated
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

-- Habilitar Realtime para turnos de caja
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.cash_register_sessions;
  end if;
exception when duplicate_object then
  null;
end $$;

-- ============================================================================
-- RPC: ABRIR TURNO DE CAJA ATÓMICO (CON FONDO INICIAL E IDEMPOTENCIA)
-- ============================================================================

create or replace function public.rpc_open_cash_shift(
  p_org_id uuid,
  p_branch_id uuid,
  p_register_name text,
  p_user_name text,
  p_opening_cash numeric default 0,
  p_notes text default null,
  p_idempotency_key text default null,
  p_session_id uuid default null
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

  select id, opened_by_name, opened_at into v_existing
  from public.cash_register_sessions
  where organization_id = p_org_id
    and branch_id = p_branch_id
    and register_name = v_reg
    and status = 'open'
  limit 1;

  if v_existing.id is not null then
    raise exception 'SHIFT_ALREADY_OPEN:Ya existe un turno abierto en % por %', v_reg, coalesce(v_existing.opened_by_name, 'otro cajero');
  end if;

  insert into public.cash_register_sessions (
    id, organization_id, branch_id, register_name, status,
    opened_by_user_id, opened_by_name, opening_cash, opening_notes, opened_at
  ) values (
    coalesce(p_session_id, gen_random_uuid()),
    p_org_id, p_branch_id, v_reg, 'open',
    (select auth.uid()), coalesce(nullif(trim(p_user_name), ''), 'Cajero'),
    v_cash, p_notes, now()
  ) returning id into v_session_id;

  -- Registrar fondo inicial en movimientos abiertos de esa caja
  if v_cash > 0 then
    insert into public.money_movements (
      organization_id, branch_id, register_name, concept, method, type, category, amount, user_name
    ) values (
      p_org_id, p_branch_id, v_reg,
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

grant execute on function public.rpc_open_cash_shift to authenticated;

-- ============================================================================
-- RPC: CERRAR TURNO DE CAJA (VINCULADO AL CORTE Z)
-- ============================================================================

create or replace function public.rpc_close_cash_shift(
  p_org_id uuid,
  p_branch_id uuid,
  p_register_name text,
  p_user_name text,
  p_closing_cash numeric default 0,
  p_expected_cash numeric default 0,
  p_difference_total numeric default 0,
  p_notes text default null,
  p_cash_cut_id uuid default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_reg text := coalesce(nullif(trim(p_register_name), ''), 'Caja Principal');
  v_session_id uuid;
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para cerrar turno';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select id into v_session_id
  from public.cash_register_sessions
  where organization_id = p_org_id
    and branch_id = p_branch_id
    and register_name = v_reg
    and status = 'open'
  for update;

  if v_session_id is not null then
    update public.cash_register_sessions
    set status = 'closed',
        closed_by_user_id = (select auth.uid()),
        closed_by_name = coalesce(nullif(trim(p_user_name), ''), 'Cajero'),
        closing_cash = round(coalesce(p_closing_cash, 0), 2),
        expected_cash = round(coalesce(p_expected_cash, 0), 2),
        difference_total = round(coalesce(p_difference_total, 0), 2),
        closing_notes = p_notes,
        cash_cut_id = p_cash_cut_id,
        closed_at = now()
    where id = v_session_id;
  end if;

  v_result := jsonb_build_object(
    'ok', true,
    'sessionId', v_session_id,
    'status', 'closed'
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'close_cash_shift', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_close_cash_shift to authenticated;
