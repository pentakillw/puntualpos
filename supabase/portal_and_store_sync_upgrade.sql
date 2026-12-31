-- ============================================================================
-- PuntualPOS — Upgrade: Sincronización 3 Portales (Tenant ↔ Tienda ↔ Portal Cliente)
-- ============================================================================

-- 1. Enriquecer rpc_get_client_portal: items, pagos, facturas, datos fiscales e historial en tiempo real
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
    'deliveryMethod', s.delivery_method,
    'deliveryAddress', s.delivery_address,
    'channel', s.channel,
    'subtotal', s.subtotal,
    'discount', s.discount,
    'total', s.total,
    'paidAmount', s.paid_amount,
    'paymentMethod', s.payment_method,
    'invoiceId', s.invoice_id,
    'notes', s.notes,
    'history', coalesce(s.history, '[]'::jsonb),
    'invoice', (
      select jsonb_build_object(
        'id', inv.id,
        'folio', inv.folio,
        'uuid', inv.uuid,
        'status', inv.status,
        'cfdiUse', inv.cfdi_use,
        'total', inv.total,
        'date', inv.created_at
      )
      from public.invoices inv
      where inv.id = s.invoice_id
      limit 1
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'productId', coalesce(si.product_id::text, si.id::text),
        'productName', si.product_name,
        'quantity', si.quantity,
        'unitPrice', si.unit_price,
        'unitCost', si.unit_cost
      ))
      from public.sale_items si
      where si.sale_id = s.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sp.id,
        'date', sp.paid_at,
        'amount', sp.amount,
        'method', sp.method,
        'register', sp.register_name,
        'proofFileName', sp.proof_file_name,
        'fromPortal', sp.from_portal
      ) order by sp.paid_at desc)
      from public.sale_payments sp
      where sp.sale_id = s.id
    ), '[]'::jsonb)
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
    'subtotal', q.subtotal,
    'discount', q.discount,
    'total', q.total,
    'history', coalesce(q.history, '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'productId', coalesce(qi.product_id::text, qi.id::text),
        'productName', qi.product_name,
        'quantity', qi.quantity,
        'unitPrice', qi.unit_price,
        'unitCost', qi.unit_cost
      ))
      from public.quote_items qi
      where qi.quote_id = q.id
    ), '[]'::jsonb)
  ) order by q.created_at desc), '[]'::jsonb)
  into v_quotes
  from public.quotes q
  where q.organization_id = v_cust.organization_id and q.customer_id = v_cust.id;

  return jsonb_build_object(
    'found', true,
    'organization', jsonb_build_object(
      'id', v_org.id,
      'name', v_org.name,
      'slug', v_org.slug,
      'phone', v_org.phone,
      'email', v_org.email,
      'logoUrl', v_org.logo_url,
      'showPuntualBrand', v_org.show_puntual_brand,
      'bankTransferInfo', v_org.bank_transfer_info,
      'catalogConfig', v_org.catalog_config,
      'ticketConfig', v_org.ticket_config,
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
      'creditLimit', v_cust.credit_limit,
      'billing', v_cust.billing
    ),
    'sales', v_sales,
    'quotes', v_quotes
  );
end;
$$;

grant execute on function public.rpc_get_client_portal to anon, authenticated;

-- 2. Buscar cliente por correo desde la Tienda en Línea (/tienda/:slug) para login y asociación automática
create or replace function public.rpc_public_store_lookup_customer(p_org_slug text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_cust public.customers%rowtype;
begin
  select id into v_org_id from public.organizations where slug = p_org_slug limit 1;
  if v_org_id is null then
    return jsonb_build_object('found', false);
  end if;

  select * into v_cust
  from public.customers
  where organization_id = v_org_id
    and lower(trim(coalesce(email, ''))) = lower(trim(coalesce(p_email, '')))
  order by created_at asc
  limit 1;

  if v_cust.id is null then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'customer', jsonb_build_object(
      'id', v_cust.id,
      'firstName', v_cust.first_name,
      'lastName', v_cust.last_name,
      'phone', v_cust.phone,
      'email', v_cust.email,
      'address', v_cust.address,
      'priceList', v_cust.price_list,
      'billing', v_cust.billing
    )
  );
