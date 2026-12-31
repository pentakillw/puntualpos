-- ============================================================================
-- PuntualPOS — Módulo Super-Admin & CRM de Soporte Multi-Tenant
-- Migración idempotente para Supabase (PostgreSQL 15+)
--
-- Incluye:
--   1. Tabla system_admins + bloqueo de escalación en profiles.is_super_admin
--   2. Funciones server-side: is_super_admin() y rpc_verify_super_admin()
--   3. Tablas con tenant_id -> public.organizations(id):
--      - tenant_subscriptions (plan, estatus, fecha de corte, notas RESICO)
--      - support_tickets & support_ticket_messages (CRM + feedback visible)
--      - tenant_error_reports (errores reportados por negocio)
--      - admin_audit_logs (auditoría inmutable de acciones administrativas)
--   4. RLS estricto multi-tenant (cero fugas entre negocios ni hacia admin)
--   5. RPCs SECURITY DEFINER para panel /admin con auditoría automática
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. ADMINISTRADORES DEL SISTEMA + ANTI-ESCALACIÓN EN PROFILES
-- ============================================================================

create table if not exists public.system_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  role text not null check (role in ('super_admin', 'support_agent')) default 'super_admin',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_system_admins_updated_at on public.system_admins;
create trigger trg_system_admins_updated_at
  before update on public.system_admins
  for each row execute function public.set_updated_at();

alter table public.system_admins enable row level security;

-- Un usuario autenticado SOLO puede consultar si él mismo está activo en system_admins.
-- Ningún usuario autenticado ni anónimo puede insertar, actualizar o eliminar filas.
drop policy if exists "system_admins_select_self" on public.system_admins;
create policy "system_admins_select_self" on public.system_admins
  for select to authenticated
  using (user_id = (select auth.uid()) and active = true);

-- Prevenir escalación de privilegios en public.profiles.is_super_admin desde el cliente
create or replace function public.prevent_profile_super_admin_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_super_admin is distinct from old.is_super_admin then
    -- Solo permitir cambios desde sesiones de servicio / SQL directo (sin JWT de usuario)
    if auth.uid() is not null then
      raise exception 'No está permitido modificar is_super_admin desde el cliente'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_super_admin_escalation on public.profiles;
create trigger trg_profiles_prevent_super_admin_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_super_admin_escalation();

-- Seed inicial de administrador del sistema (wezzertop@gmail.com) si ya existe en auth.users
do $$
declare
  v_admin_uid uuid;
begin
  select id into v_admin_uid
  from auth.users
  where lower(email) = 'wezzertop@gmail.com'
  limit 1;

  if v_admin_uid is not null then
    insert into public.system_admins (user_id, email, role, active)
    values (v_admin_uid, 'wezzertop@gmail.com', 'super_admin', true)
    on conflict (user_id) do update
      set email = excluded.email,
          role = 'super_admin',
          active = true,
          updated_at = now();
  end if;
end $$;

-- Trigger automático: si wezzertop@gmail.com se registra después de correr esta migración
create or replace function public.sync_initial_system_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(new.email) = 'wezzertop@gmail.com' then
    insert into public.system_admins (user_id, email, role, active)
    values (new.id, lower(new.email), 'super_admin', true)
    on conflict (user_id) do update
      set email = excluded.email,
          role = 'super_admin',
          active = true,
          updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_sync_initial_system_admin on public.profiles;
create trigger trg_profiles_sync_initial_system_admin
  after insert on public.profiles
  for each row execute function public.sync_initial_system_admin();

-- ============================================================================
-- 2. FUNCIONES SERVER-SIDE DE VERIFICACIÓN SUPER-ADMIN
-- ============================================================================

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.system_admins sa
    where sa.user_id = (select auth.uid())
      and sa.active = true
      and sa.role = 'super_admin'
  );
$$;

grant execute on function public.is_super_admin() to authenticated;

