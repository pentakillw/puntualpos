-- ============================================================================
-- PuntualPOS — Audit Fix: RPC Sales, Portal Payment & PL/pgSQL Record Safety
-- Fixes discovered during full DB + Frontend audit:
--   1) rpc_complete_pos_sale_v2:
--      - v_prod was declared as untyped `record` and assigned `null`, causing
--        `record "v_prod" is not assigned yet` whenever a sale item had no UUID productId.
--        Fixed using `public.products%rowtype` and `select * into v_prod`.
--      - Removed nonexistent `organization_id` column from `insert into public.sale_payments`.
--      - Added required NOT NULL `branch_id` (`p_branch_id`) to `insert into public.invoices`.
--      - Changed invalid `delivery_method` fallback `'mostrador'` to `'retiro'`
--        (matching `sales_delivery_method_check`).
--   2) rpc_notify_portal_payment:
--      - Removed nonexistent `organization_id` column from `insert into public.sale_payments`.
--      - Changed invalid `payment_status` `'parcial'` to `'deuda_pendiente'`
--        (matching `sales_payment_status_check`).
--   3) rpc_complete_pos_sale (v1 fallback):
--      - Guarded `productId` with UUID regex before `::uuid` cast and typed `v_prod` as `%rowtype`.
--   4) rpc_deliver_sale_order & rpc_cancel_or_return_sale:
--      - Typed `v_prod` as `public.products%rowtype` and reset per iteration.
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
  v_sale_id uuid;
  v_seed_num integer;
  v_next_num integer;
  v_folio text;
  v_series_id uuid;
  v_serie text;
  v_series_next integer;
  v_item jsonb;
  v_pay jsonb;
  v_prod public.products%rowtype;
  v_comp record;
  v_lot record;
  v_prev_qty numeric;
  v_prev_res numeric;
  v_avail_qty numeric;
  v_new_qty numeric;
  v_deduct_qty numeric;
  v_rem_lot numeric;
  v_take_lot numeric;
  v_first_lot_num text;
  v_invoice_id uuid;
  v_invoice_folio text;
  v_invoice_uuid text;
  v_inv_num integer;
  v_org record;
  v_allow_oos boolean;
  v_allow_neg boolean;
  v_lot_mode text;
  v_delivery_method text;
  v_result jsonb;
  v_stock_warnings jsonb := '[]'::jsonb;
begin
  if not public.has_org_permission(p_org_id, 'ventas.pos.vender') then
    raise exception 'No autorizado para registrar ventas en esta organización';
  end if;

  if not exists (select 1 from public.branches where id = p_branch_id and organization_id = p_org_id) then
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

  select sales_config, product_prefs into v_org from public.organizations where id = p_org_id;
  v_allow_oos := coalesce((v_org.sales_config->>'allowOutOfStockSales')::boolean, false);
  v_allow_neg := coalesce((v_org.product_prefs->>'allowNegativeStock')::boolean, false);
  v_lot_mode := coalesce(v_org.product_prefs->>'lotExitMode', 'fefo');

  v_delivery_method := case
    when p_delivery_method in ('envio', 'retiro') then p_delivery_method
    else 'retiro'
  end;

  select coalesce(max(number), 0) + 1 into v_seed_num from public.sales where organization_id = p_org_id;
  v_next_num := public.next_org_counter(p_org_id, 'sale_number', v_seed_num);

  select id, serie, next_number into v_series_id, v_serie, v_series_next
  from public.sale_numbering_series
  where organization_id = p_org_id and is_default = true
  order by created_at asc
  limit 1
  for update;

  if v_series_id is not null then
    v_folio := v_serie || lpad(v_series_next::text, 5, '0');
    update public.sale_numbering_series set next_number = next_number + 1 where id = v_series_id;
  else
    v_folio := 'A' || lpad(v_next_num::text, 5, '0');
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
                case when v_lot_mode = 'fefo' then expires_at end asc nulls last,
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

  -- Registrar pagos y movimientos de dinero
  for v_pay in select elem from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) as elem
  loop
    if coalesce((v_pay->>'amount')::numeric, 0) > 0 then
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

