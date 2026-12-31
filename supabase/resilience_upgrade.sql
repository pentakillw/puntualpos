-- ============================================================================
-- PuntualPOS — Actualización de Resiliencia, Concurrencia ACID y Multi-Tenant
-- Ejecutar en Supabase -> SQL Editor (100% idempotente, no borra datos).
--
-- Incluye:
--   1. Idempotencia (idempotency_keys) contra cortes de luz, reinicios y doble clic
--   2. Contadores atómicos por organización (cero colisión de folios/números)
--   3. Optimistic Locking (version) + Merge JSONB atómico en configuraciones
--   4. Helpers RBAC en servidor (is_org_admin, has_org_permission)
--   5. RPCs ACID con FOR UPDATE:
--      - rpc_complete_pos_sale (v2: idempotencia, kits, validación stock, deadlocks)
--      - rpc_create_cash_cut (aislado por sucursal y caja)
--      - rpc_emit_invoice (bloqueo anti doble-facturación)
--      - rpc_register_sale_payment (cobro atómico)
--      - rpc_adjust_stock (delta atómico, nunca sobrescritura absoluta)
--      - rpc_patch_organization_config (merge JSONB sin lost-updates)
--      - rpc_get_public_catalog & rpc_create_public_order (v2 con reserva de stock)
--      - rpc_get_client_portal & rpc_notify_portal_payment (por portal_token)
--   6. Publicación completa de supabase_realtime para todas las tablas clave
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. IDEMPOTENCIA Y CONTADORES ATÓMICOS
-- ============================================================================

create table if not exists public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key text not null,
  operation text not null,
  response jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (organization_id, key)
);

create index if not exists idx_idempotency_keys_created on public.idempotency_keys(created_at);

alter table public.idempotency_keys enable row level security;

drop policy if exists "idempotency_keys_org_member_all" on public.idempotency_keys;
create policy "idempotency_keys_org_member_all" on public.idempotency_keys
  for all to authenticated
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

create table if not exists public.organization_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  counter_key text not null,
  last_value integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (organization_id, counter_key)
);

alter table public.organization_counters enable row level security;

drop policy if exists "org_counters_member_select" on public.organization_counters;
create policy "org_counters_member_select" on public.organization_counters
  for select to authenticated
  using (public.is_org_member(organization_id));