create or replace function public.rpc_verify_super_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin record;
begin
  if v_uid is null then
    return jsonb_build_object(
      'isSuperAdmin', false,
      'role', null,
      'email', null,
      'verifiedAt', now()
    );
  end if;

  select sa.role, sa.email
  into v_admin
  from public.system_admins sa
  where sa.user_id = v_uid
    and sa.active = true
    and sa.role = 'super_admin'
  limit 1;

  if v_admin.role is null then
    return jsonb_build_object(
      'isSuperAdmin', false,
      'role', null,
      'email', null,
      'verifiedAt', now()
    );
  end if;

  return jsonb_build_object(
    'isSuperAdmin', true,
    'role', v_admin.role,
    'email', v_admin.email,
    'verifiedAt', now()
  );
end;
$$;

grant execute on function public.rpc_verify_super_admin() to authenticated;

-- ============================================================================
-- 3. TABLAS DEL MÓDULO SUPER-ADMIN & CRM (CON tenant_id -> organizations.id)
-- ============================================================================

-- 3.1 Suscripciones y facturación/RESICO por negocio
create table if not exists public.tenant_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.organizations(id) on delete cascade,
  plan text not null check (plan in ('trial', 'emprendedor', 'crecimiento', 'empresarial', 'personalizado')) default 'trial',
  status text not null check (status in ('trialing', 'active', 'past_due', 'suspended', 'cancelled')) default 'trialing',
  billing_cycle text not null check (billing_cycle in ('mensual', 'anual')) default 'mensual',
  monthly_price_mxn numeric(12,2) not null default 0,
  cutoff_date date,
  rfc text not null default '',
  tax_regime text not null default '626 - Régimen Simplificado de Confianza (RESICO)',
  billing_notes text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tenant_subscriptions_status on public.tenant_subscriptions(status);
create index if not exists idx_tenant_subscriptions_cutoff on public.tenant_subscriptions(cutoff_date);

drop trigger if exists trg_tenant_subscriptions_updated_at on public.tenant_subscriptions;
create trigger trg_tenant_subscriptions_updated_at
  before update on public.tenant_subscriptions
  for each row execute function public.set_updated_at();

-- Backfill de suscripciones para organizaciones existentes
insert into public.tenant_subscriptions (tenant_id, plan, status, cutoff_date)
select
  o.id,
  case
    when o.plan in ('trial', 'emprendedor', 'crecimiento', 'empresarial', 'personalizado') then o.plan
    else 'trial'
  end,
  case when o.plan = 'trial' then 'trialing' else 'active' end,
  coalesce(o.trial_ends_at::date, (now() + interval '14 days')::date)
from public.organizations o
on conflict (tenant_id) do nothing;