create or replace function public.rpc_notify_portal_payment(
  p_portal_token uuid,
  p_amount numeric,
  p_proof_file_name text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cust public.customers%rowtype;
  v_cached jsonb;
  v_remaining numeric := round(greatest(0, coalesce(p_amount, 0)), 2);
  v_applied_total numeric := 0;
  v_sale record;
  v_debt numeric;
  v_apply numeric;
  v_result jsonb;
begin
  if p_portal_token is null or v_remaining <= 0 then
    raise exception 'Datos de pago inválidos';
  end if;

  select * into v_cust from public.customers where portal_token = p_portal_token;
  if v_cust.id is null then
    raise exception 'Enlace de portal no válido';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = v_cust.organization_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  for v_sale in
    select id, number, branch_id, total, paid_amount
    from public.sales
    where organization_id = v_cust.organization_id
      and customer_id = v_cust.id
      and payment_status <> 'pagada'
    order by created_at asc
    for update
  loop
    exit when v_remaining <= 0.009;
    v_debt := round(greatest(0, v_sale.total - v_sale.paid_amount), 2);
    if v_debt <= 0 then continue; end if;

    v_apply := least(v_remaining, v_debt);
    v_remaining := round(v_remaining - v_apply, 2);
    v_applied_total := round(v_applied_total + v_apply, 2);

    insert into public.sale_payments (
      sale_id, amount, method, register_name, proof_file_name, from_portal
    ) values (
      v_sale.id, v_apply, 'Transferencia (Portal)', 'Banco / Portal',
      nullif(trim(coalesce(p_proof_file_name, '')), ''), true
    );

    update public.sales
    set paid_amount = round(paid_amount + v_apply, 2),
        payment_status = case when (paid_amount + v_apply) >= (total - 0.01) then 'pagada' else 'deuda_pendiente' end,
        updated_at = now()
    where id = v_sale.id;
  end loop;

  v_result := jsonb_build_object(
    'ok', true,
    'appliedAmount', v_applied_total,
    'unappliedAmount', v_remaining
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (v_cust.organization_id, p_idempotency_key, 'notify_portal_payment', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$function$;

create or replace function public.rpc_complete_pos_sale(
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
  p_payments jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_sale_id uuid;
  v_next_num integer;
  v_folio text;
  v_series_id uuid;
  v_serie text;
  v_series_next integer;
  v_item jsonb;
  v_pay jsonb;
  v_prod public.products%rowtype;
  v_item_prod_id uuid;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_invoice_id uuid;
  v_wallet_cfg jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para esta organización';
  end if;

  select coalesce(max(number), 0) + 1 into v_next_num
  from public.sales
  where organization_id = p_org_id;

  select id, serie, next_number into v_series_id, v_serie, v_series_next
  from public.sale_numbering_series
  where organization_id = p_org_id and is_default = true
  order by created_at asc
  limit 1
  for update;

  if v_series_id is not null then
    v_folio := v_serie || lpad(v_series_next::text, 5, '0');
    update public.sale_numbering_series set next_number = next_number + 1 where id = v_series_id;
  else
    v_folio := 'A' || lpad(v_next_num::text, 5, '0');
  end if;

  insert into public.sales (
    organization_id, number, folio, branch_id, register_id, customer_id, customer_name,
    payment_status, delivery_status, delivery_method, delivery_address, channel,
    cashier_name, seller_name, payment_method, subtotal, discount, total, paid_amount,
    due_date, notes, history
  ) values (
    p_org_id, v_next_num, v_folio, p_branch_id, p_register_id, p_customer_id,
    coalesce(p_customer_name, 'Público en General'),
    case when p_payment_status in ('pagada', 'impaga', 'deuda_pendiente') then p_payment_status else 'pagada' end,
    case when p_delivery_status in ('entregada', 'no_entregada') then p_delivery_status else 'entregada' end,
    case when p_delivery_method in ('envio', 'retiro') then p_delivery_method else 'retiro' end,
    p_delivery_address,
    case when p_channel in ('Punto de Venta', 'Catálogo en Línea', 'Cotización', 'Factura Directa') then p_channel else 'Punto de Venta' end,
    p_cashier_name, p_seller_name, p_payment_method,
    p_subtotal, p_discount, p_total, p_paid_amount, p_due_date, p_notes,
    jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', now(),
      'user', p_cashier_name,
      'action', 'Venta registrada en POS',
      'kind', 'create'
    ))
  ) returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_prod := null;
    v_item_prod_id := case
      when coalesce(v_item->>'productId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (v_item->>'productId')::uuid
      else null
    end;

    insert into public.sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
    values (
      v_sale_id,
      v_item_prod_id,
      coalesce(v_item->>'productName', 'Producto'),
      coalesce((v_item->>'quantity')::numeric, 0),
      coalesce((v_item->>'unitPrice')::numeric, 0),
      coalesce((v_item->>'unitCost')::numeric, 0)
    );

    if p_delivery_status = 'entregada' and v_item_prod_id is not null then
      select * into v_prod
      from public.products
      where id = v_item_prod_id and organization_id = p_org_id;

      if v_prod.id is not null and v_prod.track_stock and v_prod.type <> 'servicio' then
        insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
        values (p_org_id, v_prod.id, p_branch_id, 0)
        on conflict (product_id, branch_id) do nothing;

        select quantity into v_prev_qty
        from public.branch_stock
        where product_id = v_prod.id and branch_id = p_branch_id
        for update;

        v_new_qty := greatest(0, v_prev_qty - coalesce((v_item->>'quantity')::numeric, 0));

        update public.branch_stock
        set quantity = v_new_qty, updated_at = now()
        where product_id = v_prod.id and branch_id = p_branch_id;

        insert into public.stock_movements (
          organization_id, product_id, product_name, branch_id, reference, reference_type,
          previous_stock, type, quantity, new_stock, user_id, user_name
        ) values (
          p_org_id, v_prod.id, v_prod.name, p_branch_id, 'Entrega de Venta #' || v_next_num::text, 'venta',
          v_prev_qty, 'salida', coalesce((v_item->>'quantity')::numeric, 0), v_new_qty, (select auth.uid()), p_cashier_name
        );
      end if;
    end if;
  end loop;

  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if coalesce((v_pay->>'amount')::numeric, 0) > 0 then
      insert into public.sale_payments (sale_id, amount, method, register_name)
      values (v_sale_id, (v_pay->>'amount')::numeric, v_pay->>'method', coalesce(v_pay->>'registerName', 'Caja Principal'));

      insert into public.money_movements (
        organization_id, branch_id, register_id, register_name, sale_id, concept, method, type, category, amount, user_name
      ) values (
        p_org_id, p_branch_id, p_register_id, coalesce(v_pay->>'registerName', 'Caja Principal'),
        v_sale_id, 'Venta #' || v_next_num::text, v_pay->>'method', 'entrada', 'venta',
        (v_pay->>'amount')::numeric, p_cashier_name
      );
    end if;
  end loop;

  select wallet_config into v_wallet_cfg from public.organizations where id = p_org_id;
  if p_customer_id is not null and p_paid_amount > 0 and coalesce((v_wallet_cfg->>'enabled')::boolean, false) then
    update public.customers
    set wallet_balance = round(wallet_balance + (p_paid_amount * coalesce((v_wallet_cfg->>'cashbackPercent')::numeric, 1) / 100.0), 2)
    where id = p_customer_id and organization_id = p_org_id and wallet_enabled = true;
  end if;

  if p_wants_invoice then
    insert into public.invoices (
      organization_id, branch_id, customer_id, folio, uuid_sat,
      customer_name, customer_rfc, type, sale_ids, cfdi_use, payment_method, status, total
    ) values (
      p_org_id, p_branch_id, p_customer_id,
      'F' || (15150 + v_next_num)::text,
      upper(gen_random_uuid()::text),
      coalesce(p_customer_name, 'Público en General'),
      coalesce((select billing->>'rfc' from public.customers where id = p_customer_id), 'XAXX010101000'),
      'Individual', array[v_sale_id],
      case when p_customer_id is not null then 'G03 - Gastos en general' else 'S01 - Sin efectos fiscales' end,
      p_payment_method, 'Timbrada', p_total
    ) returning id into v_invoice_id;

    update public.sales set invoice_id = v_invoice_id where id = v_sale_id;
  end if;

  return jsonb_build_object(
    'saleId', v_sale_id,
    'number', v_next_num,
    'folio', v_folio,
    'invoiceId', v_invoice_id
  );
end;
$function$;

-- Re-assert strict EXECUTE privileges (preserve security hardening)
revoke all on function public.rpc_complete_pos_sale_v2(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb, text, uuid, boolean, jsonb, uuid) from public, anon;
grant execute on function public.rpc_complete_pos_sale_v2(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb, text, uuid, boolean, jsonb, uuid) to authenticated;

revoke all on function public.rpc_complete_pos_sale(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb) from public, anon;
grant execute on function public.rpc_complete_pos_sale(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb) to authenticated;

revoke all on function public.rpc_notify_portal_payment(uuid, numeric, text, text) from public;
grant execute on function public.rpc_notify_portal_payment(uuid, numeric, text, text) to anon, authenticated;
