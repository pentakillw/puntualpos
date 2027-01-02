-- ============================================================================
-- PuntualPOS — Migración Integral de Hardening, RLS, RPCs, CRM y Leads
-- 100% idempotente. Ejecutar en Supabase SQL Editor o vía supabase db push.
-- ============================================================================

-- ============================================================================
-- 1. ENDURECER RLS EN TABLAS SENSIBLES (SOLO ADMINS PUEDEN MODIFICAR)
-- ============================================================================

-- Helper para reemplazar política FOR ALL por SELECT (miembros) + WRITE (admins)
do $$
declare
  v_table text;
  v_tables text[] := array[
    'organization_members',
    'branches',
    'warehouses',
    'cash_registers',
    'price_lists',
    'sale_numbering_series',
    'payment_methods',
    'bank_accounts'
  ];
  v_pol record;
begin
  foreach v_table in array v_tables loop
    if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = v_table) then
      for v_pol in
        select policyname from pg_policies where schemaname = 'public' and tablename = v_table
      loop
        execute format('drop policy if exists %I on public.%I', v_pol.policyname, v_table);
      end loop;

      execute format(
        'create policy %I on public.%I for select to authenticated using (public.is_org_member(organization_id))',
        v_table || '_member_select', v_table
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (public.is_org_admin(organization_id))',
        v_table || '_admin_insert', v_table
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id))',
        v_table || '_admin_update', v_table
      );
      execute format(
        'create policy %I on public.%I for delete to authenticated using (public.is_org_admin(organization_id))',
        v_table || '_admin_delete', v_table
      );
    end if;
  end loop;
end $$;

-- Organizations: miembros leen, solo admins actualizan
do $$
declare
  v_pol record;
begin
  for v_pol in
    select policyname from pg_policies where schemaname = 'public' and tablename = 'organizations'
  loop
    execute format('drop policy if exists %I on public.organizations', v_pol.policyname);
  end loop;
  create policy "organizations_member_select" on public.organizations
    for select to authenticated using (public.is_org_member(id));
  create policy "organizations_admin_update" on public.organizations
    for update to authenticated using (public.is_org_admin(id)) with check (public.is_org_admin(id));
end $$;

-- ============================================================================
-- 2. ENDURECER rpc_patch_organization_config Y rpc_set_member_pin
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
    'bank_transfer_info', 'setup_tasks', 'cash_security_config', 'email_notifications'
  ];
  v_result jsonb;
begin
  if p_column = 'setup_tasks' then
    if not public.is_org_member(p_org_id) then
      raise exception 'No autorizado para modificar esta organización';
    end if;
  else
    if not public.is_org_admin(p_org_id) then
      raise exception 'Solo propietarios o administradores pueden modificar la configuración (%)', p_column;
    end if;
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

grant execute on function public.rpc_patch_organization_config(uuid, text, jsonb) to authenticated;

-- Blindar rpc_set_member_pin: solo admins pueden cambiar is_pin_master y max_discount_percent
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
  v_is_admin boolean := public.is_org_admin(p_org_id);
begin
  select user_id into v_target_user_id
  from public.organization_members
  where id = p_member_id and organization_id = p_org_id;

  if v_target_user_id is null then
    raise exception 'Miembro no encontrado';
  end if;

  if not v_is_admin and v_target_user_id <> (select auth.uid()) then
    raise exception 'No autorizado para configurar este PIN';
  end if;

  if v_is_admin then
    update public.organization_members
    set pin_hash = case when p_pin_hash is null or trim(p_pin_hash) = '' then null else trim(p_pin_hash) end,
        is_pin_master = coalesce(p_is_pin_master, is_pin_master),
        max_discount_percent = p_max_discount_percent,
        pin_failed_attempts = 0,
        pin_locked_until = null
    where id = p_member_id and organization_id = p_org_id;
  else
    -- Usuario no admin solo puede cambiar su propio pin_hash, nunca elevar privilegios
    update public.organization_members
    set pin_hash = case when p_pin_hash is null or trim(p_pin_hash) = '' then null else trim(p_pin_hash) end,
        pin_failed_attempts = 0,
        pin_locked_until = null
    where id = p_member_id and organization_id = p_org_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.rpc_set_member_pin(uuid, uuid, text, boolean, numeric) to authenticated;

