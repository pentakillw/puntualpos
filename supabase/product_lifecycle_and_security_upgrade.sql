-- ============================================================================
-- PuntualPOS — Upgrade Integral (Fases 1, 2, 3 y 4)
-- Seguridad Multi-Tenant + Ciclo Completo de Stock/Reservas + RPC Atómico
-- de Producto + Lotes/Caducidades + Variantes + Receta Médica + Impuestos
--
-- Ejecutar en Supabase -> SQL Editor (100% idempotente, no borra datos).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. SEGURIDAD MULTI-TENANT (RLS, STORAGE, PERMISOS Y RPCs)
-- ============================================================================

-- 1.1 Eliminar policies públicas abiertas a `anon` que exponían columnas sensibles
-- (CLABE, configuraciones, costos de compra y listas de mayoreo).
-- La tienda pública consume exclusivamente `rpc_get_public_catalog`.
drop policy if exists "org_public_catalog_read" on public.organizations;
drop policy if exists "products_public_catalog_read" on public.products;
drop policy if exists "product_prices_public_read" on public.product_prices;

-- 1.2 Bloquear auto-escalación de privilegios en `organization_members`
-- Solo propietario/administrador puede crear/editar/borrar miembros;
-- cualquier miembro activo puede leer su organización pero no escalar su propio rol.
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
      and lower(coalesce(m.role, '')) in ('propietario', 'administrador')
  );
$$;

drop policy if exists "organization_members_org_member_all" on public.organization_members;
drop policy if exists "organization_members_select" on public.organization_members;
drop policy if exists "organization_members_admin_write" on public.organization_members;

create policy "organization_members_select" on public.organization_members
  for select to authenticated
  using (public.is_org_member(organization_id));

create policy "organization_members_admin_write" on public.organization_members
  for all to authenticated
  using (public.is_org_admin(organization_id))
  with check (public.is_org_admin(organization_id));

-- 1.3 Revocar ejecución pública de helpers internos SECURITY DEFINER
revoke execute on function public.next_org_counter(uuid, text, integer) from public, anon;
grant execute on function public.next_org_counter(uuid, text, integer) to authenticated;

do $$
begin
  if exists (
    select 1 from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname = 'rpc_cleanup_old_idempotency_keys'
  ) then
    revoke execute on function public.rpc_cleanup_old_idempotency_keys() from public, anon, authenticated;
  end if;
exception when others then
  null;
end $$;

-- 1.4 Hardening de Storage: quitar image/svg+xml (XSS) y añadir WITH CHECK en UPDATE
update storage.buckets
set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
where id = 'public-assets';

drop policy if exists "public_assets_update_org" on storage.objects;
create policy "public_assets_update_org"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'public-assets'
    and public.storage_folder_org_id(name) is not null
    and public.is_org_member(public.storage_folder_org_id(name))
  )
  with check (
    bucket_id = 'public-assets'
    and public.storage_folder_org_id(name) is not null
    and public.is_org_member(public.storage_folder_org_id(name))
  );

drop policy if exists "private_docs_update_org" on storage.objects;
create policy "private_docs_update_org"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'private-documents'
    and public.storage_folder_org_id(name) is not null
    and public.is_org_member(public.storage_folder_org_id(name))
  )
  with check (
    bucket_id = 'private-documents'
    and public.storage_folder_org_id(name) is not null
    and public.is_org_member(public.storage_folder_org_id(name))
  );

-- 1.5 Permitir `email_notifications` en `rpc_patch_organization_config`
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
    'catalog_config', 'whatsapp_config', 'sales_config', 'quotes_config',
    'product_prefs', 'tickets_config', 'invoice_config', 'devices_config',
    'clip_config', 'recharges_config', 'bank_transfer_info', 'wallet_config',
    'cash_security_config', 'email_notifications'
  ];
  v_updated jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para actualizar configuración de esta organización';
  end if;

  if not (p_column = any(v_allowed)) then
    raise exception 'Columna de configuración no permitida: %', p_column;
  end if;

  execute format(
    'update public.organizations set %I = coalesce(%I, ''{}''::jsonb) || $1, updated_at = now() where id = $2 returning %I',
    p_column, p_column, p_column
  )
  into v_updated
  using coalesce(p_patch, '{}'::jsonb), p_org_id;

  return v_updated;
end;
$$;

grant execute on function public.rpc_patch_organization_config(uuid, text, jsonb) to authenticated;

-- ============================================================================
-- 2. NUEVAS COLUMNAS Y TABLA DE LOTES Y CADUCIDADES (FASE 4)
-- ============================================================================

-- 2.1 Columnas fiscales, receta, variante y lote en ventas y partidas
alter table public.sales
  add column if not exists prescription_data jsonb,
  add column if not exists returned_at timestamptz;

alter table public.sale_items
  add column if not exists variant_label text,
  add column if not exists lot_number text,
  add column if not exists tax_amount numeric(12,2) not null default 0,
  add column if not exists iva_rate numeric(6,4) not null default 0,
  add column if not exists ieps_rate numeric(6,4) not null default 0,
  add column if not exists sat_key text;

alter table public.products
  add column if not exists unit_sat_key text;

-- 2.2 Tabla de Lotes y Caducidades (`public.product_lots`)
create table if not exists public.product_lots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  lot_number text not null,
  expires_at date,
  quantity numeric(12,3) not null default 0,
  cost numeric(12,2) not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, branch_id, lot_number)
);

create index if not exists idx_product_lots_org_prod_branch
  on public.product_lots(organization_id, product_id, branch_id, expires_at asc nulls last);

alter table public.product_lots enable row level security;