-- Crear suscripción inicial automáticamente al registrar un negocio nuevo
create or replace function public.create_default_tenant_subscription()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tenant_subscriptions (tenant_id, plan, status, cutoff_date)
  values (
    new.id,
    case
      when new.plan in ('trial', 'emprendedor', 'crecimiento', 'empresarial', 'personalizado') then new.plan
      else 'trial'
    end,
    case when new.plan = 'trial' then 'trialing' else 'active' end,
    coalesce(new.trial_ends_at::date, (now() + interval '14 days')::date)
  )
  on conflict (tenant_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_organizations_create_subscription on public.organizations;
create trigger trg_organizations_create_subscription
  after insert on public.organizations
  for each row execute function public.create_default_tenant_subscription();

-- 3.2 Tickets de soporte y solicitudes de feedback
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.organizations(id) on delete cascade,
  created_by_user_id uuid references auth.users(id) on delete set null,
  created_by_email text not null default '',
  created_by_name text not null default '',
  subject text not null,
  category text not null check (category in ('soporte_tecnico', 'facturacion_cfdi', 'sugerencia', 'error_sistema', 'suscripcion', 'otro')) default 'soporte_tecnico',
  priority text not null check (priority in ('baja', 'media', 'alta', 'critica')) default 'media',
  status text not null check (status in ('abierto', 'en_progreso', 'esperando_cliente', 'resuelto', 'cerrado')) default 'abierto',
  assigned_admin_id uuid references auth.users(id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_tenant on public.support_tickets(tenant_id, created_at desc);
create index if not exists idx_support_tickets_status_priority on public.support_tickets(status, priority, last_message_at desc);

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.set_updated_at();

-- Hilo de mensajes / feedback por ticket
create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  tenant_id uuid not null references public.organizations(id) on delete cascade,
  author_user_id uuid references auth.users(id) on delete set null,
  author_name text not null default '',
  author_role text not null check (author_role in ('tenant_user', 'super_admin')),
  body text not null,
  visible_to_client boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_ticket_messages_ticket on public.support_ticket_messages(ticket_id, created_at asc);
create index if not exists idx_support_ticket_messages_tenant on public.support_ticket_messages(tenant_id);

-- 3.3 Errores reportados por negocio
create table if not exists public.tenant_error_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.organizations(id) on delete cascade,
  reported_by_user_id uuid references auth.users(id) on delete set null,
  reported_by_email text not null default '',
  source text not null check (source in ('error_boundary', 'sync_engine', 'pos', 'cfdi', 'manual')) default 'error_boundary',
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')) default 'high',
  status text not null check (status in ('nuevo', 'investigando', 'resuelto', 'ignorado')) default 'nuevo',
  route text not null default '',
  error_message text not null,
  stack_trace text,
  metadata jsonb not null default '{}'::jsonb,
  resolution_notes text not null default '',
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tenant_error_reports_tenant on public.tenant_error_reports(tenant_id, created_at desc);
create index if not exists idx_tenant_error_reports_status on public.tenant_error_reports(status, severity, created_at desc);

drop trigger if exists trg_tenant_error_reports_updated_at on public.tenant_error_reports;
create trigger trg_tenant_error_reports_updated_at
  before update on public.tenant_error_reports
  for each row execute function public.set_updated_at();

-- 3.4 Bitácora de auditoría del Super-Admin
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  actor_email text not null,
  action text not null,
  target_tenant_id uuid references public.organizations(id) on delete set null,
  target_tenant_name text not null default '',
  resource_type text not null default '',
  resource_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs(created_at desc);
create index if not exists idx_admin_audit_logs_tenant on public.admin_audit_logs(target_tenant_id, created_at desc);

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) — AISLAMIENTO ESTRICTO MULTI-TENANT
-- ============================================================================

alter table public.tenant_subscriptions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.tenant_error_reports enable row level security;
alter table public.admin_audit_logs enable row level security;

-- 4.1 tenant_subscriptions: tenant solo lee su propia suscripción; solo super_admin muta
drop policy if exists "tenant_subscriptions_select" on public.tenant_subscriptions;
create policy "tenant_subscriptions_select" on public.tenant_subscriptions
  for select to authenticated
  using (public.is_super_admin() or public.is_org_member(tenant_id));

drop policy if exists "tenant_subscriptions_admin_write" on public.tenant_subscriptions;
create policy "tenant_subscriptions_admin_write" on public.tenant_subscriptions
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 4.2 support_tickets: tenant lee y crea SOLO para su propio tenant_id; super_admin gestiona todos
drop policy if exists "support_tickets_select" on public.support_tickets;
create policy "support_tickets_select" on public.support_tickets
  for select to authenticated
  using (public.is_super_admin() or public.is_org_member(tenant_id));

drop policy if exists "support_tickets_insert_tenant" on public.support_tickets;
create policy "support_tickets_insert_tenant" on public.support_tickets
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      public.is_org_member(tenant_id)
      and created_by_user_id = (select auth.uid())
    )
  );

drop policy if exists "support_tickets_admin_update" on public.support_tickets;
create policy "support_tickets_admin_update" on public.support_tickets
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "support_tickets_admin_delete" on public.support_tickets;
create policy "support_tickets_admin_delete" on public.support_tickets
  for delete to authenticated
  using (public.is_super_admin());

-- 4.3 support_ticket_messages: tenant solo lee mensajes visibles de su tenant y envía como tenant_user
drop policy if exists "support_ticket_messages_select" on public.support_ticket_messages;
create policy "support_ticket_messages_select" on public.support_ticket_messages
  for select to authenticated
  using (
    public.is_super_admin()
    or (public.is_org_member(tenant_id) and visible_to_client = true)
  );

drop policy if exists "support_ticket_messages_insert" on public.support_ticket_messages;
create policy "support_ticket_messages_insert" on public.support_ticket_messages
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      public.is_org_member(tenant_id)
      and author_role = 'tenant_user'
      and visible_to_client = true
      and author_user_id = (select auth.uid())
      and exists (
        select 1 from public.support_tickets t
        where t.id = ticket_id and t.tenant_id = support_ticket_messages.tenant_id
      )
    )
  );