-- RPC admin para actualizar miembro completo (incluye sucursales/cajas asignadas y perfil)
create or replace function public.rpc_update_member_full(
  p_org_id uuid,
  p_member_id uuid,
  p_role text default null,
  p_permissions text[] default null,
  p_is_seller boolean default null,
  p_active boolean default null,
  p_assigned_branch_ids uuid[] default null,
  p_assigned_register_ids uuid[] default null,
  p_first_name text default null,
  p_last_name text default null,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
begin
  if not public.is_org_admin(p_org_id) then
    raise exception 'Solo administradores pueden editar miembros del equipo';
  end if;

  select user_id into v_user_id
  from public.organization_members
  where id = p_member_id and organization_id = p_org_id;

  if v_user_id is null then
    raise exception 'Miembro no encontrado';
  end if;

  update public.organization_members
  set role = coalesce(p_role, role),
      permissions = coalesce(p_permissions, permissions),
      is_seller = coalesce(p_is_seller, is_seller),
      active = coalesce(p_active, active),
      assigned_branch_ids = coalesce(p_assigned_branch_ids, assigned_branch_ids),
      assigned_register_ids = coalesce(p_assigned_register_ids, assigned_register_ids)
  where id = p_member_id and organization_id = p_org_id;

  if p_first_name is not null or p_last_name is not null or p_phone is not null then
    update public.profiles
    set first_name = coalesce(nullif(trim(p_first_name), ''), first_name),
        last_name = coalesce(trim(p_last_name), last_name),
        phone = coalesce(trim(p_phone), phone)
    where id = v_user_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.rpc_update_member_full(uuid, uuid, text, text[], boolean, boolean, uuid[], uuid[], text, text, text) to authenticated;

-- ============================================================================
-- 3. CORREGIR rpc_complete_pos_sale_v2 (FOLIOS POR SUCURSAL, FEFO, MONEDERO, CRÉDITO)
-- ============================================================================

-- Limpiar posible firma sobrecargada anterior si se ejecutó parcialmente
drop function if exists public.rpc_complete_pos_sale_v2(
  uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text,
  numeric, numeric, numeric, numeric, date, text, jsonb, jsonb, jsonb, boolean, text, boolean, uuid, uuid
);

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
  p_due_date timestamp with time zone,
  p_notes text,
  p_wants_invoice boolean,
  p_items jsonb,
  p_payments jsonb,
  p_idempotency_key text default null,
  p_sale_id uuid default null,
  p_allow_offline_oversell boolean default false,
  p_prescription_data jsonb default null,
  p_shift_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cached jsonb;
  v_org record;
  v_allow_oos boolean;
  v_allow_neg boolean;
  v_lot_mode text;
  v_wallet_cfg jsonb;
  v_customer_prefs jsonb;
  v_seed_num integer;
  v_next_num integer;
  v_series_id uuid;
  v_serie text;
  v_series_next integer;
  v_folio text;
  v_sale_id uuid;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_comp record;
  v_prev_qty numeric;
  v_prev_res numeric;
  v_avail_qty numeric;
  v_new_qty numeric;
  v_deduct_qty numeric;
  v_rem_lot numeric;
  v_take_lot numeric;
  v_lot record;
  v_first_lot_num text;
  v_pay jsonb;
  v_wallet_redeem numeric := 0;
  v_wallet_earned numeric := 0;
  v_wallet_pct numeric := 0;
  v_cust public.customers%rowtype;
  v_existing_debt numeric := 0;
  v_credit_limit numeric := 0;
  v_invoice_id uuid;
  v_invoice_folio text;
  v_invoice_uuid text;
  v_inv_num integer;
  v_stock_warnings jsonb := '[]'::jsonb;
  v_delivery_method text;
  v_result jsonb;
begin
  if not public.has_org_permission(p_org_id, 'ventas.pos.vender') then
    raise exception 'No autorizado para registrar ventas en esta organización';
  end if;

  if p_branch_id is null or not exists (
    select 1 from public.branches where id = p_branch_id and organization_id = p_org_id
  ) then
    raise exception 'La sucursal especificada no pertenece a esta organización';
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and organization_id = p_org_id
  ) then
    raise exception 'El cliente especificado no pertenece a esta organización';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  select sales_config, product_prefs, wallet_config, customer_prefs
  into v_org
  from public.organizations
  where id = p_org_id;

  v_allow_oos := coalesce((v_org.sales_config->>'allowOutOfStockSales')::boolean, false);
  v_allow_neg := coalesce((v_org.product_prefs->>'allowNegativeStock')::boolean, false);
  v_lot_mode := lower(coalesce(v_org.product_prefs->>'lotExitMode', 'auto'));
  v_wallet_cfg := coalesce(v_org.wallet_config, '{}'::jsonb);
  v_customer_prefs := coalesce(v_org.customer_prefs, '{}'::jsonb);

  -- Validar margen mínimo en servidor si enforceMinMargin está activo (evita bypass con promos/descuentos)
  if coalesce((v_org.sales_config->>'enforceMinMargin')::boolean, false)
     and coalesce((v_org.sales_config->>'minMarginPercent')::numeric, 0) > 0
     and not coalesce(p_allow_offline_oversell, false) then
    declare
      v_total_cost numeric := 0;
      v_min_allowed numeric := 0;
    begin
      select coalesce(sum(greatest(0, coalesce((elem->>'unitCost')::numeric, 0)) * greatest(0, coalesce((elem->>'quantity')::numeric, 0))), 0)
      into v_total_cost
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as elem;

      if v_total_cost > 0 then
        v_min_allowed := round(v_total_cost * (1 + (v_org.sales_config->>'minMarginPercent')::numeric / 100.0), 2);
        if round(coalesce(p_total, 0), 2) < (v_min_allowed - 0.05) then
          raise exception 'MIN_MARGIN_VIOLATION:El total ($%) está por debajo del margen mínimo configurado (% %%)', round(coalesce(p_total, 0), 2), (v_org.sales_config->>'minMarginPercent')::numeric;
        end if;
      end if;
    end;
  end if;

  -- Validar límite de crédito y morosidad estrictamente vencida en servidor (con bloqueo FOR UPDATE)
  if p_customer_id is not null and p_payment_status in ('impaga', 'deuda_pendiente') and not coalesce(p_allow_offline_oversell, false) then
    select * into v_cust from public.customers where id = p_customer_id and organization_id = p_org_id for update;
    if coalesce((v_customer_prefs->>'restrictOverdueCredit')::boolean, false) then
      if exists (
        select 1
        from public.sales
        where organization_id = p_org_id
          and customer_id = p_customer_id
          and payment_status in ('impaga', 'deuda_pendiente')
          and (total - paid_amount) > 0.009
          and due_date is not null
          and due_date < now()
      ) then
        raise exception 'OVERDUE_CREDIT_RESTRICTED:El cliente tiene saldo vencido y la venta a crédito está restringida';
      end if;
    end if;

    v_credit_limit := coalesce(nullif(v_cust.credit_limit, 0), (v_customer_prefs->>'defaultCreditLimit')::numeric, 0);
    if coalesce(v_customer_prefs->>'creditMode', 'fixed') = 'fixed' and v_credit_limit > 0 then
      select coalesce(sum(greatest(0, total - paid_amount)), 0)
      into v_existing_debt
      from public.sales
      where organization_id = p_org_id
        and customer_id = p_customer_id
        and payment_status in ('impaga', 'deuda_pendiente');

      if (v_existing_debt + greatest(0, round(coalesce(p_total, 0) - coalesce(p_paid_amount, 0), 2))) > (v_credit_limit + 0.01) then
        raise exception 'CREDIT_LIMIT_EXCEEDED:El monto excede el límite de crédito disponible ($%)', greatest(0, v_credit_limit - v_existing_debt);
      end if;
    end if;
  end if;

  v_delivery_method := case
    when p_delivery_method in ('envio', 'retiro') then p_delivery_method
    else 'retiro'
  end;

  select coalesce(max(number), 0) + 1 into v_seed_num from public.sales where organization_id = p_org_id;
  v_next_num := public.next_org_counter(p_org_id, 'sale_number', v_seed_num);

  -- FIX: Filtrar sale_numbering_series por branch_id primero, con fallback a default global
  select id, serie, next_number into v_series_id, v_serie, v_series_next
  from public.sale_numbering_series
  where organization_id = p_org_id
    and is_default = true
    and branch_id = p_branch_id
  order by created_at asc
  limit 1
  for update;

  if v_series_id is null then
    select id, serie, next_number into v_series_id, v_serie, v_series_next
    from public.sale_numbering_series
    where organization_id = p_org_id and is_default = true
    order by created_at asc
    limit 1
    for update;
  end if;

  if v_series_id is not null then
    v_folio := case
      when coalesce(trim(v_serie), '') <> '' then trim(v_serie) || '-' || v_series_next::text
      else '#' || v_series_next::text
    end;
    update public.sale_numbering_series set next_number = next_number + 1 where id = v_series_id;
  else
    v_folio := 'A-' || v_next_num::text;
  end if;

  insert into public.sales (
    id, organization_id, number, folio, branch_id, register_id, shift_id, customer_id, customer_name,
    payment_status, delivery_status, delivery_method, delivery_address, channel,
    cashier_name, seller_name, payment_method, subtotal, discount, total, paid_amount,
    due_date, notes, prescription_data, history
  ) values (
    coalesce(p_sale_id, gen_random_uuid()),
    p_org_id, v_next_num, v_folio, p_branch_id, p_register_id, p_shift_id, p_customer_id,
    coalesce(nullif(trim(p_customer_name), ''), 'Público en General'),
    case when p_payment_status in ('pagada', 'impaga', 'deuda_pendiente') then p_payment_status else 'pagada' end,
    case when p_delivery_status in ('entregada', 'no_entregada') then p_delivery_status else 'entregada' end,
    v_delivery_method,
    p_delivery_address,
    case when p_channel in ('Punto de Venta', 'Catálogo en Línea', 'Cotización', 'Factura Directa') then p_channel else 'Punto de Venta' end,
    coalesce(nullif(p_cashier_name, ''), 'Cajero'),
    coalesce(nullif(p_seller_name, ''), p_cashier_name, 'Cajero'),
    coalesce(nullif(p_payment_method, ''), 'Efectivo'),
    round(coalesce(p_subtotal, 0), 2),
    round(coalesce(p_discount, 0), 2),
    round(coalesce(p_total, 0), 2),
    round(coalesce(p_paid_amount, 0), 2),
    p_due_date, p_notes, p_prescription_data,
    jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', now(),
      'user', coalesce(nullif(p_cashier_name, ''), 'Cajero'),
      'action', case when p_delivery_status = 'no_entregada' then 'Pedido registrado (inventario reservado)' else 'Venta registrada en POS' end,
      'kind', 'create'
    ))
  ) returning id into v_sale_id;

  -- Procesar partidas ordenadas por productId (evita deadlocks)
  for v_item in
    select elem from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as elem
    order by coalesce(elem->>'productId', '') asc
  loop
    v_deduct_qty := greatest(0, coalesce((v_item->>'quantity')::numeric, 0));
    v_first_lot_num := null;
    v_prod := null;

    if coalesce(v_item->>'productId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select * into v_prod
      from public.products
      where id = (v_item->>'productId')::uuid and organization_id = p_org_id;
    end if;

    if v_prod.id is not null and v_deduct_qty > 0 then
      if v_prod.type = 'kit' then
        for v_comp in
          select pr.component_product_id as pid, pr.quantity as comp_qty, cp.name as comp_name, cp.track_stock, cp.type
          from public.product_recipes pr
          join public.products cp on cp.id = pr.component_product_id
          where pr.product_id = v_prod.id and pr.kind = 'kit'
          order by pr.component_product_id asc
        loop
          if v_comp.track_stock and v_comp.type <> 'servicio' then
            insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
            values (p_org_id, v_comp.pid, p_branch_id, 0, 0)
            on conflict (product_id, branch_id) do nothing;

            select quantity, reserved into v_prev_qty, v_prev_res
            from public.branch_stock
            where product_id = v_comp.pid and branch_id = p_branch_id
            for update;

            v_avail_qty := v_prev_qty - coalesce(v_prev_res, 0);

            if not v_allow_oos and not v_allow_neg and v_avail_qty < (v_comp.comp_qty * v_deduct_qty) then
              if coalesce(p_allow_offline_oversell, false) then
                v_stock_warnings := v_stock_warnings || jsonb_build_object(
                  'product', v_comp.comp_name, 'available', v_avail_qty, 'requested', v_comp.comp_qty * v_deduct_qty
                );
              else
                raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_comp.comp_name, greatest(0, v_avail_qty);
              end if;
            end if;

            if coalesce(p_delivery_status, 'entregada') = 'entregada' then
              v_new_qty := v_prev_qty - (v_comp.comp_qty * v_deduct_qty);
              update public.branch_stock set quantity = v_new_qty, updated_at = now()
              where product_id = v_comp.pid and branch_id = p_branch_id;

              insert into public.stock_movements (
                organization_id, product_id, product_name, branch_id, reference, reference_type,
                previous_stock, type, quantity, new_stock, user_id, user_name
              ) values (
                p_org_id, v_comp.pid, v_comp.comp_name, p_branch_id,
                'Venta #' || v_next_num::text || ' (Kit: ' || v_prod.name || ')', 'venta',
                v_prev_qty, 'salida', v_comp.comp_qty * v_deduct_qty, v_new_qty,
                (select auth.uid()), coalesce(p_cashier_name, 'Cajero')
              );
            else
              update public.branch_stock set reserved = reserved + (v_comp.comp_qty * v_deduct_qty), updated_at = now()
              where product_id = v_comp.pid and branch_id = p_branch_id;
            end if;
          end if;
        end loop;
      elsif v_prod.track_stock and v_prod.type <> 'servicio' then
        insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
        values (p_org_id, v_prod.id, p_branch_id, 0, 0)
        on conflict (product_id, branch_id) do nothing;

        select quantity, reserved into v_prev_qty, v_prev_res
        from public.branch_stock
        where product_id = v_prod.id and branch_id = p_branch_id
        for update;

        v_avail_qty := v_prev_qty - coalesce(v_prev_res, 0);

        if not v_allow_oos and not v_allow_neg and v_avail_qty < v_deduct_qty then
          if coalesce(p_allow_offline_oversell, false) then
            v_stock_warnings := v_stock_warnings || jsonb_build_object(
              'product', v_prod.name, 'available', v_avail_qty, 'requested', v_deduct_qty
            );
          else
            raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_prod.name, greatest(0, v_avail_qty);
          end if;
        end if;

        if coalesce(p_delivery_status, 'entregada') = 'entregada' then
          v_new_qty := v_prev_qty - v_deduct_qty;
          update public.branch_stock set quantity = v_new_qty, updated_at = now()
          where product_id = v_prod.id and branch_id = p_branch_id;

          if v_prod.track_lots then
            v_rem_lot := v_deduct_qty;
            for v_lot in
              select id, lot_number, quantity
              from public.product_lots
              where organization_id = p_org_id and product_id = v_prod.id and branch_id = p_branch_id and quantity > 0
              order by
                case when v_lot_mode in ('fefo', 'auto') then expires_at end asc nulls last,
                created_at asc
              for update
            loop
              exit when v_rem_lot <= 0;
              if v_first_lot_num is null then
                v_first_lot_num := v_lot.lot_number;
              end if;
              v_take_lot := least(v_rem_lot, v_lot.quantity);
              update public.product_lots
              set quantity = greatest(0, quantity - v_take_lot), updated_at = now()
              where id = v_lot.id;
              v_rem_lot := v_rem_lot - v_take_lot;
            end loop;
          end if;

          insert into public.stock_movements (
            organization_id, product_id, product_name, branch_id, reference, reference_type,
            previous_stock, type, quantity, new_stock, user_id, user_name
          ) values (
            p_org_id, v_prod.id, v_prod.name, p_branch_id,
            'Venta #' || v_next_num::text || coalesce(' · Lote ' || v_first_lot_num, ''), 'venta',
            v_prev_qty, 'salida', v_deduct_qty, v_new_qty,
            (select auth.uid()), coalesce(p_cashier_name, 'Cajero')
          );
        else
          update public.branch_stock set reserved = reserved + v_deduct_qty, updated_at = now()
          where product_id = v_prod.id and branch_id = p_branch_id;
        end if;
      end if;
    end if;

    insert into public.sale_items (
      sale_id, product_id, product_name, variant_label, lot_number,
      quantity, unit_price, unit_cost, tax_amount, iva_rate, ieps_rate, sat_key
    ) values (
      v_sale_id,
      v_prod.id,
      coalesce(v_item->>'productName', v_prod.name, 'Producto'),
      nullif(trim(coalesce(v_item->>'variantLabel', '')), ''),
      coalesce(nullif(trim(coalesce(v_item->>'lotNumber', '')), ''), v_first_lot_num),
      v_deduct_qty,
      round(coalesce((v_item->>'unitPrice')::numeric, 0), 2),
      round(coalesce((v_item->>'unitCost')::numeric, 0), 2),
      round(coalesce((v_item->>'taxAmount')::numeric, 0), 2),
      coalesce((v_item->>'ivaRate')::numeric, 0),
      coalesce((v_item->>'iepsRate')::numeric, 0),
      coalesce(nullif(trim(coalesce(v_item->>'satKey', '')), ''), v_prod.sat_key)
    );
  end loop;

  -- Registrar pagos y movimientos de dinero (y detectar canje con Monedero)
  for v_pay in select elem from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) as elem
  loop
    if coalesce((v_pay->>'amount')::numeric, 0) > 0 then
      if lower(coalesce(v_pay->>'method', '')) like '%monedero%' then
        v_wallet_redeem := v_wallet_redeem + round((v_pay->>'amount')::numeric, 2);
      end if;

      insert into public.sale_payments (
        sale_id, amount, method, register_name
      ) values (
        v_sale_id,
        round((v_pay->>'amount')::numeric, 2),
        coalesce(nullif(v_pay->>'method', ''), p_payment_method, 'Efectivo'),
        coalesce(nullif(v_pay->>'registerName', ''), 'Caja Principal')
      );

      insert into public.money_movements (
        organization_id, branch_id, register_id, shift_id, register_name, sale_id,
        concept, method, type, category, amount, user_name
      ) values (
        p_org_id, p_branch_id, p_register_id, p_shift_id,
        coalesce(nullif(v_pay->>'registerName', ''), 'Caja Principal'),
        v_sale_id,
        'Venta #' || v_next_num::text || ' (' || coalesce(nullif(trim(p_customer_name), ''), 'Público en General') || ')',
        coalesce(nullif(v_pay->>'method', ''), p_payment_method, 'Efectivo'),
        'entrada', 'venta',
        round((v_pay->>'amount')::numeric, 2),
        coalesce(p_cashier_name, 'Cajero')
      );
    end if;
  end loop;

  -- FIX: Aplicar canje y cashback de Monedero Electrónico en servidor
  if p_customer_id is not null then
    select * into v_cust from public.customers where id = p_customer_id and organization_id = p_org_id for update;
    if v_cust.id is not null then
      if v_wallet_redeem > 0 then
        update public.customers
        set wallet_balance = greatest(0, round(coalesce(wallet_balance, 0) - v_wallet_redeem, 2))
        where id = v_cust.id;
      end if;

      if coalesce((v_wallet_cfg->>'enabled')::boolean, false) and coalesce(v_cust.wallet_enabled, true) and p_payment_status = 'pagada' then
        v_wallet_pct := coalesce((v_wallet_cfg->>'cashbackPercent')::numeric, 0);
        if v_wallet_pct > 0 and (
          not coalesce((v_wallet_cfg->>'minPurchaseEnabled')::boolean, false)
          or coalesce(p_total, 0) >= coalesce((v_wallet_cfg->>'minPurchaseAmount')::numeric, 0)
        ) then
          v_wallet_earned := round(greatest(0, coalesce(p_total, 0) - v_wallet_redeem) * (v_wallet_pct / 100.0), 2);
          if v_wallet_earned > 0 then
            update public.customers
            set wallet_balance = round(coalesce(wallet_balance, 0) + v_wallet_earned, 2)
            where id = v_cust.id;
          end if;
        end if;
      end if;
    end if;
  end if;

  -- Factura automática sandbox si p_wants_invoice
  if coalesce(p_wants_invoice, false) then
    select coalesce(count(*), 0) + 1 into v_inv_num from public.invoices where organization_id = p_org_id;
    v_invoice_folio := 'FAC-' || lpad(v_inv_num::text, 5, '0');
    v_invoice_uuid := upper(gen_random_uuid()::text);
    insert into public.invoices (
      organization_id, branch_id, folio, uuid_sat, type, status, customer_id, customer_name,
      customer_rfc, cfdi_use, payment_method, sale_ids, total
    ) values (
      p_org_id, p_branch_id, v_invoice_folio, v_invoice_uuid, 'Individual', 'Factura de Prueba',
      p_customer_id, coalesce(nullif(trim(p_customer_name), ''), 'Público en General'),
      coalesce((select billing->>'rfc' from public.customers where id = p_customer_id), 'XAXX010101000'),
      'G03', coalesce(p_payment_method, 'Efectivo'),
      array[v_sale_id], round(coalesce(p_total, 0), 2)
    ) returning id into v_invoice_id;

    update public.sales set invoice_id = v_invoice_id where id = v_sale_id;
  end if;

  v_result := jsonb_build_object(
    'saleId', v_sale_id,
    'number', v_next_num,
    'folio', v_folio,
    'invoiceId', v_invoice_id,
    'invoiceFolio', v_invoice_folio,
    'invoiceUuid', v_invoice_uuid,
    'walletEarned', v_wallet_earned,
    'walletRedeemed', v_wallet_redeem,
    'stockWarnings', v_stock_warnings
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'complete_pos_sale', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$function$;

grant execute on function public.rpc_complete_pos_sale_v2(
  uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text,
  numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb,
  text, uuid, boolean, jsonb, uuid
) to authenticated;

-- ============================================================================
-- 4. SOPORTE: RPC PARA RESPONDER TICKET ACTUALIZANDO last_message_at Y REABRIENDO
-- ============================================================================

create or replace function public.rpc_tenant_reply_ticket(
  p_ticket_id uuid,
  p_message text,
  p_sender_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket record;
  v_uid uuid := (select auth.uid());
  v_msg_id uuid;
begin
  select * into v_ticket from public.support_tickets where id = p_ticket_id;
  if v_ticket.id is null then
    raise exception 'Ticket no encontrado';
  end if;
  if not public.is_org_member(v_ticket.tenant_id) then
    raise exception 'No autorizado para responder este ticket';
  end if;

  insert into public.support_ticket_messages (
    ticket_id, tenant_id, author_user_id, author_name, author_role, body, visible_to_client
  ) values (
    p_ticket_id, v_ticket.tenant_id, v_uid, coalesce(nullif(trim(p_sender_name), ''), 'Cliente'), 'tenant_user', trim(p_message), true
  ) returning id into v_msg_id;

  update public.support_tickets
  set last_message_at = now(),
      updated_at = now(),
      status = case when status in ('esperando_cliente', 'resuelto') then 'en_progreso' else status end
  where id = p_ticket_id;

  return jsonb_build_object('ok', true, 'messageId', v_msg_id);
end;
$$;

grant execute on function public.rpc_tenant_reply_ticket(uuid, text, text) to authenticated;

-- ============================================================================
-- 5. TABLA DE LEADS PARA PROGRAMA DE SOCIOS (/socios)
-- ============================================================================

create table if not exists public.partner_leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  company_name text not null default '',
  email text not null,
  phone text not null default '',
  partner_type text not null default 'distribuidor',
  clients_estimate text not null default '',
  message text not null default '',
  status text not null default 'nuevo' check (status in ('nuevo', 'contactado', 'activo', 'descartado')),
  created_at timestamptz not null default now()
);

alter table public.partner_leads enable row level security;

drop policy if exists "partner_leads_public_insert" on public.partner_leads;
create policy "partner_leads_public_insert" on public.partner_leads
  for insert to anon, authenticated
  with check (char_length(trim(full_name)) > 0 and char_length(trim(email)) > 3);

drop policy if exists "partner_leads_super_admin_all" on public.partner_leads;
create policy "partner_leads_super_admin_all" on public.partner_leads
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ============================================================================
-- 6. SOPORTE DE ROL support_agent EN is_super_admin / rpc_verify_super_admin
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
      and sa.role in ('super_admin', 'support_agent')
  );
$$;