end;
$$;

grant execute on function public.rpc_public_store_lookup_customer to anon, authenticated;

-- 3. Actualizar rpc_create_public_order_v2 para vincular automáticamente al cliente por correo (o crearlo) y registrar historial
create or replace function public.rpc_create_public_order_v2(
  p_org_slug text,
  p_buyer_name text,
  p_buyer_phone text,
  p_buyer_email text,
  p_delivery_method text,
  p_payment_method text,
  p_items jsonb,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org public.organizations%rowtype;
  v_branch_id uuid;
  v_sale_id uuid;
  v_customer_id uuid;
  v_next_num int;
  v_seed_num int;
  v_item jsonb;
  v_prod record;
  v_price numeric;
  v_total numeric := 0;
  v_avail numeric;
  v_allow_oos boolean := false;
  v_cached jsonb;
  v_result jsonb;
  v_clean_email text;
  v_first_name text;
  v_last_name text;
begin
  select * into v_org from public.organizations where slug = p_org_slug limit 1;
  if v_org.id is null then
    raise exception 'Tienda no encontrada';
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

  -- Vincular cliente existente por correo o crear cliente nuevo para sincronizar los 3 portales
  v_clean_email := lower(trim(coalesce(p_buyer_email, '')));
  if v_clean_email <> '' then
    select id into v_customer_id
    from public.customers
    where organization_id = v_org.id and lower(trim(coalesce(email, ''))) = v_clean_email
    order by created_at asc
    limit 1;

    if v_customer_id is null then
      v_first_name := split_part(trim(coalesce(p_buyer_name, 'Cliente')), ' ', 1);
      v_last_name := trim(substring(trim(coalesce(p_buyer_name, '')) from length(v_first_name) + 2));
      insert into public.customers (organization_id, first_name, last_name, phone, email)
      values (v_org.id, coalesce(nullif(v_first_name, ''), 'Cliente'), coalesce(v_last_name, ''), coalesce(p_buyer_phone, ''), v_clean_email)
      returning id into v_customer_id;
    end if;
  end if;

  select coalesce(max(number), 0) + 1 into v_seed_num from public.sales where organization_id = v_org.id;
  v_next_num := public.next_org_counter(v_org.id, 'sale_number', v_seed_num);

  insert into public.sales (
    organization_id, number, branch_id, customer_id, customer_name, payment_status, delivery_status,
    delivery_method, channel, cashier_name, payment_method, subtotal, discount, total, paid_amount, notes, history
  ) values (
    v_org.id, v_next_num, v_branch_id, v_customer_id, trim(p_buyer_name), 'impaga', 'no_entregada',
    case when p_delivery_method ilike '%retiro%' then 'retiro' else 'envio' end,
    'Catálogo en Línea', 'Catálogo en Línea', coalesce(p_payment_method, 'Contra Entrega'), 0, 0, 0, 0,
    'Entrega: ' || coalesce(p_delivery_method, '') || ' · Tel: +52 ' || coalesce(p_buyer_phone, '') || coalesce(' · ' || nullif(p_buyer_email, ''), ''),
    jsonb_build_array(jsonb_build_object(
      'id', 'sh-online-' || extract(epoch from now())::bigint::text,
      'date', now(),
      'user', trim(p_buyer_name),
      'branch', 'Catálogo en Línea',
      'action', 'Pedido registrado desde Catálogo en Línea',
      'kind', 'create'
    ))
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

  v_result := jsonb_build_object(
    'saleId', v_sale_id,
    'customerId', v_customer_id,
    'orderNumber', v_next_num,
    'total', v_total
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (v_org.id, p_idempotency_key, 'create_public_order', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_create_public_order_v2 to anon, authenticated;

-- 4. Asegurar que tablas clave estén en la publicación supabase_realtime
do $$
begin
  alter publication supabase_realtime add table public.categories;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.brands;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.product_prices;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.product_recipes;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.units;
exception when duplicate_object then null;
end $$;