drop policy if exists "support_ticket_messages_admin_mutate" on public.support_ticket_messages;
create policy "support_ticket_messages_admin_mutate" on public.support_ticket_messages
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "support_ticket_messages_admin_delete" on public.support_ticket_messages;
create policy "support_ticket_messages_admin_delete" on public.support_ticket_messages
  for delete to authenticated
  using (public.is_super_admin());

-- 4.4 tenant_error_reports: tenant reporta/ve sus propios errores; solo super_admin ve todos y actualiza
drop policy if exists "tenant_error_reports_select" on public.tenant_error_reports;
create policy "tenant_error_reports_select" on public.tenant_error_reports
  for select to authenticated
  using (public.is_super_admin() or public.is_org_member(tenant_id));

drop policy if exists "tenant_error_reports_insert" on public.tenant_error_reports;
create policy "tenant_error_reports_insert" on public.tenant_error_reports
  for insert to authenticated
  with check (public.is_super_admin() or public.is_org_member(tenant_id));

drop policy if exists "tenant_error_reports_admin_update" on public.tenant_error_reports;
create policy "tenant_error_reports_admin_update" on public.tenant_error_reports
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "tenant_error_reports_admin_delete" on public.tenant_error_reports;
create policy "tenant_error_reports_admin_delete" on public.tenant_error_reports
  for delete to authenticated
  using (public.is_super_admin());

-- 4.5 admin_audit_logs: EXCLUSIVO para super_admin (solo lectura directa; escritura vía RPCs)
drop policy if exists "admin_audit_logs_select_admin" on public.admin_audit_logs;
create policy "admin_audit_logs_select_admin" on public.admin_audit_logs
  for select to authenticated
  using (public.is_super_admin());

-- ============================================================================
-- 5. RPCs SERVER-SIDE PARA SUPER-ADMIN (CON AUDITORÍA AUTOMÁTICA)
-- ============================================================================