drop policy if exists "product_lots_org_member_all" on public.product_lots;
create policy "product_lots_org_member_all" on public.product_lots
  for all to authenticated
  using (public.is_org_member(organization_id))
  with check (public.is_org_member(organization_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.product_lots;
  end if;
exception when duplicate_object then
  null;
end $$;

-- ============================================================================
-- 3. RPC ATÓMICO DE PRODUCTO COMPLETO (FASE 3 — 1 SOLO VIAJE HTTP)
-- ============================================================================

create or replace function public.rpc_upsert_product_full(
  p_org_id uuid,
  p_product jsonb,
  p_price_lists jsonb default '[]'::jsonb,
  p_stock_by_branch jsonb default '[]'::jsonb,
  p_recipes jsonb default '[]'::jsonb,
  p_lots jsonb default null,
  p_include_initial_stock boolean default false,
  p_sync_stock_quantities boolean default false,
  p_user_name text default 'Sistema',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cached jsonb;
  v_prod_id uuid;
  v_pl jsonb;
  v_pl_id uuid;
  v_pl_name text;
  v_st jsonb;
  v_branch_id uuid;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_min_stock numeric;
  v_delta numeric;
  v_rec jsonb;
  v_lot jsonb;
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para guardar productos en esta organización';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  v_prod_id := coalesce((p_product->>'id')::uuid, gen_random_uuid());

  -- 1. Asegurar categoría y marca si vienen informadas
  if nullif(trim(coalesce(p_product->>'category', '')), '') is not null then
    insert into public.categories (organization_id, name)
    values (p_org_id, trim(p_product->>'category'))
    on conflict (organization_id, name) do nothing;
  end if;

  if nullif(trim(coalesce(p_product->>'brand', '')), '') is not null then
    insert into public.brands (organization_id, name)
    values (p_org_id, trim(p_product->>'brand'))
    on conflict (organization_id, name) do nothing;
  end if;

  -- 2. Upsert del producto principal
  insert into public.products (
    id, organization_id, type, name, sku, barcode, category, brand, unit, unit_sat_key,
    location, description, accent, image_url, sell_in_pos, show_in_catalog,
    requires_prescription, track_stock, track_lots, allow_manufacturing,
    charge_taxes, iva, ieps, cost, cost_includes_tax, sat_key, variants, kit_billing_mode, updated_at
  ) values (
    v_prod_id,
    p_org_id,
    coalesce(nullif(p_product->>'type', ''), 'producto'),
    trim(coalesce(p_product->>'name', 'Producto')),
    coalesce(nullif(trim(p_product->>'sku'), ''), 'PRD-' || right(extract(epoch from now())::bigint::text, 6)),
    nullif(trim(coalesce(p_product->>'barcode', '')), ''),
    coalesce(nullif(trim(p_product->>'category'), ''), 'General'),
    coalesce(nullif(trim(p_product->>'brand'), ''), 'Sin marca'),
    coalesce(nullif(trim(p_product->>'unit'), ''), 'Unidad'),
    nullif(trim(coalesce(p_product->>'unitSatKey', '')), ''),
    nullif(trim(coalesce(p_product->>'location', '')), ''),
    nullif(trim(coalesce(p_product->>'description', '')), ''),
    coalesce(nullif(p_product->>'accent', ''), 'bg-slate-900'),
    nullif(p_product->>'imageUrl', ''),
    coalesce((p_product->>'sellInPos')::boolean, true),
    coalesce((p_product->>'showInCatalog')::boolean, true),
    coalesce((p_product->>'requiresPrescription')::boolean, false),
    coalesce((p_product->>'trackStock')::boolean, true),
    coalesce((p_product->>'trackLots')::boolean, false),
    coalesce((p_product->>'allowManufacturing')::boolean, false),
    coalesce((p_product->>'chargeTaxes')::boolean, true),
    coalesce(nullif(p_product->>'iva', ''), '16'),
    coalesce(nullif(p_product->>'ieps', ''), 'none'),
    greatest(0, coalesce((p_product->>'cost')::numeric, 0)),
    coalesce((p_product->>'costIncludesTax')::boolean, true),
    nullif(trim(coalesce(p_product->>'satKey', '')), ''),
    coalesce(p_product->'variants', '[]'::jsonb),
    p_product->>'kitBillingMode',
    now()
  )
  on conflict (id) do update set
    type = excluded.type,
    name = excluded.name,
    sku = excluded.sku,
    barcode = excluded.barcode,
    category = excluded.category,
    brand = excluded.brand,
    unit = excluded.unit,
    unit_sat_key = excluded.unit_sat_key,
    location = excluded.location,
    description = excluded.description,
    accent = excluded.accent,
    image_url = excluded.image_url,
    sell_in_pos = excluded.sell_in_pos,
    show_in_catalog = excluded.show_in_catalog,
    requires_prescription = excluded.requires_prescription,
    track_stock = excluded.track_stock,
    track_lots = excluded.track_lots,
    allow_manufacturing = excluded.allow_manufacturing,
    charge_taxes = excluded.charge_taxes,
    iva = excluded.iva,
    ieps = excluded.ieps,
    cost = excluded.cost,
    cost_includes_tax = excluded.cost_includes_tax,
    sat_key = excluded.sat_key,
    variants = excluded.variants,
    kit_billing_mode = excluded.kit_billing_mode,
    updated_at = now();

  -- 3. Listas de precios: auto-crea cualquier lista ad-hoc o renombrada para evitar pérdida silenciosa
  for v_pl in select elem from jsonb_array_elements(coalesce(p_price_lists, '[]'::jsonb)) as elem
  loop
    v_pl_name := trim(coalesce(v_pl->>'name', ''));
    if v_pl_name = '' then continue; end if;

    select id into v_pl_id
    from public.price_lists
    where organization_id = p_org_id and lower(trim(name)) = lower(v_pl_name)
    limit 1;

    if v_pl_id is null then
      insert into public.price_lists (organization_id, name, is_default)
      values (p_org_id, v_pl_name, lower(v_pl_name) = 'público')
      returning id into v_pl_id;
    end if;

    insert into public.product_prices (organization_id, product_id, price_list_id, price)
    values (p_org_id, v_prod_id, v_pl_id, greatest(0, coalesce((v_pl->>'price')::numeric, 0)))
    on conflict (product_id, price_list_id) do update
      set price = excluded.price, updated_at = now();
  end loop;

  -- 4. Existencias por sucursal + Kardex atómico en Supabase
  for v_st in select elem from jsonb_array_elements(coalesce(p_stock_by_branch, '[]'::jsonb)) as elem
  loop
    v_branch_id := null;
    if coalesce(v_st->>'branchId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into v_branch_id from public.branches
      where id = (v_st->>'branchId')::uuid and organization_id = p_org_id;
    end if;

    if v_branch_id is null and coalesce(v_st->>'branch', '') <> '' then
      select id into v_branch_id from public.branches
      where organization_id = p_org_id and lower(trim(name)) = lower(trim(v_st->>'branch'))
      limit 1;
    end if;

    if v_branch_id is null then continue; end if;

    v_new_qty := coalesce((v_st->>'quantity')::numeric, 0);
    v_min_stock := greatest(0, coalesce((v_st->>'minStock')::numeric, 0));

    select quantity into v_prev_qty
    from public.branch_stock
    where product_id = v_prod_id and branch_id = v_branch_id
    for update;

    if not found then
      insert into public.branch_stock (organization_id, product_id, branch_id, quantity, min_stock, updated_at)
      values (
        p_org_id, v_prod_id, v_branch_id,
        case when p_include_initial_stock or p_sync_stock_quantities then v_new_qty else 0 end,
        v_min_stock, now()
      );

      if (p_include_initial_stock or p_sync_stock_quantities) and v_new_qty <> 0 then
        insert into public.stock_movements (
          organization_id, product_id, product_name, branch_id, reference, reference_type,
          previous_stock, type, quantity, new_stock, user_id, user_name
        ) values (
          p_org_id, v_prod_id, trim(coalesce(p_product->>'name', 'Producto')), v_branch_id,
          case when p_include_initial_stock then 'Inventario Inicial' else 'Edición de producto' end,
          'ajuste', 0, case when v_new_qty >= 0 then 'entrada' else 'salida' end,
          abs(v_new_qty), v_new_qty, (select auth.uid()), coalesce(nullif(p_user_name, ''), 'Sistema')
        );
      end if;
    else
      if p_include_initial_stock or p_sync_stock_quantities then
        v_delta := v_new_qty - coalesce(v_prev_qty, 0);
        update public.branch_stock
        set quantity = v_new_qty, min_stock = v_min_stock, updated_at = now()
        where product_id = v_prod_id and branch_id = v_branch_id;

        if v_delta <> 0 then
          insert into public.stock_movements (
            organization_id, product_id, product_name, branch_id, reference, reference_type,
            previous_stock, type, quantity, new_stock, user_id, user_name
          ) values (
            p_org_id, v_prod_id, trim(coalesce(p_product->>'name', 'Producto')), v_branch_id,
            'Edición de producto', 'ajuste',
            coalesce(v_prev_qty, 0), case when v_delta > 0 then 'entrada' else 'salida' end,
            abs(v_delta), v_new_qty, (select auth.uid()), coalesce(nullif(p_user_name, ''), 'Sistema')
          );
        end if;
      else
        update public.branch_stock
        set min_stock = v_min_stock, updated_at = now()
        where product_id = v_prod_id and branch_id = v_branch_id;
      end if;
    end if;
  end loop;

  -- 5. Recetas (Kits / Fabricación) si se envían explícitamente
  if p_recipes is not null and jsonb_typeof(p_recipes) = 'array' then
    delete from public.product_recipes where product_id = v_prod_id;
    for v_rec in select elem from jsonb_array_elements(p_recipes) as elem
    loop
      if coalesce(v_rec->>'componentProductId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        insert into public.product_recipes (organization_id, product_id, kind, component_product_id, quantity)
        values (
          p_org_id, v_prod_id,
          coalesce(nullif(v_rec->>'kind', ''), 'manufacturing'),
          (v_rec->>'componentProductId')::uuid,
          greatest(0.001, coalesce((v_rec->>'quantity')::numeric, 1))
        )
        on conflict (product_id, kind, component_product_id) do update
          set quantity = excluded.quantity;
      end if;
    end loop;
  end if;

  -- 6. Lotes y Caducidades si se envían
  if p_lots is not null and jsonb_typeof(p_lots) = 'array' then
    delete from public.product_lots where product_id = v_prod_id and organization_id = p_org_id;
    for v_lot in select elem from jsonb_array_elements(p_lots) as elem
    loop
      v_branch_id := null;
      if coalesce(v_lot->>'branchId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        select id into v_branch_id from public.branches
        where id = (v_lot->>'branchId')::uuid and organization_id = p_org_id;
      elsif coalesce(v_lot->>'branch', '') <> '' then
        select id into v_branch_id from public.branches
        where organization_id = p_org_id and lower(trim(name)) = lower(trim(v_lot->>'branch'))
        limit 1;
      end if;

      if v_branch_id is not null and nullif(trim(coalesce(v_lot->>'lotNumber', '')), '') is not null then
        insert into public.product_lots (
          organization_id, product_id, branch_id, lot_number, expires_at, quantity, cost, notes, updated_at
        ) values (
          p_org_id, v_prod_id, v_branch_id,
          trim(v_lot->>'lotNumber'),
          nullif(v_lot->>'expiresAt', '')::date,
          greatest(0, coalesce((v_lot->>'quantity')::numeric, 0)),
          greatest(0, coalesce((v_lot->>'cost')::numeric, 0)),
          nullif(v_lot->>'notes', ''),
          now()
        )
        on conflict (product_id, branch_id, lot_number) do update set
          expires_at = excluded.expires_at,
          quantity = excluded.quantity,
          cost = excluded.cost,
          notes = excluded.notes,
          updated_at = now();
      end if;
    end loop;
  end if;

  v_result := jsonb_build_object('ok', true, 'productId', v_prod_id);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'upsert_product_full', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_upsert_product_full(
  uuid, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, boolean, text, text
) to authenticated;

-- ============================================================================
-- 4. CORREGIR PORTAL CLIENTE (3 COLUMNAS ROTAS + CERRAR BYPASS DE SEGURIDAD)
-- ============================================================================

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
  -- Seguridad: exigir portal_token exacto (se elimina OR id = p_portal_token)
  select * into v_cust from public.customers where portal_token = p_portal_token limit 1;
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
        'uuid', inv.uuid_sat,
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
        'variantLabel', si.variant_label,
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
      'ticketConfig', v_org.tickets_config,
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

grant execute on function public.rpc_get_client_portal(uuid) to anon, authenticated;

-- Cerrar bypass en rpc_notify_portal_payment (solo portal_token, nunca id)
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
  v_result jsonb;
begin
  if v_remaining <= 0 then
    raise exception 'El monto del pago debe ser mayor a 0';
  end if;

  -- Seguridad: solo portal_token secreto (se elimina OR id = p_portal_token)
  select * into v_cust
  from public.customers
  where portal_token = p_portal_token
  limit 1;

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
      organization_id, sale_id, amount, method, register_name, proof_file_name, from_portal
    ) values (
      v_cust.organization_id, v_sale.id, v_apply, 'Transferencia (Portal)', 'Banco / Portal',
      nullif(trim(coalesce(p_proof_file_name, '')), ''), true
    );

    update public.sales
    set paid_amount = round(paid_amount + v_apply, 2),
        payment_status = case when (paid_amount + v_apply) >= (total - 0.01) then 'pagada' else 'parcial' end,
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
$$;

grant execute on function public.rpc_notify_portal_payment(uuid, numeric, text, text) to anon, authenticated;

-- Corregir rpc_public_store_lookup_customer: usar price_list_id (no price_list)
-- y NO exponer UUID/RFC/billing a usuarios anónimos no autenticados
create or replace function public.rpc_public_store_lookup_customer(p_org_slug text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_cust public.customers%rowtype;
  v_pl_name text;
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

  if v_cust.price_list_id is not null then
    select name into v_pl_name from public.price_lists where id = v_cust.price_list_id;
  end if;

  return jsonb_build_object(
    'found', true,
    'customer', jsonb_build_object(
      'firstName', v_cust.first_name,
      'lastName', v_cust.last_name,
      'email', v_cust.email,
      'priceList', coalesce(v_pl_name, 'Público')
    )
  );
end;
$$;

grant execute on function public.rpc_public_store_lookup_customer(text, text) to anon, authenticated;

-- ============================================================================
-- 5. TIENDA EN LÍNEA: CATÁLOGO ENRIQUECIDO Y PEDIDO ONLINE BLINDADO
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
  v_cat_meta jsonb;
begin
  select * into v_org from public.organizations where slug = p_org_slug limit 1;
  if v_org.id is null then
    return jsonb_build_object('found', false);
  end if;

  v_cat_meta := coalesce(v_org.product_prefs->'categoryMeta', '{}'::jsonb);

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
    'requiresPrescription', p.requires_prescription,
    'chargeTaxes', p.charge_taxes,
    'iva', p.iva,
    'ieps', p.ieps,
    'satKey', p.sat_key,
    'variants', coalesce(p.variants, '[]'::jsonb),
    'price', coalesce((
      select pp.price from public.product_prices pp
      join public.price_lists pl on pl.id = pp.price_list_id
      where pp.product_id = p.id and pl.is_default = true
      limit 1
    ), 0),
    'availableStock', case
      when p.type = 'servicio' or not p.track_stock then 999
      when p.type = 'kit' then coalesce((
        select min(floor(greatest(0, coalesce(bs.quantity - bs.reserved, 0)) / greatest(0.001, pr.quantity)))
        from public.product_recipes pr
        join public.products cp on cp.id = pr.component_product_id
        left join public.branch_stock bs on bs.product_id = cp.id and bs.branch_id = v_branch_id
        where pr.product_id = p.id and pr.kind = 'kit' and cp.track_stock and cp.type <> 'servicio'
      ), 999)
      else coalesce((
        select greatest(0, bs.quantity - bs.reserved)
        from public.branch_stock bs
        where bs.product_id = p.id and bs.branch_id = v_branch_id
        limit 1
      ), 0)
    end
  ) order by p.name asc), '[]'::jsonb)
  into v_products
  from public.products p
  where p.organization_id = v_org.id
    and p.show_in_catalog = true
    and coalesce((v_cat_meta->p.category->>'showInCatalog')::boolean, true) = true;

  select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb)
  into v_categories
  from public.categories c
  where c.organization_id = v_org.id
    and coalesce((v_cat_meta->c.name->>'showInCatalog')::boolean, true) = true;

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
      'catalogConfig', v_org.catalog_config,
      'whatsappConfig', v_org.whatsapp_config,
      'productPrefs', jsonb_build_object('categoryMeta', v_cat_meta)
    ),
    'products', v_products,
    'categories', v_categories
  );