create or replace function public.next_org_counter(
  p_org_id uuid,
  p_counter_key text,
  p_min_value integer default 1
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  insert into public.organization_counters (organization_id, counter_key, last_value, updated_at)
  values (p_org_id, p_counter_key, greatest(1, p_min_value), now())
  on conflict (organization_id, counter_key)
  do update set
    last_value = greatest(public.organization_counters.last_value + 1, p_min_value),
    updated_at = now()
  returning last_value into v_next;

  return v_next;
end;
$$;

-- ============================================================================
-- 2. OPTIMISTIC LOCKING (VERSION) Y CONSTRAINTS ÚNICOS SEGUROS
-- ============================================================================

alter table public.organizations add column if not exists version integer not null default 1;
alter table public.products add column if not exists version integer not null default 1;
alter table public.customers add column if not exists version integer not null default 1;
alter table public.sales add column if not exists version integer not null default 1;
alter table public.sales add column if not exists updated_at timestamptz not null default now();

create or replace function public.bump_row_version()
returns trigger
language plpgsql
as $$
begin
  new.version = coalesce(old.version, 1) + 1;
  return new;
end;
$$;

drop trigger if exists trg_organizations_version on public.organizations;
create trigger trg_organizations_version
  before update on public.organizations
  for each row execute function public.bump_row_version();

drop trigger if exists trg_products_version on public.products;
create trigger trg_products_version
  before update on public.products
  for each row execute function public.bump_row_version();

drop trigger if exists trg_customers_version on public.customers;
create trigger trg_customers_version
  before update on public.customers
  for each row execute function public.bump_row_version();

drop trigger if exists trg_sales_version on public.sales;
create trigger trg_sales_version
  before update on public.sales
  for each row execute function public.bump_row_version();

drop trigger if exists trg_sales_updated_at on public.sales;
create trigger trg_sales_updated_at
  before update on public.sales
  for each row execute function public.set_updated_at();

-- Deduplicar números de venta existentes (si hubiera) antes de crear índice único
do $$
declare
  r record;
  v_max integer;
begin
  for r in
    select organization_id, id
    from (
      select id, organization_id,
             row_number() over (partition by organization_id, number order by created_at asc, id asc) as rn
      from public.sales
    ) t
    where t.rn > 1
  loop
    select coalesce(max(number), 0) + 1 into v_max from public.sales where organization_id = r.organization_id;
    update public.sales set number = v_max where id = r.id;
  end loop;
end $$;

create unique index if not exists idx_sales_org_number_unique
  on public.sales(organization_id, number);

create unique index if not exists idx_invoices_org_folio_unique
  on public.invoices(organization_id, folio);

-- ============================================================================
-- 3. RBAC EN SERVIDOR (PERMISOS POR ROL)
-- ============================================================================

create or replace function public.is_org_admin(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.active = true
      and m.role in ('propietario', 'administrador')
  );
$$;

create or replace function public.has_org_permission(p_org_id uuid, p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.active = true
      and (
        m.role in ('propietario', 'administrador')
        or p_perm = any(m.permissions)
      )
  );
$$;

-- ============================================================================
-- 4. RPC: MERGE JSONB ATÓMICO DE CONFIGURACIONES (SIN LOST-UPDATES)
-- ============================================================================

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
    'bank_transfer_info', 'setup_tasks'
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
-- 5. RPC: COBRO POS ATÓMICO V2 (IDEMPOTENCIA + FOR UPDATE + KITS + VALIDACIÓN)
-- ============================================================================

create or replace function public.rpc_complete_pos_sale_v2(
  p_org_id uuid,
  p_branch_id uuid,
  p_register_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_payment_status text,
  p_delivery_status text,
  p_delivery_method text,
  p_delivery_address text,
  p_channel text,
  p_cashier_name text,
  p_seller_name text,
  p_payment_method text,
  p_subtotal numeric,
  p_discount numeric,
  p_total numeric,
  p_paid_amount numeric,
  p_due_date timestamptz,
  p_notes text,
  p_wants_invoice boolean,
  p_items jsonb,               -- [{productId, productName, quantity, unitPrice, unitCost}]
  p_payments jsonb,            -- [{amount, method, registerName}]
  p_idempotency_key text default null,
  p_sale_id uuid default null,
  p_allow_offline_oversell boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_sale_id uuid;
  v_seed_num integer;
  v_next_num integer;
  v_folio text;
  v_series_id uuid;
  v_serie text;
  v_series_next integer;
  v_item jsonb;
  v_pay jsonb;
  v_prod record;
  v_comp record;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_deduct_qty numeric;
  v_invoice_id uuid;
  v_invoice_folio text;
  v_invoice_uuid text;
  v_inv_num integer;
  v_org record;
  v_allow_oos boolean;
  v_allow_neg boolean;
  v_result jsonb;
  v_stock_warnings jsonb := '[]'::jsonb;
begin
  if not public.has_org_permission(p_org_id, 'ventas.pos.vender') then
    raise exception 'No autorizado para registrar ventas en esta organización';
  end if;

  -- 0. Idempotencia: si esta clave ya fue procesada, devolver exactamente la respuesta original
  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;

    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select sales_config, product_prefs, wallet_config
  into v_org
  from public.organizations
  where id = p_org_id;

  v_allow_oos := coalesce((v_org.sales_config->>'allowOutOfStockSales')::boolean, false)
                 or p_allow_offline_oversell;
  v_allow_neg := coalesce((v_org.product_prefs->>'allowNegativeStock')::boolean, false);

  -- 1. Consecutivo de venta atómico + folio de serie bloqueado FOR UPDATE
  select coalesce(max(number), 0) + 1 into v_seed_num
  from public.sales where organization_id = p_org_id;

  v_next_num := public.next_org_counter(p_org_id, 'sale_number', v_seed_num);

  select id, serie, next_number into v_series_id, v_serie, v_series_next
  from public.sale_numbering_series
  where organization_id = p_org_id and branch_id = p_branch_id and is_default = true
  limit 1
  for update;

  if v_series_id is not null then
    v_folio := case when v_serie <> '' then v_serie || '-' || v_series_next::text else '#' || v_series_next::text end;
    update public.sale_numbering_series set next_number = next_number + 1 where id = v_series_id;
  else
    v_folio := '#' || v_next_num::text;
  end if;

  -- 2. Insertar venta
  insert into public.sales (
    id, organization_id, number, folio, branch_id, register_id, customer_id, customer_name,
    payment_status, delivery_status, delivery_method, delivery_address, channel,
    cashier_name, seller_name, payment_method, subtotal, discount, total, paid_amount,
    due_date, notes, history
  ) values (
    coalesce(p_sale_id, gen_random_uuid()),
    p_org_id, v_next_num, v_folio, p_branch_id, p_register_id, p_customer_id,
    coalesce(nullif(p_customer_name, ''), 'Público en General'),
    p_payment_status, p_delivery_status, coalesce(p_delivery_method, 'retiro'), p_delivery_address,
    coalesce(p_channel, 'Punto de Venta'),
    coalesce(p_cashier_name, ''), p_seller_name, coalesce(p_payment_method, 'Efectivo'),
    p_subtotal, p_discount, p_total, p_paid_amount,
    p_due_date, p_notes,
    jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', now(),
      'user', coalesce(p_cashier_name, 'Sistema'),
      'action', 'Venta Registrada',
      'kind', 'create'
    ))
  ) returning id into v_sale_id;

  -- 3. Partidas y descuento atómico de stock (ordenado por productId para evitar deadlocks)
  for v_item in
    select elem
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as elem
    order by coalesce(elem->>'productId', '') asc
  loop
    insert into public.sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
    values (
      v_sale_id,
      case when (v_item->>'productId') ~* '^[0-9a-f-]{36}$' then (v_item->>'productId')::uuid else null end,
      coalesce(v_item->>'productName', 'Producto'),
      (v_item->>'quantity')::numeric,
      (v_item->>'unitPrice')::numeric,
      coalesce((v_item->>'unitCost')::numeric, 0)
    );

    if p_delivery_status = 'entregada' and (v_item->>'productId') ~* '^[0-9a-f-]{36}$' then
      select id, name, track_stock, type into v_prod
      from public.products
      where id = (v_item->>'productId')::uuid and organization_id = p_org_id;

      if v_prod.id is not null and v_prod.type = 'kit' then
        -- Descontar componentes del kit
        for v_comp in
          select pr.component_product_id as pid, pr.quantity as comp_qty, cp.name as comp_name, cp.track_stock, cp.type
          from public.product_recipes pr
          join public.products cp on cp.id = pr.component_product_id
          where pr.product_id = v_prod.id and pr.kind = 'kit'
          order by pr.component_product_id asc
        loop
          if v_comp.track_stock and v_comp.type <> 'servicio' then
            v_deduct_qty := v_comp.comp_qty * (v_item->>'quantity')::numeric;

            insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
            values (p_org_id, v_comp.pid, p_branch_id, 0)
            on conflict (product_id, branch_id) do nothing;

            select quantity into v_prev_qty
            from public.branch_stock
            where product_id = v_comp.pid and branch_id = p_branch_id
            for update;

            if not v_allow_oos and not v_allow_neg and v_prev_qty < v_deduct_qty then
              raise exception 'STOCK_INSUFFICIENT:%:disponible % requerido %', v_comp.comp_name, v_prev_qty, v_deduct_qty;
            end if;

            if v_prev_qty < v_deduct_qty then
              v_stock_warnings := v_stock_warnings || jsonb_build_object(
                'productId', v_comp.pid, 'productName', v_comp.comp_name, 'available', v_prev_qty, 'requested', v_deduct_qty
              );
            end if;

            v_new_qty := case when v_allow_neg then v_prev_qty - v_deduct_qty else greatest(0, v_prev_qty - v_deduct_qty) end;

            update public.branch_stock
            set quantity = v_new_qty, updated_at = now()
            where product_id = v_comp.pid and branch_id = p_branch_id;

            insert into public.stock_movements (
              organization_id, product_id, product_name, branch_id, reference, reference_type,
              previous_stock, type, quantity, new_stock, user_id, user_name
            ) values (
              p_org_id, v_comp.pid, v_comp.comp_name, p_branch_id,
              'Entrega de Venta #' || v_next_num::text || ' (Kit: ' || v_prod.name || ')', 'venta',
              v_prev_qty, 'salida', -v_deduct_qty, v_new_qty, (select auth.uid()), coalesce(p_cashier_name, 'Sistema')
            );
          end if;
        end loop;
      elsif v_prod.id is not null and v_prod.track_stock and v_prod.type <> 'servicio' then
        v_deduct_qty := (v_item->>'quantity')::numeric;

        insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
        values (p_org_id, v_prod.id, p_branch_id, 0)
        on conflict (product_id, branch_id) do nothing;

        select quantity into v_prev_qty
        from public.branch_stock
        where product_id = v_prod.id and branch_id = p_branch_id
        for update;

        if not v_allow_oos and not v_allow_neg and v_prev_qty < v_deduct_qty then
          raise exception 'STOCK_INSUFFICIENT:%:disponible % requerido %', v_prod.name, v_prev_qty, v_deduct_qty;
        end if;

        if v_prev_qty < v_deduct_qty then
          v_stock_warnings := v_stock_warnings || jsonb_build_object(
            'productId', v_prod.id, 'productName', v_prod.name, 'available', v_prev_qty, 'requested', v_deduct_qty
          );
        end if;

        v_new_qty := case when v_allow_neg then v_prev_qty - v_deduct_qty else greatest(0, v_prev_qty - v_deduct_qty) end;

        update public.branch_stock
        set quantity = v_new_qty, updated_at = now()
        where product_id = v_prod.id and branch_id = p_branch_id;

        insert into public.stock_movements (
          organization_id, product_id, product_name, branch_id, reference, reference_type,
          previous_stock, type, quantity, new_stock, user_id, user_name
        ) values (
          p_org_id, v_prod.id, v_prod.name, p_branch_id, 'Entrega de Venta #' || v_next_num::text, 'venta',
          v_prev_qty, 'salida', -v_deduct_qty, v_new_qty, (select auth.uid()), coalesce(p_cashier_name, 'Sistema')
        );
      end if;
    end if;
  end loop;

  -- 4. Pagos y movimientos de caja
  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if (v_pay->>'amount')::numeric > 0 then
      insert into public.sale_payments (sale_id, amount, method, register_name)
      values (v_sale_id, (v_pay->>'amount')::numeric, v_pay->>'method', coalesce(v_pay->>'registerName', 'Caja Principal'));

      insert into public.money_movements (
        organization_id, branch_id, register_id, register_name, sale_id, concept, method, type, category, amount, user_name
      ) values (
        p_org_id, p_branch_id, p_register_id, coalesce(v_pay->>'registerName', 'Caja Principal'),
        v_sale_id, 'Venta #' || v_next_num::text, v_pay->>'method', 'entrada', 'venta',
        (v_pay->>'amount')::numeric, coalesce(p_cashier_name, 'Sistema')
      );
    end if;
  end loop;

  -- 5. Monedero electrónico atómico
  if p_customer_id is not null and p_paid_amount > 0 and coalesce((v_org.wallet_config->>'enabled')::boolean, false) then
    update public.customers
    set wallet_balance = round(wallet_balance + (p_paid_amount * coalesce((v_org.wallet_config->>'cashbackPercent')::numeric, 1) / 100.0), 2)
    where id = p_customer_id and organization_id = p_org_id and wallet_enabled = true;
  end if;

  -- 6. Factura CFDI atómica con folio único
  if p_wants_invoice then
    v_inv_num := public.next_org_counter(p_org_id, 'invoice_folio', 15151);
    v_invoice_folio := 'F' || v_inv_num::text;
    v_invoice_uuid := upper(gen_random_uuid()::text);

    insert into public.invoices (
      organization_id, branch_id, customer_id, folio, uuid_sat,
      customer_name, customer_rfc, type, sale_ids, cfdi_use, payment_method, status, total
    ) values (
      p_org_id, p_branch_id, p_customer_id,
      v_invoice_folio, v_invoice_uuid,
      coalesce(nullif(p_customer_name, ''), 'Público en General'),
      coalesce((select billing->>'rfc' from public.customers where id = p_customer_id), 'XAXX010101000'),
      'Individual', array[v_sale_id],
      case when p_customer_id is not null then 'G03 - Gastos en general' else 'S01 - Sin efectos fiscales' end,
      coalesce(p_payment_method, 'Efectivo'), 'Timbrada', p_total
    ) returning id into v_invoice_id;

    update public.sales set invoice_id = v_invoice_id where id = v_sale_id;
  end if;

  v_result := jsonb_build_object(
    'saleId', v_sale_id,
    'saleNumber', v_next_num,
    'folio', v_folio,
    'invoiceId', v_invoice_id,
    'invoiceFolio', v_invoice_folio,
    'invoiceUuid', v_invoice_uuid,
    'stockWarnings', v_stock_warnings
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'complete_pos_sale', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_complete_pos_sale_v2 to authenticated;

-- ============================================================================
-- 6. RPC: AJUSTE DE STOCK ATÓMICO POR DELTA (NUNCA SOBRESCRITURA ABSOLUTA)
-- ============================================================================

create or replace function public.rpc_adjust_stock(
  p_org_id uuid,
  p_branch_id uuid,
  p_items jsonb, -- [{productId, delta}]
  p_reference text,
  p_reference_type text,
  p_user_name text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_item jsonb;
  v_prod record;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_delta numeric;
  v_allow_neg boolean;
  v_updated jsonb := '[]'::jsonb;
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select coalesce((product_prefs->>'allowNegativeStock')::boolean, false)
  into v_allow_neg
  from public.organizations where id = p_org_id;

  for v_item in
    select elem
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as elem
    order by coalesce(elem->>'productId', '') asc
  loop
    v_delta := coalesce((v_item->>'delta')::numeric, 0);
    if v_delta = 0 or not ((v_item->>'productId') ~* '^[0-9a-f-]{36}$') then
      continue;
    end if;

    select id, name, track_stock, type into v_prod
    from public.products
    where id = (v_item->>'productId')::uuid and organization_id = p_org_id;

    if v_prod.id is null or not v_prod.track_stock or v_prod.type = 'servicio' then
      continue;
    end if;

    insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
    values (p_org_id, v_prod.id, p_branch_id, 0)
    on conflict (product_id, branch_id) do nothing;

    select quantity into v_prev_qty
    from public.branch_stock
    where product_id = v_prod.id and branch_id = p_branch_id
    for update;

    v_new_qty := case when v_allow_neg then v_prev_qty + v_delta else greatest(0, v_prev_qty + v_delta) end;

    update public.branch_stock
    set quantity = v_new_qty, updated_at = now()
    where product_id = v_prod.id and branch_id = p_branch_id;

    insert into public.stock_movements (
      organization_id, product_id, product_name, branch_id, reference, reference_type,
      previous_stock, type, quantity, new_stock, user_id, user_name
    ) values (
      p_org_id, v_prod.id, v_prod.name, p_branch_id,
      coalesce(p_reference, 'Ajuste'), coalesce(p_reference_type, 'salida'),
      v_prev_qty, case when v_delta >= 0 then 'entrada' else 'salida' end,
      v_delta, v_new_qty, (select auth.uid()), coalesce(p_user_name, 'Sistema')
    );

    v_updated := v_updated || jsonb_build_object(
      'productId', v_prod.id, 'previousStock', v_prev_qty, 'newStock', v_new_qty
    );
  end loop;

  v_result := jsonb_build_object('ok', true, 'updated', v_updated);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'adjust_stock', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_adjust_stock to authenticated;

-- ============================================================================
-- 7. RPC: CORTE DE CAJA ATÓMICO AISLADO POR SUCURSAL Y CAJA
-- ============================================================================

create or replace function public.rpc_create_cash_cut(
  p_org_id uuid,
  p_branch_id uuid,
  p_register_name text,
  p_user_name text,
  p_expected_total numeric,
  p_counted_total numeric,
  p_difference_total numeric,
  p_initial_cash numeric,
  p_withdrawn_at_cut numeric,
  p_remaining_cash numeric,
  p_comments text,
  p_lines jsonb,
  p_idempotency_key text default null,
  p_cut_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_cut_id uuid;
  v_reg_name text := coalesce(nullif(p_register_name, ''), 'Caja Principal');
  v_result jsonb;
begin
  if not public.has_org_permission(p_org_id, 'cajas.cortes') then
    raise exception 'No autorizado para realizar cortes de caja';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  insert into public.cash_cuts (
    id, organization_id, branch_id, register_name, user_name,
    expected_total, counted_total, difference_total,
    initial_cash, withdrawn_at_cut, remaining_cash, comments, lines
  ) values (
    coalesce(p_cut_id, gen_random_uuid()),
    p_org_id, p_branch_id, v_reg_name, coalesce(p_user_name, 'Sistema'),
    p_expected_total, p_counted_total, p_difference_total,
    p_initial_cash, greatest(0, p_withdrawn_at_cut), greatest(0, p_remaining_cash),
    p_comments, coalesce(p_lines, '[]'::jsonb)
  ) returning id into v_cut_id;

  -- Cerrar SOLO los movimientos abiertos de ESTA sucursal y ESTA caja
  update public.money_movements
  set cut_id = v_cut_id
  where organization_id = p_org_id
    and branch_id = p_branch_id
    and register_name = v_reg_name
    and cut_id is null;

  if p_withdrawn_at_cut > 0 then
    insert into public.money_movements (
      organization_id, branch_id, register_name, cut_id, concept, method, type, category, amount, user_name
    ) values (
      p_org_id, p_branch_id, v_reg_name, v_cut_id,
      'Retiro por Corte en Caja', 'Efectivo', 'salida', 'corte',
      -abs(p_withdrawn_at_cut), coalesce(p_user_name, 'Sistema')
    );
  end if;

  insert into public.money_movements (
    organization_id, branch_id, register_name, cut_id, concept, method, type, category, amount, user_name
  ) values (
    p_org_id, p_branch_id, v_reg_name, null,
    'Efectivo al inicio', 'Efectivo', 'entrada', 'inicio',
    greatest(0, p_remaining_cash), coalesce(p_user_name, 'Sistema')
  );

  v_result := jsonb_build_object('cutId', v_cut_id);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'create_cash_cut', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_create_cash_cut to authenticated;

-- ============================================================================
-- 8. RPC: FACTURACIÓN CFDI ATÓMICA (ANTI DOBLE-FACTURACIÓN Y FOLIO ÚNICO)
-- ============================================================================

create or replace function public.rpc_emit_invoice(
  p_org_id uuid,
  p_branch_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_rfc text,
  p_type text,
  p_sale_ids uuid[],
  p_cfdi_use text,
  p_payment_method text,
  p_status text,
  p_total numeric,
  p_footer_note text default null,
  p_period_label text default null,
  p_idempotency_key text default null,
  p_invoice_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_already_invoiced integer;
  v_inv_num integer;
  v_folio text;
  v_uuid text;
  v_invoice_id uuid;
  v_result jsonb;
begin
  if not public.has_org_permission(p_org_id, 'facturas.facturar') then
    raise exception 'No autorizado para emitir facturas';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  -- Bloquear las ventas en orden para impedir doble facturación simultánea
  if array_length(p_sale_ids, 1) > 0 then
    perform id from public.sales
    where organization_id = p_org_id and id = any(p_sale_ids)
    order by id asc
    for update;

    select count(*) into v_already_invoiced
    from public.sales
    where organization_id = p_org_id and id = any(p_sale_ids) and invoice_id is not null;

    if v_already_invoiced > 0 then
      raise exception 'INVOICE_ALREADY_EXISTS:Una o más ventas ya cuentan con factura timbrada';
    end if;
  end if;

  v_inv_num := public.next_org_counter(p_org_id, 'invoice_folio', 15151);
  v_folio := 'F' || v_inv_num::text;
  v_uuid := upper(gen_random_uuid()::text);

  insert into public.invoices (
    id, organization_id, branch_id, customer_id, folio, uuid_sat,
    customer_name, customer_rfc, type, sale_ids, cfdi_use,
    payment_method, status, total, footer_note, period_label
  ) values (
    coalesce(p_invoice_id, gen_random_uuid()),
    p_org_id, p_branch_id, p_customer_id, v_folio, v_uuid,
    coalesce(nullif(p_customer_name, ''), 'Público en General'),
    coalesce(nullif(p_customer_rfc, ''), 'XAXX010101000'),
    coalesce(p_type, 'Individual'), coalesce(p_sale_ids, '{}'),
    coalesce(p_cfdi_use, 'S01 - Sin efectos fiscales'),
    coalesce(p_payment_method, 'Efectivo'),
    coalesce(p_status, 'Timbrada'),
    p_total, p_footer_note, p_period_label
  ) returning id into v_invoice_id;

  if array_length(p_sale_ids, 1) > 0 then
    update public.sales
    set invoice_id = v_invoice_id
    where organization_id = p_org_id and id = any(p_sale_ids);
  end if;

  v_result := jsonb_build_object(
    'invoiceId', v_invoice_id,
    'folio', v_folio,
    'uuid', v_uuid
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'emit_invoice', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_emit_invoice to authenticated;

-- ============================================================================
-- 9. RPC: COBRO DE VENTA ATÓMICO (CON LOCK DE DEUDA)
-- ============================================================================

create or replace function public.rpc_register_sale_payment(
  p_org_id uuid,
  p_sale_id uuid,
  p_amount numeric,
  p_method text,
  p_register_name text,
  p_user_name text,
  p_from_portal boolean default false,
  p_proof_file_name text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_sale public.sales%rowtype;
  v_new_paid numeric;
  v_new_status text;
  v_history jsonb;
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and organization_id = p_org_id
  for update;

  if v_sale.id is null then
    raise exception 'Venta no encontrada';
  end if;

  v_new_paid := round(least(v_sale.total, v_sale.paid_amount + greatest(0, p_amount)), 2);
  v_new_status := case when v_new_paid >= v_sale.total - 0.01 then 'pagada' else 'deuda_pendiente' end;

  v_history := jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid()::text,
    'date', now(),
    'user', coalesce(p_user_name, 'Sistema'),
    'action', 'Cobro registrado por $' || to_char(p_amount, 'FM999999990.00') || ' (' || coalesce(p_method, 'Efectivo') || ')',
    'kind', 'payment'
  )) || coalesce(v_sale.history, '[]'::jsonb);

  insert into public.sale_payments (sale_id, amount, method, register_name, proof_file_name, from_portal)
  values (p_sale_id, p_amount, coalesce(p_method, 'Efectivo'), coalesce(p_register_name, 'Caja Principal'), p_proof_file_name, coalesce(p_from_portal, false));

  update public.sales
  set paid_amount = v_new_paid, payment_status = v_new_status, history = v_history
  where id = p_sale_id;

  insert into public.money_movements (
    organization_id, branch_id, register_name, sale_id, concept, method, type, category, amount, user_name
  ) values (
    p_org_id, v_sale.branch_id, coalesce(p_register_name, 'Caja Principal'), p_sale_id,
    'Cobro Venta #' || v_sale.number::text || case when p_from_portal then ' (Portal)' else '' end,
    coalesce(p_method, 'Efectivo'), 'entrada', 'cobro', p_amount, coalesce(p_user_name, 'Sistema')
  );

  v_result := jsonb_build_object(
    'saleId', p_sale_id,
    'paidAmount', v_new_paid,
    'paymentStatus', v_new_status
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'register_sale_payment', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_register_sale_payment to authenticated;

-- ============================================================================
-- 10. TIENDA PÚBLICA MULTI-TENANT Y PORTAL DEL CLIENTE SEGURO
-- ============================================================================

create or replace function public.rpc_get_public_catalog(p_org_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org public.organizations%rowtype;
  v_branch_id uuid;
  v_products jsonb;
  v_categories jsonb;
begin
  select * into v_org from public.organizations where slug = p_org_slug limit 1;
  if v_org.id is null then
    return jsonb_build_object('found', false);
  end if;

  select id into v_branch_id from public.branches
  where organization_id = v_org.id order by is_default desc, created_at asc limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'sku', p.sku,
    'category', p.category,
    'brand', p.brand,
    'unit', p.unit,
    'description', p.description,
    'accent', p.accent,
    'imageUrl', p.image_url,
    'trackStock', p.track_stock,
    'type', p.type,
    'price', coalesce((
      select pp.price
      from public.product_prices pp
      join public.price_lists pl on pl.id = pp.price_list_id
      where pp.product_id = p.id and pl.is_default = true
      limit 1
    ), 0),
    'availableStock', greatest(0, coalesce((
      select (bs.quantity - bs.reserved)
      from public.branch_stock bs
      where bs.product_id = p.id and bs.branch_id = v_branch_id
      limit 1
    ), 0))
  ) order by p.created_at desc), '[]'::jsonb)
  into v_products
  from public.products p
  where p.organization_id = v_org.id and p.show_in_catalog = true;

  select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb)
  into v_categories
  from public.categories c
  where c.organization_id = v_org.id and c.show_in_catalog = true;

  return jsonb_build_object(
    'found', true,
    'organization', jsonb_build_object(
      'id', v_org.id,
      'name', v_org.name,
      'slug', v_org.slug,
      'phone', v_org.phone,
      'logoUrl', v_org.logo_url,
      'catalogConfig', v_org.catalog_config,
      'productPrefs', v_org.product_prefs
    ),
    'categories', v_categories,
    'products', v_products
  );
end;
$$;

grant execute on function public.rpc_get_public_catalog to anon, authenticated;

create or replace function public.rpc_create_public_order_v2(
  p_org_slug text,
  p_buyer_name text,
  p_buyer_phone text,
  p_buyer_email text,
  p_delivery_method text,
  p_payment_method text,
  p_items jsonb, -- [{productId, quantity}]
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org public.organizations%rowtype;
  v_cached jsonb;
  v_branch_id uuid;
  v_sale_id uuid;
  v_seed_num integer;
  v_next_num integer;
  v_total numeric := 0;
  v_item jsonb;
  v_prod record;
  v_price numeric;
  v_avail numeric;
  v_allow_oos boolean;
  v_result jsonb;
begin
  select * into v_org from public.organizations where slug = p_org_slug limit 1;
  if v_org.id is null or not coalesce((v_org.catalog_config->>'enabled')::boolean, false) then
    raise exception 'Catálogo no disponible';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = v_org.id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  v_allow_oos := coalesce((v_org.catalog_config->>'allowOutOfStockOrders')::boolean, false);

  select id into v_branch_id from public.branches
  where organization_id = v_org.id order by is_default desc, created_at asc limit 1;

  select coalesce(max(number), 0) + 1 into v_seed_num from public.sales where organization_id = v_org.id;
  v_next_num := public.next_org_counter(v_org.id, 'sale_number', v_seed_num);

  insert into public.sales (
    organization_id, number, branch_id, customer_name, payment_status, delivery_status,
    delivery_method, channel, cashier_name, payment_method, subtotal, discount, total, paid_amount, notes
  ) values (
    v_org.id, v_next_num, v_branch_id, trim(p_buyer_name), 'impaga', 'no_entregada',
    case when p_delivery_method ilike '%retiro%' then 'retiro' else 'envio' end,
    'Catálogo en Línea', 'Catálogo en Línea', coalesce(p_payment_method, 'Contra Entrega'), 0, 0, 0, 0,
    'Entrega: ' || coalesce(p_delivery_method, '') || ' · Tel: +52 ' || coalesce(p_buyer_phone, '') || coalesce(' · ' || nullif(p_buyer_email, ''), '')
  ) returning id into v_sale_id;

  for v_item in
    select elem
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as elem
    order by coalesce(elem->>'productId', '') asc
  loop
    select p.id, p.name, p.cost, p.track_stock, p.type into v_prod
    from public.products p
    where p.id = (v_item->>'productId')::uuid and p.organization_id = v_org.id and p.show_in_catalog = true;

    if v_prod.id is not null then
      if v_prod.track_stock and v_prod.type <> 'servicio' then
        insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
        values (v_org.id, v_prod.id, v_branch_id, 0, 0)
        on conflict (product_id, branch_id) do nothing;

        select (quantity - reserved) into v_avail
        from public.branch_stock
        where product_id = v_prod.id and branch_id = v_branch_id
        for update;

        if not v_allow_oos and v_avail < (v_item->>'quantity')::numeric then
          raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_prod.name, greatest(0, v_avail);
        end if;

        -- Reservar stock atómicamente para que POS y otros clientes lo vean
        update public.branch_stock
        set reserved = reserved + (v_item->>'quantity')::numeric, updated_at = now()
        where product_id = v_prod.id and branch_id = v_branch_id;
      end if;

      select coalesce(pp.price, 0) into v_price
      from public.product_prices pp
      join public.price_lists pl on pl.id = pp.price_list_id
      where pp.product_id = v_prod.id and pl.is_default = true
      limit 1;

      insert into public.sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
      values (v_sale_id, v_prod.id, v_prod.name, (v_item->>'quantity')::numeric, coalesce(v_price, 0), v_prod.cost);

      v_total := v_total + (coalesce(v_price, 0) * (v_item->>'quantity')::numeric);
    end if;
  end loop;

  update public.sales set subtotal = v_total, total = v_total where id = v_sale_id;

  v_result := jsonb_build_object('saleId', v_sale_id, 'orderNumber', v_next_num, 'total', v_total);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (v_org.id, p_idempotency_key, 'create_public_order', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_create_public_order_v2 to anon, authenticated;

create or replace function public.rpc_get_client_portal(p_portal_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cust public.customers%rowtype;
  v_org public.organizations%rowtype;
  v_sales jsonb;
  v_quotes jsonb;
begin
  select * into v_cust from public.customers where portal_token = p_portal_token or id = p_portal_token limit 1;
  if v_cust.id is null then
    return jsonb_build_object('found', false);
  end if;

  select * into v_org from public.organizations where id = v_cust.organization_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id,
    'number', s.number,
    'folio', s.folio,
    'date', s.created_at,
    'paymentStatus', s.payment_status,
    'deliveryStatus', s.delivery_status,
    'total', s.total,
    'paidAmount', s.paid_amount,
    'paymentMethod', s.payment_method
  ) order by s.created_at desc), '[]'::jsonb)
  into v_sales
  from public.sales s
  where s.organization_id = v_cust.organization_id and s.customer_id = v_cust.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'number', q.number,
    'createdAt', q.created_at,
    'validUntil', q.valid_until,
    'status', q.status,
    'total', q.total
  ) order by q.created_at desc), '[]'::jsonb)
  into v_quotes
  from public.quotes q
  where q.organization_id = v_cust.organization_id and q.customer_id = v_cust.id;

  return jsonb_build_object(
    'found', true,
    'organization', jsonb_build_object(
      'name', v_org.name,
      'slug', v_org.slug,
      'phone', v_org.phone,
      'logoUrl', v_org.logo_url,
      'bankTransferInfo', v_org.bank_transfer_info,
      'catalogConfig', v_org.catalog_config,
      'whatsappConfig', v_org.whatsapp_config
    ),
    'customer', jsonb_build_object(
      'id', v_cust.id,
      'firstName', v_cust.first_name,
      'lastName', v_cust.last_name,
      'phone', v_cust.phone,
      'email', v_cust.email,
      'walletEnabled', v_cust.wallet_enabled,
      'walletBalance', v_cust.wallet_balance,
      'creditLimit', v_cust.credit_limit
    ),
    'sales', v_sales,
    'quotes', v_quotes
  );