-- Helper interno para escribir auditoría
create or replace function public._log_admin_action(
  p_action text,
  p_target_tenant_id uuid,
  p_resource_type text,
  p_resource_id text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_tenant_name text := '';
begin
  select email into v_email from public.system_admins where user_id = v_uid limit 1;
  if p_target_tenant_id is not null then
    select coalesce(name, '') into v_tenant_name from public.organizations where id = p_target_tenant_id;
  end if;

  insert into public.admin_audit_logs (
    actor_user_id, actor_email, action, target_tenant_id, target_tenant_name, resource_type, resource_id, details
  ) values (
    v_uid, coalesce(v_email, 'unknown'), p_action, p_target_tenant_id, v_tenant_name, p_resource_type, p_resource_id, coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

-- 5.1 Listar negocios con suscripción, conteos de equipo, tickets abiertos y errores activos
create or replace function public.rpc_admin_list_tenants(
  p_search text default '',
  p_status text default 'all'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := lower(trim(coalesce(p_search, '')));
  v_status text := lower(trim(coalesce(p_status, 'all')));
  v_result jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      o.id as tenant_id,
      o.name,
      o.slug,
      o.email,
      o.phone,
      o.active_industry,
      o.created_at,
      coalesce(ts.plan, o.plan, 'trial') as plan,
      coalesce(ts.status, 'trialing') as status,
      coalesce(ts.billing_cycle, 'mensual') as billing_cycle,
      coalesce(ts.monthly_price_mxn, 0) as monthly_price_mxn,
      ts.cutoff_date,
      coalesce(ts.rfc, '') as rfc,
      coalesce(ts.tax_regime, '626 - Régimen Simplificado de Confianza (RESICO)') as tax_regime,
      coalesce(ts.billing_notes, '') as billing_notes,
      ts.updated_at as subscription_updated_at,
      (select count(*)::int from public.organization_members om where om.organization_id = o.id and om.active = true) as active_members_count,
      (select count(*)::int from public.branches br where br.organization_id = o.id) as branches_count,
      (select count(*)::int from public.support_tickets st where st.tenant_id = o.id and st.status in ('abierto', 'en_progreso', 'esperando_cliente')) as open_tickets_count,
      (select count(*)::int from public.tenant_error_reports er where er.tenant_id = o.id and er.status in ('nuevo', 'investigando')) as open_errors_count
    from public.organizations o
    left join public.tenant_subscriptions ts on ts.tenant_id = o.id
    where (
      v_search = ''
      or lower(o.name) like '%' || v_search || '%'
      or lower(o.email) like '%' || v_search || '%'
      or lower(o.slug) like '%' || v_search || '%'
      or lower(coalesce(ts.rfc, '')) like '%' || v_search || '%'
    )
    and (
      v_status = 'all'
      or coalesce(ts.status, 'trialing') = v_status
    )
  ) t;

  return v_result;
end;
$$;

grant execute on function public.rpc_admin_list_tenants(text, text) to authenticated;

-- 5.2 Actualizar suscripción y notas de facturación/RESICO de un negocio
create or replace function public.rpc_admin_upsert_subscription(
  p_tenant_id uuid,
  p_plan text,
  p_status text,
  p_billing_cycle text,
  p_monthly_price_mxn numeric,
  p_cutoff_date date,
  p_rfc text,
  p_tax_regime text,
  p_billing_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.tenant_subscriptions%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  insert into public.tenant_subscriptions (
    tenant_id, plan, status, billing_cycle, monthly_price_mxn, cutoff_date, rfc, tax_regime, billing_notes, updated_by
  ) values (
    p_tenant_id,
    p_plan,
    p_status,
    coalesce(nullif(p_billing_cycle, ''), 'mensual'),
    coalesce(p_monthly_price_mxn, 0),
    p_cutoff_date,
    coalesce(trim(p_rfc), ''),
    coalesce(nullif(trim(p_tax_regime), ''), '626 - Régimen Simplificado de Confianza (RESICO)'),
    coalesce(p_billing_notes, ''),
    auth.uid()
  )
  on conflict (tenant_id) do update
    set plan = excluded.plan,
        status = excluded.status,
        billing_cycle = excluded.billing_cycle,
        monthly_price_mxn = excluded.monthly_price_mxn,
        cutoff_date = excluded.cutoff_date,
        rfc = excluded.rfc,
        tax_regime = excluded.tax_regime,
        billing_notes = excluded.billing_notes,
        updated_by = auth.uid(),
        updated_at = now()
  returning * into v_row;

  update public.organizations
  set plan = p_plan,
      updated_at = now()
  where id = p_tenant_id;

  perform public._log_admin_action(
    'subscription.updated',
    p_tenant_id,
    'tenant_subscription',
    v_row.id::text,
    jsonb_build_object(
      'plan', v_row.plan,
      'status', v_row.status,
      'billing_cycle', v_row.billing_cycle,
      'monthly_price_mxn', v_row.monthly_price_mxn,
      'cutoff_date', v_row.cutoff_date,
      'rfc', v_row.rfc,
      'tax_regime', v_row.tax_regime
    )
  );

  return to_jsonb(v_row);
end;
$$;

grant execute on function public.rpc_admin_upsert_subscription(uuid, text, text, text, numeric, date, text, text, text) to authenticated;

-- 5.3 Listar tickets CRM con hilos de mensajes
create or replace function public.rpc_admin_list_tickets(
  p_tenant_id uuid default null,
  p_status text default 'all',
  p_search text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_status text := lower(trim(coalesce(p_status, 'all')));
  v_search text := lower(trim(coalesce(p_search, '')));
  v_result jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.last_message_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      st.id,
      st.tenant_id,
      o.name as tenant_name,
      o.email as tenant_email,
      st.created_by_user_id,
      st.created_by_email,
      st.created_by_name,
      st.subject,
      st.category,
      st.priority,
      st.status,
      st.last_message_at,
      st.created_at,
      st.updated_at,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', m.id,
              'ticket_id', m.ticket_id,
              'tenant_id', m.tenant_id,
              'author_user_id', m.author_user_id,
              'author_name', m.author_name,
              'author_role', m.author_role,
              'body', m.body,
              'visible_to_client', m.visible_to_client,
              'created_at', m.created_at
            ) order by m.created_at asc
          )
          from public.support_ticket_messages m
          where m.ticket_id = st.id
        ),
        '[]'::jsonb
      ) as messages
    from public.support_tickets st
    join public.organizations o on o.id = st.tenant_id
    where (p_tenant_id is null or st.tenant_id = p_tenant_id)
      and (v_status = 'all' or st.status = v_status)
      and (
        v_search = ''
        or lower(st.subject) like '%' || v_search || '%'
        or lower(o.name) like '%' || v_search || '%'
        or lower(st.created_by_email) like '%' || v_search || '%'
      )
  ) t;

  return v_result;