end;
$$;

grant execute on function public.rpc_get_public_catalog(text) to anon, authenticated;

-- Eliminar firma vieja de 8 parámetros de rpc_create_public_order_v2 para añadir p_delivery_address sin ambigüedad
drop function if exists public.rpc_create_public_order_v2(text, text, text, text, text, text, jsonb, text);

create or replace function public.rpc_create_public_order_v2(
  p_org_slug text,
  p_buyer_name text,
  p_buyer_phone text,
  p_buyer_email text,
  p_delivery_method text,
  p_payment_method text,
  p_items jsonb,
  p_idempotency_key text default null,
  p_delivery_address text default null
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
  v_comp record;
  v_price numeric;
  v_qty numeric;
  v_total numeric := 0;
  v_avail numeric;
  v_allow_oos boolean := false;
  v_cached jsonb;
  v_result jsonb;
  v_clean_email text;
  v_first_name text;
  v_last_name text;
  v_confirmed_items jsonb := '[]'::jsonb;
  v_cat_meta jsonb;
  v_variant_label text;
begin
  select * into v_org from public.organizations where slug = p_org_slug limit 1;
  if v_org.id is null then
    raise exception 'Tienda no encontrada';
  end if;

  if not coalesce((v_org.catalog_config->>'enabled')::boolean, false) then
    raise exception 'STORE_DISABLED:Esta tienda en línea está pausada temporalmente';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART:El carrito está vacío';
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
  v_cat_meta := coalesce(v_org.product_prefs->'categoryMeta', '{}'::jsonb);

  select id into v_branch_id from public.branches
  where organization_id = v_org.id order by is_default desc, created_at asc limit 1;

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
      insert into public.customers (organization_id, first_name, last_name, phone, email, address)
      values (
        v_org.id,
        coalesce(nullif(v_first_name, ''), 'Cliente'),
        coalesce(v_last_name, ''),
        coalesce(p_buyer_phone, ''),
        v_clean_email,
        nullif(trim(coalesce(p_delivery_address, '')), '')
      )
      returning id into v_customer_id;
    end if;
  end if;

  select coalesce(max(number), 0) + 1 into v_seed_num from public.sales where organization_id = v_org.id;
  v_next_num := public.next_org_counter(v_org.id, 'sale_number', v_seed_num);

  insert into public.sales (
    organization_id, number, branch_id, customer_id, customer_name, payment_status, delivery_status,
    delivery_method, delivery_address, channel, cashier_name, payment_method, subtotal, discount, total, paid_amount, notes, history
  ) values (
    v_org.id, v_next_num, v_branch_id, v_customer_id, trim(p_buyer_name), 'impaga', 'no_entregada',
    case when p_delivery_method ilike '%retiro%' then 'retiro' else 'envio' end,
    nullif(trim(coalesce(p_delivery_address, '')), ''),
    'Catálogo en Línea', 'Catálogo en Línea', coalesce(p_payment_method, 'Contra Entrega'), 0, 0, 0, 0,
    'Entrega: ' || coalesce(p_delivery_method, '')
      || coalesce(' · Dir: ' || nullif(trim(coalesce(p_delivery_address, '')), ''), '')
      || ' · Tel: +52 ' || coalesce(p_buyer_phone, '')
      || coalesce(' · ' || nullif(p_buyer_email, ''), ''),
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
    from jsonb_array_elements(p_items) as elem
    order by coalesce(elem->>'productId', '') asc
  loop
    v_qty := greatest(0.001, coalesce((v_item->>'quantity')::numeric, 1));
    v_variant_label := nullif(trim(coalesce(v_item->>'variantLabel', '')), '');

    select p.id, p.name, p.cost, p.track_stock, p.type, p.category, p.show_in_catalog, p.sat_key, p.charge_taxes, p.iva, p.ieps
    into v_prod
    from public.products p
    where p.id = (v_item->>'productId')::uuid and p.organization_id = v_org.id;

    if v_prod.id is null or not v_prod.show_in_catalog or not coalesce((v_cat_meta->v_prod.category->>'showInCatalog')::boolean, true) then
      raise exception 'PRODUCT_UNAVAILABLE:Uno de los productos del carrito ya no está disponible en el catálogo';
    end if;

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
          values (v_org.id, v_comp.pid, v_branch_id, 0, 0)
          on conflict (product_id, branch_id) do nothing;

          select (quantity - reserved) into v_avail
          from public.branch_stock
          where product_id = v_comp.pid and branch_id = v_branch_id
          for update;

          if not v_allow_oos and v_avail < (v_comp.comp_qty * v_qty) then
            raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_prod.name, greatest(0, floor(v_avail / greatest(0.001, v_comp.comp_qty)));
          end if;

          update public.branch_stock
          set reserved = reserved + (v_comp.comp_qty * v_qty), updated_at = now()
          where product_id = v_comp.pid and branch_id = v_branch_id;
        end if;
      end loop;
    elsif v_prod.track_stock and v_prod.type <> 'servicio' then
      insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
      values (v_org.id, v_prod.id, v_branch_id, 0, 0)
      on conflict (product_id, branch_id) do nothing;

      select (quantity - reserved) into v_avail
      from public.branch_stock
      where product_id = v_prod.id and branch_id = v_branch_id
      for update;

      if not v_allow_oos and v_avail < v_qty then
        raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_prod.name, greatest(0, v_avail);
      end if;

      update public.branch_stock
      set reserved = reserved + v_qty, updated_at = now()
      where product_id = v_prod.id and branch_id = v_branch_id;
    end if;

    select coalesce(pp.price, 0) into v_price
    from public.product_prices pp
    join public.price_lists pl on pl.id = pp.price_list_id
    where pp.product_id = v_prod.id and pl.is_default = true
    limit 1;

    -- Permitir precio específico de variante si el cliente envió uno válido dentro de variants? Por seguridad usamos BD:
    v_price := coalesce(v_price, 0);

    insert into public.sale_items (
      sale_id, product_id, product_name, variant_label, quantity, unit_price, unit_cost, sat_key
    ) values (
      v_sale_id, v_prod.id,
      case when v_variant_label is not null then v_prod.name || ' (' || v_variant_label || ')' else v_prod.name end,
      v_variant_label, v_qty, v_price, v_prod.cost, v_prod.sat_key
    );

    v_total := v_total + (v_price * v_qty);
    v_confirmed_items := v_confirmed_items || jsonb_build_array(jsonb_build_object(
      'productId', v_prod.id,
      'productName', case when v_variant_label is not null then v_prod.name || ' (' || v_variant_label || ')' else v_prod.name end,
      'variantLabel', v_variant_label,
      'quantity', v_qty,
      'unitPrice', v_price
    ));
  end loop;

  update public.sales set subtotal = v_total, total = v_total where id = v_sale_id;

  v_result := jsonb_build_object(
    'saleId', v_sale_id,
    'customerId', v_customer_id,
    'orderNumber', v_next_num,
    'total', v_total,
    'items', v_confirmed_items
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (v_org.id, p_idempotency_key, 'create_public_order', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_create_public_order_v2(
  text, text, text, text, text, text, jsonb, text, text
) to anon, authenticated;

-- ============================================================================
-- 6. CICLO COMPLETO DE RESERVAS (ENTREGAR PEDIDO, CANCELAR Y VALIDACIÓN POS)
-- ============================================================================

-- 6.1 RPC Atómico para Entregar o Revertir Entrega de Pedido (libera `reserved` al entregar)
create or replace function public.rpc_deliver_sale_order(
  p_org_id uuid,
  p_sale_id uuid,
  p_delivered boolean,
  p_user_name text default 'Sistema',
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
  v_item record;
  v_prod record;
  v_comp record;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_qty numeric;
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para actualizar entregas en esta organización';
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
    raise exception 'Venta o pedido no encontrado';
  end if;

  if v_sale.returned_at is not null then
    raise exception 'SALE_ALREADY_RETURNED:No se puede entregar una venta que ya fue devuelta';
  end if;

  if p_delivered and v_sale.delivery_status = 'entregada' then
    return jsonb_build_object('ok', true, 'already', true, 'deliveryStatus', 'entregada');
  end if;

  if not p_delivered and v_sale.delivery_status = 'no_entregada' then
    return jsonb_build_object('ok', true, 'already', true, 'deliveryStatus', 'no_entregada');
  end if;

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
          v_qty := v_comp.comp_qty * v_item.quantity;
          insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
          values (p_org_id, v_comp.pid, v_sale.branch_id, 0, 0)
          on conflict (product_id, branch_id) do nothing;

          select quantity into v_prev_qty
          from public.branch_stock
          where product_id = v_comp.pid and branch_id = v_sale.branch_id
          for update;

          if p_delivered then
            v_new_qty := v_prev_qty - v_qty;
            update public.branch_stock
            set quantity = v_new_qty,
                reserved = greatest(0, reserved - v_qty),
                updated_at = now()
            where product_id = v_comp.pid and branch_id = v_sale.branch_id;
          else
            v_new_qty := v_prev_qty + v_qty;
            update public.branch_stock
            set quantity = v_new_qty,
                reserved = reserved + v_qty,
                updated_at = now()
            where product_id = v_comp.pid and branch_id = v_sale.branch_id;
          end if;

          insert into public.stock_movements (
            organization_id, product_id, product_name, branch_id, reference, reference_type,
            previous_stock, type, quantity, new_stock, user_id, user_name
          ) values (
            p_org_id, v_comp.pid, v_comp.comp_name, v_sale.branch_id,
            (case when p_delivered then 'Entrega Pedido #' else 'Reversión Entrega #' end) || v_sale.number::text || ' (Kit: ' || v_prod.name || ')',
            'venta', v_prev_qty, case when p_delivered then 'salida' else 'entrada' end,
            v_qty, v_new_qty, (select auth.uid()), coalesce(p_user_name, 'Sistema')
          );
        end if;
      end loop;
    elsif v_prod.id is not null and v_prod.track_stock and v_prod.type <> 'servicio' then
      v_qty := v_item.quantity;
      insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
      values (p_org_id, v_prod.id, v_sale.branch_id, 0, 0)
      on conflict (product_id, branch_id) do nothing;

      select quantity into v_prev_qty
      from public.branch_stock
      where product_id = v_prod.id and branch_id = v_sale.branch_id
      for update;

      if p_delivered then
        v_new_qty := v_prev_qty - v_qty;
        update public.branch_stock
        set quantity = v_new_qty,
            reserved = greatest(0, reserved - v_qty),
            updated_at = now()
        where product_id = v_prod.id and branch_id = v_sale.branch_id;
      else
        v_new_qty := v_prev_qty + v_qty;
        update public.branch_stock
        set quantity = v_new_qty,
            reserved = reserved + v_qty,
            updated_at = now()
        where product_id = v_prod.id and branch_id = v_sale.branch_id;
      end if;

      insert into public.stock_movements (
        organization_id, product_id, product_name, branch_id, reference, reference_type,
        previous_stock, type, quantity, new_stock, user_id, user_name
      ) values (
        p_org_id, v_prod.id, v_prod.name, v_sale.branch_id,
        (case when p_delivered then 'Entrega Pedido #' else 'Reversión Entrega #' end) || v_sale.number::text,
        'venta', v_prev_qty, case when p_delivered then 'salida' else 'entrada' end,
        v_qty, v_new_qty, (select auth.uid()), coalesce(p_user_name, 'Sistema')
      );
    end if;
  end loop;

  update public.sales
  set delivery_status = case when p_delivered then 'entregada' else 'no_entregada' end,
      history = jsonb_build_array(jsonb_build_object(
        'id', gen_random_uuid()::text,
        'date', now(),
        'user', coalesce(p_user_name, 'Sistema'),
        'action', case when p_delivered then 'Productos entregados (stock descontado y reserva liberada)' else 'Entrega revertida (stock reintegrado y reservado)' end,
        'kind', 'delivery'
      )) || coalesce(history, '[]'::jsonb),
      updated_at = now()
  where id = p_sale_id;

  v_result := jsonb_build_object(
    'ok', true,
    'saleId', p_sale_id,
    'deliveryStatus', case when p_delivered then 'entregada' else 'no_entregada' end
  );

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'deliver_sale_order', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_deliver_sale_order(uuid, uuid, boolean, text, text) to authenticated;

-- 6.2 Actualizar rpc_cancel_or_return_sale: liberar `reserved` si estaba `no_entregada`,
-- marcar `returned_at`, y usar la caja real en vez de hardcodear 'Caja Principal'
create or replace function public.rpc_cancel_or_return_sale(
  p_org_id uuid,
  p_sale_id uuid,
  p_mode text default 'delete',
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
  v_reg_name text;
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para cancelar o devolver ventas en esta organización';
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

  if v_sale.invoice_id is not null then
    select status into v_inv_status from public.invoices where id = v_sale.invoice_id;
    if coalesce(v_inv_status, '') <> 'Cancelada' then
      raise exception 'SALE_HAS_ACTIVE_INVOICE:Esta venta tiene una factura CFDI activa. Cancela primero la factura.';
    end if;
  end if;

  select exists (
    select 1 from public.money_movements
    where sale_id = p_sale_id and cut_id is not null
  ) into v_has_closed_cut;

  if p_mode = 'delete' and v_has_closed_cut then
    raise exception 'SALE_IN_CLOSED_CUT:Esta venta ya pertenece a un corte de caja cerrado. Usa "Devolución".';
  end if;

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
          insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
          values (p_org_id, v_comp.pid, v_sale.branch_id, 0, 0)
          on conflict (product_id, branch_id) do nothing;

          select quantity into v_prev_qty
          from public.branch_stock
          where product_id = v_comp.pid and branch_id = v_sale.branch_id
          for update;

          if v_sale.delivery_status = 'entregada' then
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
          else
            -- Pedido no entregado: liberar reserva
            update public.branch_stock
            set reserved = greatest(0, reserved - v_restore_qty), updated_at = now()
            where product_id = v_comp.pid and branch_id = v_sale.branch_id;
          end if;
        end if;
      end loop;
    elsif v_prod.id is not null and v_prod.track_stock and v_prod.type <> 'servicio' then
      v_restore_qty := v_item.quantity;
      insert into public.branch_stock (organization_id, product_id, branch_id, quantity, reserved)
      values (p_org_id, v_prod.id, v_sale.branch_id, 0, 0)
      on conflict (product_id, branch_id) do nothing;

      select quantity into v_prev_qty
      from public.branch_stock
      where product_id = v_prod.id and branch_id = v_sale.branch_id
      for update;

      if v_sale.delivery_status = 'entregada' then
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
      else
        -- Pedido no entregado: liberar reserva
        update public.branch_stock
        set reserved = greatest(0, reserved - v_restore_qty), updated_at = now()
        where product_id = v_prod.id and branch_id = v_sale.branch_id;
      end if;
    end if;
  end loop;

  if p_mode = 'return' then
    select coalesce(
      (select sp.register_name from public.sale_payments sp where sp.sale_id = p_sale_id order by sp.paid_at desc limit 1),
      (select cr.name from public.cash_registers cr where cr.id = v_sale.register_id limit 1),
      'Caja Principal'
    ) into v_reg_name;

    if v_sale.paid_amount > 0 then
      insert into public.money_movements (
        organization_id, branch_id, register_id, register_name, sale_id, concept, method, type, category, amount, user_name
      ) values (
        p_org_id, v_sale.branch_id, v_sale.register_id, v_reg_name, p_sale_id,
        'Devolución Venta #' || v_sale.number::text || coalesce(' · ' || nullif(p_reason, ''), ''),
        coalesce(v_sale.payment_method, 'Efectivo'), 'salida', 'devolucion',
        -abs(v_sale.paid_amount), coalesce(p_user_name, 'Sistema')
      );
    end if;

    update public.sales
    set delivery_status = 'no_entregada',
        returned_at = now(),
        paid_amount = 0,
        payment_status = 'impaga',
        history = jsonb_build_array(jsonb_build_object(
          'id', gen_random_uuid()::text,
          'date', now(),
          'user', coalesce(p_user_name, 'Sistema'),
          'action', 'Devolución registrada' || coalesce(': ' || nullif(p_reason, ''), ''),
          'kind', 'edit'
        )) || coalesce(history, '[]'::jsonb),
        updated_at = now()
    where id = p_sale_id;
  else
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

grant execute on function public.rpc_cancel_or_return_sale(uuid, uuid, text, text, text, text) to authenticated;

-- 6.3 Endurecer `rpc_adjust_stock` validando pertenencia de branch_id a p_org_id
create or replace function public.rpc_adjust_stock(
  p_org_id uuid,
  p_branch_id uuid,
  p_items jsonb,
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
  v_result jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para ajustar inventario en esta organización';
  end if;

  if not exists (select 1 from public.branches where id = p_branch_id and organization_id = p_org_id) then
    raise exception 'Sucursal no pertenece a esta organización';
  end if;

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select response into v_cached
    from public.idempotency_keys
    where organization_id = p_org_id and key = p_idempotency_key;
    if v_cached is not null then
      return v_cached;
    end if;
  end if;

  for v_item in
    select elem from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as elem
    order by coalesce(elem->>'productId', '') asc
  loop
    v_delta := coalesce((v_item->>'delta')::numeric, 0);
    if v_delta = 0 then continue; end if;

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

    v_new_qty := v_prev_qty + v_delta;

    update public.branch_stock
    set quantity = v_new_qty, updated_at = now()
    where product_id = v_prod.id and branch_id = p_branch_id;

    insert into public.stock_movements (
      organization_id, product_id, product_name, branch_id, reference, reference_type,
      previous_stock, type, quantity, new_stock, user_id, user_name
    ) values (
      p_org_id, v_prod.id, v_prod.name, p_branch_id,
      coalesce(nullif(p_reference, ''), 'Ajuste de inventario'),
      coalesce(nullif(p_reference_type, ''), 'ajuste'),
      v_prev_qty,
      case when v_delta > 0 then 'entrada' else 'salida' end,
      abs(v_delta), v_new_qty, (select auth.uid()), coalesce(p_user_name, 'Sistema')
    );
  end loop;

  v_result := jsonb_build_object('ok', true);

  if p_idempotency_key is not null and p_idempotency_key <> '' then
    insert into public.idempotency_keys (organization_id, key, operation, response)
    values (p_org_id, p_idempotency_key, 'adjust_stock', v_result)
    on conflict (organization_id, key) do nothing;
  end if;

  return v_result;
end;
$$;

grant execute on function public.rpc_adjust_stock(uuid, uuid, jsonb, text, text, text, text) to authenticated;

-- 6.4 Actualizar `rpc_complete_pos_sale_v2`:
--   - Validar pertenencia de branch_id y customer_id a p_org_id
--   - Validar stock disponible REAL (`quantity - reserved`) para evitar sobreventa con Tienda Online
--   - Reservar stock (`reserved + qty`) cuando `p_delivery_status = 'no_entregada'` (Modo Pedido POS)
--   - Descontar lotes en orden FEFO/FIFO cuando `track_lots = true`
--   - Guardar metadata fiscal (`sat_key`, `iva_rate`, `ieps_rate`, `tax_amount`), `variant_label` y `prescription_data`
drop function if exists public.rpc_complete_pos_sale_v2(
  uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text,
  numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb, text, uuid, boolean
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
  p_due_date timestamptz,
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
    coalesce(nullif(p_payment_status, ''), 'pagada'),
    coalesce(nullif(p_delivery_status, ''), 'entregada'),
    coalesce(nullif(p_delivery_method, ''), 'mostrador'),
    p_delivery_address,
    coalesce(nullif(p_channel, ''), 'Punto de Venta'),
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

    if coalesce(v_item->>'productId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id, name, track_stock, track_lots, type, sat_key into v_prod
      from public.products
      where id = (v_item->>'productId')::uuid and organization_id = p_org_id;
    else
      v_prod := null;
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
              if p_allow_offline_oversell then
                v_stock_warnings := v_stock_warnings || jsonb_build_array(jsonb_build_object(
                  'product', v_comp.comp_name, 'available', v_avail_qty, 'requested', v_comp.comp_qty * v_deduct_qty
                ));
              else
                raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_comp.comp_name, greatest(0, v_avail_qty);
              end if;
            end if;

            if p_delivery_status = 'entregada' then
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
          if p_allow_offline_oversell then
            v_stock_warnings := v_stock_warnings || jsonb_build_array(jsonb_build_object(
              'product', v_prod.name, 'available', v_avail_qty, 'requested', v_deduct_qty
            ));
          else
            raise exception 'STOCK_INSUFFICIENT:%:disponible %', v_prod.name, greatest(0, v_avail_qty);
          end if;
        end if;

        if p_delivery_status = 'entregada' then
          v_new_qty := v_prev_qty - v_deduct_qty;
          update public.branch_stock set quantity = v_new_qty, updated_at = now()
          where product_id = v_prod.id and branch_id = p_branch_id;

          -- Descuento automático FEFO/FIFO de lotes si el producto usa lotes
          if v_prod.track_lots then
            v_rem_lot := v_deduct_qty;
            for v_lot in
              select id, lot_number, quantity
              from public.product_lots
              where organization_id = p_org_id and product_id = v_prod.id and branch_id = p_branch_id and quantity > 0
              order by
                case when v_lot_mode = 'fefo' then expires_at else null end asc nulls last,
                created_at asc
              for update
            loop
              exit when v_rem_lot <= 0;
              if v_first_lot_num is null then
                v_first_lot_num := v_lot.lot_number;
              end if;
              v_take_lot := least(v_rem_lot, v_lot.quantity);
              update public.product_lots
              set quantity = quantity - v_take_lot, updated_at = now()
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
          -- Modo Pedido POS: reservar stock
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
        organization_id, sale_id, amount, method, register_name
      ) values (
        p_org_id, v_sale_id,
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
      organization_id, folio, uuid_sat, type, status, customer_id, customer_name,
      customer_rfc, cfdi_use, payment_method, sale_ids, total
    ) values (
      p_org_id, v_invoice_folio, v_invoice_uuid, 'Individual', 'Factura de Prueba',
      p_customer_id, coalesce(nullif(trim(p_customer_name), ''), 'Público en General'),
      'XAXX010101000', 'G03', coalesce(p_payment_method, 'Efectivo'),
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
$$;

grant execute on function public.rpc_complete_pos_sale_v2(
  uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text,
  numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb, text, uuid, boolean, jsonb, uuid
) to authenticated;