end;
$$;

grant execute on function public.rpc_get_client_portal to anon, authenticated;

create or replace function public.rpc_notify_portal_payment(
  p_portal_token uuid,
  p_amount numeric,
  p_proof_file_name text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cust public.customers%rowtype;
  v_cached jsonb;
  v_remaining numeric := round(greatest(0, coalesce(p_amount, 0)), 2);
  v_applied_total numeric := 0;
  v_sale record;
  v_debt numeric;
  v_apply numeric;
  v_new_paid numeric;
  v_new_status text;
  v_cust_name text;
  v_result jsonb;
begin
  if v_remaining <= 0 then
    raise exception 'Monto inválido';
  end if;

  select * into v_cust from public.customers where portal_token = p_portal_token or id = p_portal_token limit 1;
  if v_cust.id is null then
    raise exception 'Cliente no encontrado';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = v_cust.organization_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  v_cust_name := trim(coalesce(v_cust.first_name, '') || ' ' || coalesce(v_cust.last_name, ''));

  for v_sale in
    select * from public.sales
    where organization_id = v_cust.organization_id
      and customer_id = v_cust.id
      and total > paid_amount
    order by created_at asc
    for update
  loop
    exit when v_remaining <= 0;
    v_debt := round(v_sale.total - v_sale.paid_amount, 2);
    if v_debt <= 0 then continue; end if;

    v_apply := round(least(v_debt, v_remaining), 2);
    v_remaining := round(v_remaining - v_apply, 2);
    v_applied_total := round(v_applied_total + v_apply, 2);
    v_new_paid := round(v_sale.paid_amount + v_apply, 2);
    v_new_status := case when v_new_paid >= v_sale.total - 0.01 then 'pagada' else 'deuda_pendiente' end;

    insert into public.sale_payments (sale_id, amount, method, register_name, proof_file_name, from_portal)
    values (v_sale.id, v_apply, 'Transferencia', 'Portal Cliente', p_proof_file_name, true);

    update public.sales
    set paid_amount = v_new_paid, payment_status = v_new_status
    where id = v_sale.id;

    insert into public.money_movements (
      organization_id, branch_id, register_name, sale_id, concept, method, type, category, amount, user_name
    ) values (
      v_cust.organization_id, v_sale.branch_id, 'Portal Cliente', v_sale.id,
      'Cobro Venta #' || v_sale.number::text || ' (Portal)', 'Transferencia', 'entrada', 'cobro',
      v_apply, v_cust_name
    );
  end loop;

  v_result := jsonb_build_object('ok', true, 'appliedTotal', v_applied_total);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (v_cust.organization_id, p_idempotency_key, 'notify_portal_payment', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_notify_portal_payment to anon, authenticated;

-- Limpieza opcional de claves de idempotencia antiguas (>30 días)
create or replace function public.rpc_cleanup_old_idempotency_keys()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.idempotency_keys where created_at < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- ============================================================================
-- 12. UNICIDAD DE CÓDIGO DE BARRAS POR ORGANIZACIÓN (ANTI-DUPLICADOS EN POS)
-- ============================================================================

-- Limpiar duplicados existentes (si hubiera) agregando sufijo antes de crear índice único parcial
do $$
declare
  r record;
begin
  for r in
    select id, barcode, row_number() over (partition by organization_id, barcode order by created_at asc, id asc) as rn
    from public.products
    where coalesce(trim(barcode), '') <> ''
  loop
    if r.rn > 1 then
      update public.products
      set barcode = r.barcode || '-DUP' || r.rn::text
      where id = r.id;
    end if;
  end loop;
end $$;

create unique index if not exists idx_products_org_barcode_unique
  on public.products(organization_id, barcode)
  where coalesce(trim(barcode), '') <> '';

-- ============================================================================
-- 13. RPC: CANCELACIÓN / DEVOLUCIÓN ATÓMICA DE VENTAS (CON PROTECCIÓN FISCAL Y DE CORTE)
-- ============================================================================

create or replace function public.rpc_cancel_or_return_sale(
  p_org_id uuid,
  p_sale_id uuid,
  p_mode text default 'delete', -- 'delete' (anular en turno abierto) | 'return' (devolución contable)
  p_user_name text default 'Sistema',
  p_reason text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_sale public.sales%rowtype;
  v_inv_status text;
  v_has_closed_cut boolean;
  v_item record;
  v_prod record;
  v_comp record;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_restore_qty numeric;
  v_result jsonb;
begin
  if p_mode = 'return' then
    if not public.has_org_permission(p_org_id, 'ventas.pasadas.devolver') then
      raise exception 'No autorizado para registrar devoluciones';
    end if;
  else
    if not public.has_org_permission(p_org_id, 'ventas.pasadas.cancelar') then
      raise exception 'No autorizado para cancelar o eliminar ventas';
    end if;
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id and organization_id = p_org_id
  for update;

  if v_sale.id is null then
    raise exception 'Venta no encontrada';
  end if;

  -- 1. Protección fiscal: no permitir anular si tiene factura CFDI activa (Timbrada)
  if v_sale.invoice_id is not null then
    select status into v_inv_status
    from public.invoices
    where id = v_sale.invoice_id and organization_id = p_org_id;

    if v_inv_status is not null and v_inv_status <> 'Cancelada' then
      raise exception 'SALE_HAS_ACTIVE_INVOICE:Esta venta tiene una factura CFDI activa. Cancela primero la factura antes de continuar.';
    end if;
  end if;

  -- 2. Protección de corte de caja: no permitir borrar ventas ya cerradas en un corte histórico
  select exists (
    select 1 from public.money_movements
    where organization_id = p_org_id and sale_id = p_sale_id and cut_id is not null
  ) into v_has_closed_cut;

  if p_mode = 'delete' and v_has_closed_cut then
    raise exception 'SALE_IN_CLOSED_CUT:Esta venta ya pertenece a un corte de caja cerrado. Usa "Devolución" para registrar la salida de dinero sin alterar el corte histórico.';
  end if;

  -- 3. Restaurar stock atómicamente si la venta fue entregada
  if v_sale.delivery_status = 'entregada' then
    for v_item in
      select * from public.sale_items
      where sale_id = p_sale_id and product_id is not null
      order by product_id asc
    loop
      select id, name, track_stock, type into v_prod
      from public.products
      where id = v_item.product_id and organization_id = p_org_id;

      if v_prod.id is not null and v_prod.type = 'kit' then
        for v_comp in
          select pr.component_product_id as pid, pr.quantity as comp_qty, cp.name as comp_name, cp.track_stock, cp.type
          from public.product_recipes pr
          join public.products cp on cp.id = pr.component_product_id
          where pr.product_id = v_prod.id and pr.kind = 'kit'
          order by pr.component_product_id asc
        loop
          if v_comp.track_stock and v_comp.type <> 'servicio' then
            v_restore_qty := v_comp.comp_qty * v_item.quantity;
            insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
            values (p_org_id, v_comp.pid, v_sale.branch_id, 0)
            on conflict (product_id, branch_id) do nothing;

            select quantity into v_prev_qty
            from public.branch_stock
            where product_id = v_comp.pid and branch_id = v_sale.branch_id
            for update;

            v_new_qty := v_prev_qty + v_restore_qty;

            update public.branch_stock
            set quantity = v_new_qty, updated_at = now()
            where product_id = v_comp.pid and branch_id = v_sale.branch_id;

            insert into public.stock_movements (
              organization_id, product_id, product_name, branch_id, reference, reference_type,
              previous_stock, type, quantity, new_stock, user_id, user_name
            ) values (
              p_org_id, v_comp.pid, v_comp.comp_name, v_sale.branch_id,
              (case when p_mode = 'return' then 'Devolución' else 'Cancelación' end) || ' Venta #' || v_sale.number::text || ' (Kit: ' || v_prod.name || ')',
              'venta', v_prev_qty, 'entrada', v_restore_qty, v_new_qty, (select auth.uid()), coalesce(p_user_name, 'Sistema')
            );
          end if;
        end loop;
      elsif v_prod.id is not null and v_prod.track_stock and v_prod.type <> 'servicio' then
        v_restore_qty := v_item.quantity;
        insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
        values (p_org_id, v_prod.id, v_sale.branch_id, 0)
        on conflict (product_id, branch_id) do nothing;

        select quantity into v_prev_qty
        from public.branch_stock
        where product_id = v_prod.id and branch_id = v_sale.branch_id
        for update;

        v_new_qty := v_prev_qty + v_restore_qty;

        update public.branch_stock
        set quantity = v_new_qty, updated_at = now()
        where product_id = v_prod.id and branch_id = v_sale.branch_id;

        insert into public.stock_movements (
          organization_id, product_id, product_name, branch_id, reference, reference_type,
          previous_stock, type, quantity, new_stock, user_id, user_name
        ) values (
          p_org_id, v_prod.id, v_prod.name, v_sale.branch_id,
          (case when p_mode = 'return' then 'Devolución' else 'Cancelación' end) || ' Venta #' || v_sale.number::text,
          'venta', v_prev_qty, 'entrada', v_restore_qty, v_new_qty, (select auth.uid()), coalesce(p_user_name, 'Sistema')
        );
      end if;
    end loop;
  end if;

  if p_mode = 'return' then
    -- Devolución contable: registra salida en caja abierta y marca venta como devuelta en historial
    if v_sale.paid_amount > 0 then
      insert into public.money_movements (
        organization_id, branch_id, register_id, register_name, sale_id, concept, method, type, category, amount, user_name
      ) values (
        p_org_id, v_sale.branch_id, v_sale.register_id, 'Caja Principal', p_sale_id,
        'Devolución Venta #' || v_sale.number::text || coalesce(' · ' || nullif(p_reason, ''), ''),
        coalesce(v_sale.payment_method, 'Efectivo'), 'salida', 'devolucion',
        -abs(v_sale.paid_amount), coalesce(p_user_name, 'Sistema')
      );
    end if;

    update public.sales
    set delivery_status = 'no_entregada',
        paid_amount = 0,
        payment_status = 'impaga',
        history = jsonb_build_array(jsonb_build_object(
          'id', gen_random_uuid()::text,
          'date', now(),
          'user', coalesce(p_user_name, 'Sistema'),
          'action', 'Devolución registrada' || coalesce(': ' || nullif(p_reason, ''), ''),
          'kind', 'edit'
        )) || coalesce(history, '[]'::jsonb)
    where id = p_sale_id;
  else
    -- Eliminación limpia dentro del turno abierto (cascada elimina sale_items, sale_payments y money_movements)
    delete from public.sales where id = p_sale_id and organization_id = p_org_id;
  end if;

  v_result := jsonb_build_object('ok', true, 'mode', p_mode, 'saleId', p_sale_id);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'cancel_or_return_sale', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_cancel_or_return_sale to authenticated;

-- ============================================================================
-- 11. REALTIME COMPLETO PARA TODAS LAS TABLAS OPERATIVAS Y DE CONFIGURACIÓN
-- ============================================================================

do $$
declare
  t text;
  rt_tables text[] := array[
    'organizations', 'organization_members', 'standalone_sellers',
    'branches', 'warehouses', 'cash_registers', 'sale_numbering_series', 'price_lists',
    'categories', 'brands', 'units', 'products', 'product_prices', 'branch_stock',
    'stock_transfers', 'stock_adjustments', 'manufacturing_orders', 'suppliers', 'purchases',
    'customers', 'invoices', 'sales', 'quotes', 'promotions',
    'bank_accounts', 'payment_methods', 'cash_cuts', 'money_movements'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array rt_tables loop
      begin
        execute format('alter publication supabase_realtime add table public.%I;', t);
      exception when duplicate_object then
        null;
      end;
    end loop;
  end if;
end $$;