end;
$$;

grant execute on function public.rpc_admin_list_tickets(uuid, text, text) to authenticated;

-- 5.4 Responder ticket desde CRM (feedback visible al cliente o nota interna)
create or replace function public.rpc_admin_reply_ticket(
  p_ticket_id uuid,
  p_body text,
  p_visible_to_client boolean default true,
  p_new_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket public.support_tickets%rowtype;
  v_msg public.support_ticket_messages%rowtype;
  v_admin_name text;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  if trim(coalesce(p_body, '')) = '' then
    raise exception 'El mensaje no puede estar vacío';
  end if;

  select * into v_ticket from public.support_tickets where id = p_ticket_id;
  if v_ticket.id is null then
    raise exception 'Ticket no encontrado';
  end if;

  select coalesce(nullif(trim(first_name || ' ' || last_name), ''), email, 'Soporte PuntualPOS')
  into v_admin_name
  from public.profiles
  where id = auth.uid();

  insert into public.support_ticket_messages (
    ticket_id, tenant_id, author_user_id, author_name, author_role, body, visible_to_client
  ) values (
    v_ticket.id, v_ticket.tenant_id, auth.uid(), coalesce(v_admin_name, 'Soporte PuntualPOS'), 'super_admin', trim(p_body), coalesce(p_visible_to_client, true)
  ) returning * into v_msg;

  update public.support_tickets
  set status = coalesce(nullif(p_new_status, ''), case when status = 'abierto' then 'en_progreso' else status end),
      assigned_admin_id = auth.uid(),
      last_message_at = now(),
      updated_at = now()
  where id = v_ticket.id;

  perform public._log_admin_action(
    case when coalesce(p_visible_to_client, true) then 'ticket.replied_public' else 'ticket.internal_note' end,
    v_ticket.tenant_id,
    'support_ticket',
    v_ticket.id::text,
    jsonb_build_object(
      'subject', v_ticket.subject,
      'visible_to_client', coalesce(p_visible_to_client, true),
      'new_status', coalesce(nullif(p_new_status, ''), v_ticket.status)
    )
  );

  return to_jsonb(v_msg);
end;
$$;

grant execute on function public.rpc_admin_reply_ticket(uuid, text, boolean, text) to authenticated;

-- 5.5 Actualizar estado / prioridad de ticket
create or replace function public.rpc_admin_update_ticket(
  p_ticket_id uuid,
  p_status text,
  p_priority text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket public.support_tickets%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  update public.support_tickets
  set status = coalesce(nullif(p_status, ''), status),
      priority = coalesce(nullif(p_priority, ''), priority),
      assigned_admin_id = auth.uid(),
      updated_at = now()
  where id = p_ticket_id
  returning * into v_ticket;

  if v_ticket.id is null then
    raise exception 'Ticket no encontrado';
  end if;

  perform public._log_admin_action(
    'ticket.updated',
    v_ticket.tenant_id,
    'support_ticket',
    v_ticket.id::text,
    jsonb_build_object('status', v_ticket.status, 'priority', v_ticket.priority, 'subject', v_ticket.subject)
  );

  return to_jsonb(v_ticket);
end;
$$;

grant execute on function public.rpc_admin_update_ticket(uuid, text, text) to authenticated;

-- 5.6 Listar errores reportados por negocio
create or replace function public.rpc_admin_list_error_reports(
  p_tenant_id uuid default null,
  p_status text default 'all'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_status text := lower(trim(coalesce(p_status, 'all')));
  v_result jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      er.id,
      er.tenant_id,
      o.name as tenant_name,
      er.reported_by_email,
      er.source,
      er.severity,
      er.status,
      er.route,
      er.error_message,
      er.stack_trace,
      er.metadata,
      er.resolution_notes,
      er.resolved_at,
      er.created_at,
      er.updated_at
    from public.tenant_error_reports er
    join public.organizations o on o.id = er.tenant_id
    where (p_tenant_id is null or er.tenant_id = p_tenant_id)
      and (v_status = 'all' or er.status = v_status)
    limit 200
  ) t;

  return v_result;
end;
$$;

grant execute on function public.rpc_admin_list_error_reports(uuid, text) to authenticated;

-- 5.7 Actualizar estado de error reportado
create or replace function public.rpc_admin_update_error_report(
  p_report_id uuid,
  p_status text,
  p_resolution_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.tenant_error_reports%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  update public.tenant_error_reports
  set status = p_status,
      resolution_notes = coalesce(p_resolution_notes, resolution_notes),
      resolved_by = case when p_status in ('resuelto', 'ignorado') then auth.uid() else null end,
      resolved_at = case when p_status in ('resuelto', 'ignorado') then now() else null end,
      updated_at = now()
  where id = p_report_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Reporte de error no encontrado';
  end if;

  perform public._log_admin_action(
    'error_report.updated',
    v_row.tenant_id,
    'tenant_error_report',
    v_row.id::text,
    jsonb_build_object('status', v_row.status, 'source', v_row.source, 'severity', v_row.severity)
  );

  return to_jsonb(v_row);
end;
$$;

grant execute on function public.rpc_admin_update_error_report(uuid, text, text) to authenticated;

-- 5.8 Listar bitácora de auditoría
create or replace function public.rpc_admin_list_audit_logs(
  p_tenant_id uuid default null,
  p_limit integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requiere rol super_admin' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      l.id,
      l.actor_user_id,
      l.actor_email,
      l.action,
      l.target_tenant_id,
      l.target_tenant_name,
      l.resource_type,
      l.resource_id,
      l.details,
      l.created_at
    from public.admin_audit_logs l
    where (p_tenant_id is null or l.target_tenant_id = p_tenant_id)
    order by l.created_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 300))
  ) t;

  return v_result;
end;
$$;

grant execute on function public.rpc_admin_list_audit_logs(uuid, integer) to authenticated;

-- ============================================================================
-- 6. RPC SEGURA PARA QUE UN NEGOCIO CREE SU PROPIO TICKET DE SOPORTE
-- ============================================================================

create or replace function public.rpc_tenant_create_ticket(
  p_tenant_id uuid,
  p_subject text,
  p_category text,
  p_priority text,
  p_message text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_prof record;
  v_ticket public.support_tickets%rowtype;
begin
  if v_uid is null or not public.is_org_member(p_tenant_id) then
    raise exception 'No autorizado para crear tickets en esta organización' using errcode = '42501';
  end if;

  if trim(coalesce(p_subject, '')) = '' or trim(coalesce(p_message, '')) = '' then
    raise exception 'Asunto y mensaje son obligatorios';
  end if;

  select email, coalesce(nullif(trim(first_name || ' ' || last_name), ''), email, 'Usuario') as full_name
  into v_prof
  from public.profiles
  where id = v_uid;

  insert into public.support_tickets (
    tenant_id, created_by_user_id, created_by_email, created_by_name,
    subject, category, priority, status, last_message_at
  ) values (
    p_tenant_id, v_uid, coalesce(v_prof.email, ''), coalesce(v_prof.full_name, 'Usuario'),
    trim(p_subject),
    case when p_category in ('soporte_tecnico', 'facturacion_cfdi', 'sugerencia', 'error_sistema', 'suscripcion', 'otro') then p_category else 'soporte_tecnico' end,
    case when p_priority in ('baja', 'media', 'alta', 'critica') then p_priority else 'media' end,
    'abierto',
    now()
  ) returning * into v_ticket;

  insert into public.support_ticket_messages (
    ticket_id, tenant_id, author_user_id, author_name, author_role, body, visible_to_client
  ) values (
    v_ticket.id, p_tenant_id, v_uid, coalesce(v_prof.full_name, 'Usuario'), 'tenant_user', trim(p_message), true
  );

  return to_jsonb(v_ticket);
end;
$$;

grant execute on function public.rpc_tenant_create_ticket(uuid, text, text, text, text) to authenticated;
