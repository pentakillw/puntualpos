-- ============================================================================
-- PuntualPOS — Esquema Completo de Base de Datos para Supabase (PostgreSQL 15+)
-- Incluye:
--   1. Multi-tenant (organizations) + Auth (auth.users -> profiles + members)
--   2. Admin automático: Daniel (wezzertop@gmail.com) como Propietario / SuperAdmin
--   3. Sucursales, Almacenes, Cajas, Numeración, Listas de Precios
--   4. Productos, Kits, Recetas, Stock por Sucursal, Kardex, Traspasos, Ajustes, Fabricación
--   5. Proveedores, Compras, Gastos y Pagos
--   6. Clientes, Monedero, Ventas, Pedidos, Cotizaciones, Promociones
--   7. Movimientos de Dinero, Cortes de Caja, Bancos, Conciliación, Facturas CFDI 4.0
--   8. Row Level Security (RLS) moderno con helper functions + Realtime
--   9. RPCs atómicas (ACID) para Cobro POS, Corte de Caja y Pedido Público
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 0. UTILIDADES Y TRIGGERS BASE
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. ORGANIZACIONES, PERFILES Y EQUIPO (AUTH + PREFERENCIAS)
-- ============================================================================

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Mi Tienda Principal',
  slug text not null unique,
  email text not null default '',
  phone text not null default '',
  logo_url text,
  show_puntual_brand boolean not null default true,
  active_industry text not null default 'abarrotes',
  plan text not null default 'trial',
  trial_ends_at timestamptz not null default (now() + interval '14 days'),

  -- Configuraciones JSONB sincronizadas con PreferencesStore y BusinessStore
  devices_config jsonb not null default '{
    "deviceManagerInstalled": false,
    "printerConnected": false,
    "printerName": "Impresora Térmica 80mm",
    "cashDrawerAutoOpen": true,
    "lastScannedBarcode": "",
    "scaleConnected": false,
    "scaleModel": "Báscula Serial USB"
  }'::jsonb,
  clip_config jsonb not null default '{"connected": false, "accountEmail": "", "terminalSerial": ""}'::jsonb,
  tickets_config jsonb not null default '{
    "addressStreet": "", "addressNumber": "", "addressPostalCode": "", "addressCity": "",
    "showPortalQr": true, "autoPrintOnSale": true, "autoPrintOnOrder": true,
    "printDuplicate": false, "headerText": "", "footerText": "¡Gracias por tu compra en PuntualPOS!"
  }'::jsonb,
  sales_config jsonb not null default '{"allowOutOfStockSales": false, "enforceMinMargin": false, "minMarginPercent": 20}'::jsonb,
  quotes_config jsonb not null default '{"breakdownTaxes": false, "alertLowStock": true, "defaultValidity": "none", "customValidityDays": 7, "defaultNote": ""}'::jsonb,
  product_prefs jsonb not null default '{"lotExitMode": "manual", "showLotsOnInvoices": false, "allowNegativeStock": false, "alertNegativeStock": true, "showManufacturingSection": true, "allowOutOfStockInputs": false}'::jsonb,
  customer_prefs jsonb not null default '{"creditMode": "fixed", "defaultCreditLimit": 5000, "restrictOverdueCredit": false, "showPortalQrInTickets": true, "showPortalQrInPdfs": true}'::jsonb,
  recharges_config jsonb not null default '{"balance": 0, "recargasExtraFee": 0, "recargasBasePercent": 5.5, "serviciosExtraFee": 10, "serviciosFixedCost": 5, "giftCardsExtraFee": 0, "giftCardsBasePercent": 3, "receiveInvoices": false}'::jsonb,
  banking_prefs jsonb not null default '{"showBankReconciliation": true}'::jsonb,
  whatsapp_config jsonb not null default '{"connected": false, "phoneNumber": "", "aiAutoReply": true, "showWhatsAppSection": true}'::jsonb,
  catalog_config jsonb not null default '{
    "enabled": true,
    "title": "Descubre nuestra colección",
    "subtitle": "Pide en línea y coordina tu entrega por WhatsApp en minutos.",
    "bannerColor": "from-carbon-950 via-emerald-950 to-carbon-900",
    "whatsappPhone": "525556609283",
    "paymentMethods": {"coordinate": true, "cashOnDelivery": true, "cards": false, "transfer": true, "credit": false},
    "deliveryMethods": {"coordinate": true, "pickup": true, "delivery": true},
    "showStock": true,
    "allowOutOfStockOrders": false
  }'::jsonb,
  wallet_config jsonb not null default '{"enabled": false, "cashbackPercent": 1}'::jsonb,
  bank_transfer_info jsonb not null default '{"clabe": "", "holder": "", "bank": "", "accountNumber": "", "comments": ""}'::jsonb,
  email_notifications jsonb not null default '[]'::jsonb,
  setup_tasks jsonb not null default '{}'::jsonb,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_organizations_updated_at
  before update on public.organizations
  for each row execute function public.set_updated_at();

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  first_name text not null default '',
  last_name text not null default '',
  phone text not null default '',
  avatar_url text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('propietario', 'administrador', 'limitado')) default 'limitado',
  permissions text[] not null default '{}',
  is_seller boolean not null default false,
  assigned_branch_ids uuid[] not null default '{}',
  assigned_register_ids uuid[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index if not exists idx_org_members_user on public.organization_members(user_id);
create index if not exists idx_org_members_org on public.organization_members(organization_id);

create table if not exists public.standalone_sellers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  first_name text not null,
  last_name text not null default '',
  assigned_branch_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 2. SUCURSALES, ALMACENES, CAJAS, NUMERACIÓN Y LISTAS DE PRECIOS
-- ============================================================================

create table if not exists public.price_lists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  default_price_list_id uuid references public.price_lists(id) on delete set null,
  street text not null default '',
  ext_number text not null default '',
  postal_code text not null default '',
  country text not null default 'México',
  email text not null default '',
  phone text not null default '',
  -- Datos Fiscales / CFDI por sucursal
  rfc text not null default '',
  razon_social text not null default '',
  tax_regime text not null default '601 - General de Ley Personas Morales',
  fiscal_postal_code text not null default '',
  csd_loaded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  street text not null default '',
  ext_number text not null default '',
  postal_code text not null default '',
  country text not null default 'México',
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.cash_registers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (branch_id, name)
);

create table if not exists public.sale_numbering_series (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null default 'Principal',
  serie text not null default '',
  next_number integer not null default 1,
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. PRODUCTOS, CATÁLOGOS, STOCK POR SUCURSAL Y KARDEX
-- ============================================================================

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  image_url text,
  show_in_catalog boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  sat_code text not null default 'H87',
  is_hidden boolean not null default false,
  unique (organization_id, name)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  type text not null check (type in ('producto', 'servicio', 'kit')) default 'producto',
  name text not null,
  sku text not null default '',
  barcode text not null default '',
  category text not null default 'General',
  brand text not null default 'Sin marca',
  unit text not null default 'Unidad',
  location text,
  description text,
  accent text not null default 'bg-emerald-600',
  image_url text,
  sell_in_pos boolean not null default true,
  show_in_catalog boolean not null default true,
  requires_prescription boolean not null default false,
  track_stock boolean not null default true,
  track_lots boolean not null default false,
  allow_manufacturing boolean not null default false,
  charge_taxes boolean not null default true,
  iva text not null default '16',
  ieps text not null default 'none',
  cost numeric(12,2) not null default 0,
  cost_includes_tax boolean not null default true,
  sat_key text default '01010101 - Producto comercial',
  variants jsonb not null default '[]'::jsonb,
  kit_billing_mode text check (kit_billing_mode in ('separate', 'single')) default 'separate',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_org on public.products(organization_id);
create index if not exists idx_products_barcode on public.products(organization_id, barcode);
create index if not exists idx_products_sku on public.products(organization_id, sku);

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

create table if not exists public.product_prices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  price_list_id uuid not null references public.price_lists(id) on delete cascade,
  price numeric(12,2) not null default 0,
  quantity_tiers jsonb not null default '[]'::jsonb, -- [{minQty, unitPrice}]
  unique (product_id, price_list_id)
);

create table if not exists public.product_recipes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  component_product_id uuid not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('kit', 'manufacturing')),
  quantity numeric(12,3) not null default 1,
  unique (product_id, component_product_id, kind)
);

create table if not exists public.branch_stock (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  quantity numeric(12,3) not null default 0,
  reserved numeric(12,3) not null default 0,
  min_stock numeric(12,3) not null default 3,
  updated_at timestamptz not null default now(),
  unique (product_id, branch_id)
);

create index if not exists idx_branch_stock_org_branch on public.branch_stock(organization_id, branch_id);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  product_name text not null,
  branch_id uuid not null references public.branches(id) on delete cascade,
  reference text not null,
  reference_type text not null check (reference_type in ('venta', 'compra', 'traspaso', 'conteo', 'entrada', 'salida', 'fabricacion', 'ajuste', 'devolucion', 'cancelacion')),
  previous_stock numeric(12,3) not null default 0,
  type text not null check (type in ('entrada', 'salida')),
  quantity numeric(12,3) not null,
  new_stock numeric(12,3) not null default 0,
  user_id uuid references public.profiles(id) on delete set null,
  user_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_org_date on public.stock_movements(organization_id, created_at desc);

-- ============================================================================
-- 4. TRASPASOS, AJUSTES Y FABRICACIÓN
-- ============================================================================

create table if not exists public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  origin_branch_id uuid not null references public.branches(id) on delete restrict,
  destination_branch_id uuid not null references public.branches(id) on delete restrict,
  status text not null check (status in ('borrador', 'enviado', 'recibido')) default 'borrador',
  sent_by text not null default '',
  received_by text,
  notes text,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  received_at timestamptz
);

create table if not exists public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  sent_qty numeric(12,3) not null default 0,
  received_qty numeric(12,3) not null default 0
);

create table if not exists public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  kind text not null check (kind in ('entrada', 'salida', 'conteo')),
  branch_id uuid not null references public.branches(id) on delete restrict,
  reason text not null default '',
  status text not null check (status in ('borrador', 'confirmado')) default 'borrador',
  user_name text not null default '',
  notes text,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_adjustment_items (
  id uuid primary key default gen_random_uuid(),
  adjustment_id uuid not null references public.stock_adjustments(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_price numeric(12,2) not null default 0,
  unit_cost numeric(12,2) not null default 0,
  system_qty numeric(12,3) not null default 0,
  delta_or_counted_qty numeric(12,3) not null default 0
);

create table if not exists public.manufacturing_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  product_barcode text not null default '',
  branch_id uuid not null references public.branches(id) on delete restrict,
  quantity_to_produce numeric(12,3) not null default 1,
  produced_quantity numeric(12,3) not null default 0,
  status text not null check (status in ('no_iniciado', 'en_proceso', 'fabricado', 'cancelado')) default 'no_iniciado',
  notes text,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.manufacturing_order_inputs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.manufacturing_orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit_qty numeric(12,3) not null default 1
);

-- ============================================================================
-- 5. PROVEEDORES, COMPRAS Y GASTOS
-- ============================================================================

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  contact_name text not null default '',
  phone text not null default '',
  email text not null default '',
  rfc text,
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null, -- #C1, #G1
  number integer not null,
  kind text not null check (kind in ('compra', 'gasto')),
  supplier_id uuid references public.suppliers(id) on delete set null,
  supplier_name text not null default 'Sin proveedor',
  branch_id uuid not null references public.branches(id) on delete restrict,
  status text not null check (status in ('borrador', 'pagada', 'deuda_pendiente')) default 'pagada',
  registered_by text not null default '',
  due_date date,
  folio_fiscal text,
  xml_file_name text,
  pdf_file_name text,
  notes text,
  concept text,
  expense_amount numeric(12,2),
  expense_includes_tax boolean default true,
  expense_iva text default '16',
  expense_ieps text default 'none',
  subtotal numeric(12,2) not null default 0,
  discount_total numeric(12,2) not null default 0,
  iva_total numeric(12,2) not null default 0,
  ieps_total numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  paid_amount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_purchases_org_date on public.purchases(organization_id, created_at desc);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric(12,3) not null default 1,
  unit text not null default 'Unidad',
  unit_cost numeric(12,2) not null default 0,
  cost_includes_tax boolean not null default true,
  discount_type text not null check (discount_type in ('percent', 'amount')) default 'percent',
  discount_value numeric(12,2) not null default 0,
  apply_taxes boolean not null default true,
  iva text not null default '16',
  ieps text not null default 'none'
);

create table if not exists public.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  amount numeric(12,2) not null,
  method text not null default 'Efectivo',
  use_register_cash boolean not null default false,
  note text,
  paid_at timestamptz not null default now()
);

-- ============================================================================
-- 6. CLIENTES, VENTAS, COTIZACIONES Y PROMOCIONES
-- ============================================================================

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  first_name text not null,
  last_name text not null default '',
  phone text not null default '',
  email text not null default '',
  price_list_id uuid references public.price_lists(id) on delete set null,
  address text,
  comments text,
  credit_limit numeric(12,2),
  wallet_enabled boolean not null default false,
  wallet_balance numeric(12,2) not null default 0,
  billing jsonb, -- {razonSocial, rfc, postalCode, taxRegime, street, ...}
  last_reminder_at timestamptz,
  portal_token uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_org on public.customers(organization_id);

create trigger trg_customers_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  folio text not null,
  uuid_sat text not null,
  customer_name text not null,
  customer_rfc text not null default 'XAXX010101000',
  type text not null check (type in ('Individual', 'Global')) default 'Individual',
  sale_ids uuid[] not null default '{}',
  cfdi_use text not null default 'S01 - Sin efectos fiscales',
  payment_method text not null default 'Efectivo',
  status text not null check (status in ('Factura de Prueba', 'Timbrada', 'Cancelada')) default 'Timbrada',
  total numeric(12,2) not null default 0,
  footer_note text,
  period_label text,
  xml_url text,
  pdf_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_invoices_org on public.invoices(organization_id, created_at desc);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  folio text,
  branch_id uuid not null references public.branches(id) on delete restrict,
  register_id uuid references public.cash_registers(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null default 'Público en General',
  payment_status text not null check (payment_status in ('pagada', 'impaga', 'deuda_pendiente')) default 'pagada',
  delivery_status text not null check (delivery_status in ('entregada', 'no_entregada')) default 'entregada',
  delivery_method text check (delivery_method in ('envio', 'retiro')) default 'retiro',
  delivery_address text,
  channel text not null check (channel in ('Punto de Venta', 'Catálogo en Línea', 'Cotización', 'Factura Directa')) default 'Punto de Venta',
  cashier_name text not null default '',
  seller_name text,
  payment_method text not null default 'Efectivo',
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  paid_amount numeric(12,2) not null default 0,
  due_date timestamptz,
  invoice_id uuid references public.invoices(id) on delete set null,
  notes text,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_org_date on public.sales(organization_id, created_at desc);
create index if not exists idx_sales_customer on public.sales(customer_id);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric(12,3) not null default 1,
  unit_price numeric(12,2) not null default 0,
  unit_cost numeric(12,2) not null default 0
);

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  amount numeric(12,2) not null,
  method text not null default 'Efectivo',
  register_name text not null default 'Caja Principal',
  proof_file_name text,
  from_portal boolean not null default false,
  paid_at timestamptz not null default now()
);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  branch_id uuid not null references public.branches(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text,
  created_by text not null default '',
  seller_name text,
  valid_from date not null default current_date,
  valid_until date,
  delivery_address text,
  default_note text,
  additional_note text,
  status text not null check (status in ('abierta', 'vendida', 'cancelada')) default 'abierta',
  converted_sale_id uuid references public.sales(id) on delete set null,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric(12,3) not null default 1,
  unit_price numeric(12,2) not null default 0,
  unit_cost numeric(12,2) not null default 0
);

create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  type text not null check (type in ('product_discount', 'order_discount', 'bxgy_simple', 'advanced')),
  apply_mode text not null check (apply_mode in ('automatico', 'manual')) default 'automatico',
  status text not null check (status in ('activa', 'programada', 'finalizada')) default 'activa',
  discount_kind text check (discount_kind in ('percent', 'amount')),
  discount_value numeric(12,2),
  min_order_amount numeric(12,2),
  bundle_rule text check (bundle_rule in ('2x1', '3x2', '4x3')),
  advanced_rules jsonb not null default '{}'::jsonb,
  applies_to text check (applies_to in ('categories', 'brands', 'products')),
  target_ids text[] not null default '{}',
  limit_dates boolean not null default false,
  start_date date,
  end_date date,
  limit_clients boolean not null default false,
  client_scope text check (client_scope in ('registered', 'specific')),
  client_ids uuid[] not null default '{}',
  limit_branches boolean not null default false,
  branch_ids uuid[] not null default '{}',
  limit_price_lists boolean not null default false,
  price_list_ids uuid[] not null default '{}',
  limit_weekdays boolean not null default false,
  weekdays text[] not null default '{}',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 7. BANCOS, MÉTODOS DE PAGO, CORTES DE CAJA Y MOVIMIENTOS DE DINERO
-- ============================================================================

create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('Tarjeta de Crédito', 'Cuenta Bancaria', 'Cuenta Digital')),
  bank_name text not null,
  clabe text,
  last4 text,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  sat_form text not null default 'Efectivo',
  allowed_usage text not null check (allowed_usage in ('cobrar', 'pagar', 'ambas')) default 'ambas',
  enabled boolean not null default true,
  bank_account_id uuid references public.bank_accounts(id) on delete set null,
  is_system boolean not null default false,
  unique (organization_id, name)
);

create table if not exists public.cash_cuts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  register_id uuid references public.cash_registers(id) on delete set null,
  register_name text not null default 'Caja Principal',
  user_name text not null default '',
  expected_total numeric(12,2) not null default 0,
  counted_total numeric(12,2) not null default 0,
  difference_total numeric(12,2) not null default 0,
  initial_cash numeric(12,2) not null default 0,
  withdrawn_at_cut numeric(12,2) not null default 0,
  remaining_cash numeric(12,2) not null default 0,
  comments text,
  lines jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.money_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  register_id uuid references public.cash_registers(id) on delete set null,
  register_name text not null default 'Caja Principal',
  cut_id uuid references public.cash_cuts(id) on delete set null,
  sale_id uuid references public.sales(id) on delete cascade,
  purchase_id uuid references public.purchases(id) on delete set null,
  concept text not null,
  method text not null default 'Efectivo',
  type text not null check (type in ('entrada', 'salida')),
  category text not null check (category in ('inicio', 'venta', 'cobro', 'ingreso', 'retiro', 'devolucion', 'corte', 'compra', 'gasto')),
  amount numeric(12,2) not null,
  user_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_money_movements_org_open on public.money_movements(organization_id, cut_id, created_at desc);

create table if not exists public.bank_statements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  account_id uuid not null references public.bank_accounts(id) on delete cascade,
  month_key text not null, -- YYYY-MM
  date date not null,
  description text not null,
  amount numeric(12,2) not null,
  reconciled boolean not null default false,
  linked_movement_id uuid references public.money_movements(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) MODERNO POR ORGANIZACIÓN
-- ============================================================================

create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Aislamiento estricto multi-tenant: solo miembros activos de esa organización
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.active = true
  );
$$;

-- Habilitar RLS en todas las tablas
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.standalone_sellers enable row level security;
alter table public.price_lists enable row level security;
alter table public.branches enable row level security;
alter table public.warehouses enable row level security;
alter table public.cash_registers enable row level security;
alter table public.sale_numbering_series enable row level security;
alter table public.categories enable row level security;
alter table public.brands enable row level security;
alter table public.units enable row level security;
alter table public.products enable row level security;
alter table public.product_prices enable row level security;
alter table public.product_recipes enable row level security;
alter table public.branch_stock enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_items enable row level security;
alter table public.stock_adjustments enable row level security;
alter table public.stock_adjustment_items enable row level security;
alter table public.manufacturing_orders enable row level security;
alter table public.manufacturing_order_inputs enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.purchase_payments enable row level security;
alter table public.customers enable row level security;
alter table public.invoices enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_payments enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.promotions enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.payment_methods enable row level security;
alter table public.cash_cuts enable row level security;
alter table public.money_movements enable row level security;
alter table public.bank_statements enable row level security;

-- Políticas de profiles (cada usuario solo ve su propio perfil o compañeros de su misma organización)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.organization_members m1
      join public.organization_members m2
        on m1.organization_id = m2.organization_id
      where m1.user_id = (select auth.uid())
        and m1.active = true
        and m2.user_id = public.profiles.id
    )
  );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()));

-- Políticas de organizations (miembros autenticados SOLO ven sus propias organizaciones; anon solo catálogos públicos)
drop policy if exists "org_member_all" on public.organizations;
create policy "org_member_all" on public.organizations
  for all to authenticated
  using (public.is_org_member(id))
  with check (public.is_org_member(id));

drop policy if exists "org_public_catalog_read" on public.organizations;
create policy "org_public_catalog_read" on public.organizations
  for select to anon
  using ((catalog_config->>'enabled')::boolean = true);

-- Políticas de catálogo público (anon puede leer productos/precios/categorías visibles)
drop policy if exists "products_public_catalog_read" on public.products;
create policy "products_public_catalog_read" on public.products
  for select to anon
  using (show_in_catalog = true);

drop policy if exists "product_prices_public_read" on public.product_prices;
create policy "product_prices_public_read" on public.product_prices
  for select to anon
  using (exists (select 1 from public.products p where p.id = product_id and p.show_in_catalog = true));

drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories
  for select to anon
  using (show_in_catalog = true);

-- Macro de políticas para tablas con organization_id
do $$
declare
  t text;
  org_tables text[] := array[
    'organization_members', 'standalone_sellers', 'price_lists', 'branches',
    'warehouses', 'cash_registers', 'sale_numbering_series', 'categories',
    'brands', 'units', 'products', 'product_prices', 'product_recipes',
    'branch_stock', 'stock_movements', 'stock_transfers', 'stock_adjustments',
    'manufacturing_orders', 'suppliers', 'purchases', 'customers', 'invoices',
    'sales', 'quotes', 'promotions', 'bank_accounts', 'payment_methods',
    'cash_cuts', 'money_movements', 'bank_statements'
  ];
begin
  foreach t in array org_tables loop
    execute format('drop policy if exists "%s_org_member_all" on public.%I;', t, t);
    execute format(
      'create policy "%s_org_member_all" on public.%I for all to authenticated using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));',
      t, t
    );
  end loop;
end $$;

-- Políticas para tablas hijas (sin organization_id directo)
drop policy if exists "sale_items_member_all" on public.sale_items;
create policy "sale_items_member_all" on public.sale_items
  for all to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id and public.is_org_member(s.organization_id)))
  with check (exists (select 1 from public.sales s where s.id = sale_id and public.is_org_member(s.organization_id)));

drop policy if exists "sale_payments_member_all" on public.sale_payments;
create policy "sale_payments_member_all" on public.sale_payments
  for all to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id and public.is_org_member(s.organization_id)))
  with check (exists (select 1 from public.sales s where s.id = sale_id and public.is_org_member(s.organization_id)));

drop policy if exists "quote_items_member_all" on public.quote_items;
create policy "quote_items_member_all" on public.quote_items
  for all to authenticated
  using (exists (select 1 from public.quotes q where q.id = quote_id and public.is_org_member(q.organization_id)))
  with check (exists (select 1 from public.quotes q where q.id = quote_id and public.is_org_member(q.organization_id)));

drop policy if exists "purchase_items_member_all" on public.purchase_items;
create policy "purchase_items_member_all" on public.purchase_items
  for all to authenticated
  using (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_org_member(p.organization_id)))
  with check (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_org_member(p.organization_id)));

drop policy if exists "purchase_payments_member_all" on public.purchase_payments;
create policy "purchase_payments_member_all" on public.purchase_payments
  for all to authenticated
  using (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_org_member(p.organization_id)))
  with check (exists (select 1 from public.purchases p where p.id = purchase_id and public.is_org_member(p.organization_id)));

drop policy if exists "stock_transfer_items_member_all" on public.stock_transfer_items;
create policy "stock_transfer_items_member_all" on public.stock_transfer_items
  for all to authenticated
  using (exists (select 1 from public.stock_transfers st where st.id = transfer_id and public.is_org_member(st.organization_id)))
  with check (exists (select 1 from public.stock_transfers st where st.id = transfer_id and public.is_org_member(st.organization_id)));

drop policy if exists "stock_adjustment_items_member_all" on public.stock_adjustment_items;
create policy "stock_adjustment_items_member_all" on public.stock_adjustment_items
  for all to authenticated
  using (exists (select 1 from public.stock_adjustments sa where sa.id = adjustment_id and public.is_org_member(sa.organization_id)))
  with check (exists (select 1 from public.stock_adjustments sa where sa.id = adjustment_id and public.is_org_member(sa.organization_id)));

drop policy if exists "mfg_inputs_member_all" on public.manufacturing_order_inputs;
create policy "mfg_inputs_member_all" on public.manufacturing_order_inputs
  for all to authenticated
  using (exists (select 1 from public.manufacturing_orders mo where mo.id = order_id and public.is_org_member(mo.organization_id)))
  with check (exists (select 1 from public.manufacturing_orders mo where mo.id = order_id and public.is_org_member(mo.organization_id)));

-- ============================================================================
-- 9. RPCs ATÓMICAS (COBRO POS + DESCUENTO DE STOCK + CAJA + CFDI)
-- ============================================================================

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
  p_due_date timestamptz,
  p_notes text,
  p_wants_invoice boolean,
  p_items jsonb,      -- [{productId, productName, quantity, unitPrice, unitCost}]
  p_payments jsonb    -- [{amount, method, registerName}]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id uuid;
  v_next_num integer;
  v_folio text;
  v_series_id uuid;
  v_serie text;
  v_series_next integer;
  v_item jsonb;
  v_pay jsonb;
  v_prod record;
  v_prev_qty numeric;
  v_new_qty numeric;
  v_invoice_id uuid;
  v_wallet_cfg jsonb;
begin
  if not public.is_org_member(p_org_id) then
    raise exception 'No autorizado para operar en esta organización';
  end if;

  -- 1. Obtener siguiente número de venta y folio de serie por sucursal
  select coalesce(max(number), 0) + 1 into v_next_num
  from public.sales where organization_id = p_org_id;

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
    organization_id, number, folio, branch_id, register_id, customer_id, customer_name,
    payment_status, delivery_status, delivery_method, delivery_address, channel,
    cashier_name, seller_name, payment_method, subtotal, discount, total, paid_amount,
    due_date, notes, history
  ) values (
    p_org_id, v_next_num, v_folio, p_branch_id, p_register_id, p_customer_id, coalesce(p_customer_name, 'Público en General'),
    p_payment_status, p_delivery_status, coalesce(p_delivery_method, 'retiro'), p_delivery_address, coalesce(p_channel, 'Punto de Venta'),
    p_cashier_name, p_seller_name, p_payment_method, p_subtotal, p_discount, p_total, p_paid_amount,
    p_due_date, p_notes,
    jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'date', now(),
      'user', p_cashier_name,
      'action', 'Venta Registrada',
      'kind', 'create'
    ))
  ) returning id into v_sale_id;

  -- 3. Insertar partidas y descontar stock si se entregó
  for v_item in select * from jsonb_array_elements(p_items) loop
    insert into public.sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost)
    values (
      v_sale_id,
      nullif(v_item->>'productId', '')::uuid,
      v_item->>'productName',
      (v_item->>'quantity')::numeric,
      (v_item->>'unitPrice')::numeric,
      coalesce((v_item->>'unitCost')::numeric, 0)
    );

    if p_delivery_status = 'entregada' and nullif(v_item->>'productId', '') is not null then
      select id, name, track_stock, type into v_prod
      from public.products
      where id = (v_item->>'productId')::uuid and organization_id = p_org_id;

      if v_prod.id is not null and v_prod.track_stock and v_prod.type <> 'servicio' then
        insert into public.branch_stock (organization_id, product_id, branch_id, quantity)
        values (p_org_id, v_prod.id, p_branch_id, 0)
        on conflict (product_id, branch_id) do nothing;

        select quantity into v_prev_qty
        from public.branch_stock
        where product_id = v_prod.id and branch_id = p_branch_id
        for update;

        v_new_qty := greatest(0, v_prev_qty - (v_item->>'quantity')::numeric);

        update public.branch_stock
        set quantity = v_new_qty, updated_at = now()
        where product_id = v_prod.id and branch_id = p_branch_id;

        insert into public.stock_movements (
          organization_id, product_id, product_name, branch_id, reference, reference_type,
          previous_stock, type, quantity, new_stock, user_id, user_name
        ) values (
          p_org_id, v_prod.id, v_prod.name, p_branch_id, 'Entrega de Venta #' || v_next_num::text, 'venta',
          v_prev_qty, 'salida', -((v_item->>'quantity')::numeric), v_new_qty, (select auth.uid()), p_cashier_name
        );
      end if;
    end if;
  end loop;

  -- 4. Insertar pagos y movimientos de dinero
  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if (v_pay->>'amount')::numeric > 0 then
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

  -- 5. Acumular monedero si aplica
  select wallet_config into v_wallet_cfg from public.organizations where id = p_org_id;
  if p_customer_id is not null and p_paid_amount > 0 and coalesce((v_wallet_cfg->>'enabled')::boolean, false) then
    update public.customers
    set wallet_balance = round(wallet_balance + (p_paid_amount * coalesce((v_wallet_cfg->>'cashbackPercent')::numeric, 1) / 100.0), 2)
    where id = p_customer_id and organization_id = p_org_id and wallet_enabled = true;
  end if;

  -- 6. Emitir factura CFDI si se solicitó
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
    'saleNumber', v_next_num,
    'folio', v_folio,
    'invoiceId', v_invoice_id
  );
end;
$$;

-- RPC Pública segura para pedidos desde /tienda (sin exponer INSERT en sales)
create or replace function public.rpc_create_public_order(
  p_org_slug text,
  p_buyer_name text,
  p_buyer_phone text,
  p_buyer_email text,
  p_delivery_method text,
  p_payment_method text,
  p_items jsonb -- [{productId, quantity}]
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
  v_next_num integer;
  v_total numeric := 0;
  v_item jsonb;
  v_prod record;
  v_price numeric;
begin
  select * into v_org from public.organizations where slug = p_org_slug limit 1;
  if v_org.id is null or not coalesce((v_org.catalog_config->>'enabled')::boolean, false) then
    raise exception 'Catálogo no disponible';
  end if;

  select id into v_branch_id from public.branches
  where organization_id = v_org.id order by is_default desc, created_at asc limit 1;

  select coalesce(max(number), 0) + 1 into v_next_num from public.sales where organization_id = v_org.id;

  insert into public.sales (
    organization_id, number, branch_id, customer_name, payment_status, delivery_status,
    delivery_method, channel, cashier_name, payment_method, subtotal, discount, total, paid_amount, notes
  ) values (
    v_org.id, v_next_num, v_branch_id, p_buyer_name, 'impaga', 'no_entregada',
    case when p_delivery_method ilike '%retiro%' then 'retiro' else 'envio' end,
    'Catálogo en Línea', 'Catálogo en Línea', p_payment_method, 0, 0, 0, 0,
    'Entrega: ' || p_delivery_method || ' · Tel: +52 ' || p_buyer_phone || coalesce(' · ' || nullif(p_buyer_email, ''), '')
  ) returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select p.id, p.name, p.cost into v_prod
    from public.products p
    where p.id = (v_item->>'productId')::uuid and p.organization_id = v_org.id and p.show_in_catalog = true;

    if v_prod.id is not null then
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

  return jsonb_build_object('saleId', v_sale_id, 'orderNumber', v_next_num, 'total', v_total);
end;
$$;

grant execute on function public.rpc_create_public_order to anon, authenticated;

-- ============================================================================
-- 10. REALTIME (SINCRONIZACIÓN EN VIVO ENTRE CAJAS Y DISPOSITIVOS)
-- ============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.products,
      public.branch_stock,
      public.sales,
      public.money_movements,
      public.cash_cuts,
      public.customers;
  end if;
exception when duplicate_object then
  null;
end $$;

-- ============================================================================
-- 11. SEED ORGANIZACIÓN BASE + ADMIN DANIEL (wezzertop@gmail.com)
-- ============================================================================

-- Organización principal pre-creada con sucursales, cajas, listas y métodos de pago
do $$
declare
  v_org_id uuid := '11111111-1111-1111-1111-111111111111';
  v_pl_pub uuid;
  v_pl_may uuid;
  v_br_centro uuid;
  v_br_norte uuid;
  v_br_bodega uuid;
  v_admin_uid uuid;
begin
  insert into public.organizations (id, name, slug, email, phone, active_industry)
  values (v_org_id, 'Mi Tienda Principal', 'mi-tienda-principal', 'wezzertop@gmail.com', '+52 55 5660 9283', 'abarrotes')
  on conflict (id) do nothing;

  -- Listas de precios
  insert into public.price_lists (organization_id, name, is_default)
  values (v_org_id, 'Público', true)
  on conflict (organization_id, name) do update set is_default = true
  returning id into v_pl_pub;

  insert into public.price_lists (organization_id, name, is_default)
  values (v_org_id, 'Mayoreo (6+)', false)
  on conflict (organization_id, name) do nothing;

  -- Sucursales
  insert into public.branches (organization_id, name, is_default, default_price_list_id, street, ext_number, postal_code)
  values (v_org_id, 'Sucursal Centro', true, v_pl_pub, 'Av. Reforma', '250', '06600')
  on conflict (organization_id, name) do update set is_default = true
  returning id into v_br_centro;

  insert into public.branches (organization_id, name, is_default, default_price_list_id, street, ext_number, postal_code)
  values (v_org_id, 'Sucursal Norte', false, v_pl_pub, '5 de Mayo', '14', '54800')
  on conflict (organization_id, name) do update set name = excluded.name
  returning id into v_br_norte;

  insert into public.branches (organization_id, name, is_default, default_price_list_id, street, ext_number, postal_code)
  values (v_org_id, 'Bodega General', false, v_pl_pub, 'Calz. Vallejo', '820', '02300')
  on conflict (organization_id, name) do update set name = excluded.name
  returning id into v_br_bodega;

  -- Cajas principales
  insert into public.cash_registers (organization_id, branch_id, name, is_default) values
    (v_org_id, v_br_centro, 'Caja Principal', true),
    (v_org_id, v_br_norte, 'Caja Principal', true),
    (v_org_id, v_br_bodega, 'Caja Principal', true)
  on conflict (branch_id, name) do nothing;

  -- Numeración de ventas
  if not exists (select 1 from public.sale_numbering_series where organization_id = v_org_id) then
    insert into public.sale_numbering_series (organization_id, branch_id, name, serie, next_number, is_default) values
      (v_org_id, v_br_centro, 'Principal', '', 1, true),
      (v_org_id, v_br_norte, 'Principal', 'N', 1, true),
      (v_org_id, v_br_bodega, 'Principal', 'B', 1, true);
  end if;

  -- Métodos de pago estándar SAT
  insert into public.payment_methods (organization_id, name, sat_form, allowed_usage, enabled, is_system) values
    (v_org_id, 'Efectivo', 'Efectivo', 'ambas', true, true),
    (v_org_id, 'A Crédito', 'Por definir', 'cobrar', true, true),
    (v_org_id, 'Tarjeta de Débito', 'Tarjeta de Débito', 'cobrar', true, false),
    (v_org_id, 'Tarjeta de Crédito', 'Tarjeta de Crédito', 'cobrar', true, false),
    (v_org_id, 'Transferencia', 'Transferencia', 'ambas', true, false),
    (v_org_id, 'Cheque', 'Cheque', 'cobrar', false, false)
  on conflict (organization_id, name) do nothing;

  -- Si wezzertop@gmail.com YA existe en auth.users, vincularlo de inmediato como Admin/Propietario
  select id into v_admin_uid from auth.users where lower(email) = 'wezzertop@gmail.com' limit 1;
  if v_admin_uid is not null then
    insert into public.profiles (id, email, first_name, last_name, is_super_admin)
    values (v_admin_uid, 'wezzertop@gmail.com', 'Daniel', '', true)
    on conflict (id) do update
      set first_name = 'Daniel', is_super_admin = true;

    insert into public.organization_members (organization_id, user_id, role, is_seller, active)
    values (v_org_id, v_admin_uid, 'propietario', true, true)
    on conflict (organization_id, user_id) do update
      set role = 'propietario', active = true;
  end if;
end $$;

-- ============================================================================
-- 12. TRIGGER AUTOMÁTICO EN AUTH.USERS (ONBOARDING + ADMIN DANIEL)
-- ============================================================================
-- Cuando te registres en Supabase Auth con wezzertop@gmail.com (Email o Google),
-- este trigger te asigna automáticamente Nombre = Daniel, is_super_admin = true
-- y Propietario de la organización principal. Cualquier otro usuario nuevo recibe
-- su propia organización limpia lista para operar.

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean := lower(new.email) = 'wezzertop@gmail.com';
  v_first_name text;
  v_last_name text;
  v_biz_name text;
  v_org_id uuid;
  v_pl_id uuid;
  v_br_id uuid;
begin
  v_first_name := case
    when v_is_admin then 'Daniel'
    else coalesce(nullif(new.raw_user_meta_data->>'first_name', ''), split_part(coalesce(new.raw_user_meta_data->>'full_name', new.email), ' ', 1), 'Usuario')
  end;
  v_last_name := coalesce(nullif(new.raw_user_meta_data->>'last_name', ''), '');

  insert into public.profiles (id, email, first_name, last_name, is_super_admin)
  values (new.id, lower(new.email), v_first_name, v_last_name, v_is_admin)
  on conflict (id) do update
    set first_name = excluded.first_name,
        is_super_admin = public.profiles.is_super_admin or excluded.is_super_admin;

  if v_is_admin then
    -- Vincular a Daniel como Propietario de la organización principal
    insert into public.organization_members (organization_id, user_id, role, is_seller, active)
    values ('11111111-1111-1111-1111-111111111111', new.id, 'propietario', true, true)
    on conflict (organization_id, user_id) do update set role = 'propietario', active = true;
  else
    -- Crear organización propia para cada cliente SaaS nuevo
    v_biz_name := coalesce(nullif(new.raw_user_meta_data->>'business_name', ''), 'Mi Negocio');
    insert into public.organizations (name, slug, email)
    values (v_biz_name, 'tienda-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10), lower(new.email))
    returning id into v_org_id;

    insert into public.organization_members (organization_id, user_id, role, is_seller, active)
    values (v_org_id, new.id, 'propietario', true, true);

    insert into public.price_lists (organization_id, name, is_default)
    values (v_org_id, 'Público', true) returning id into v_pl_id;

    insert into public.branches (organization_id, name, is_default, default_price_list_id)
    values (v_org_id, 'Sucursal Principal', true, v_pl_id) returning id into v_br_id;

    insert into public.cash_registers (organization_id, branch_id, name, is_default)
    values (v_org_id, v_br_id, 'Caja Principal', true);

    insert into public.sale_numbering_series (organization_id, branch_id, name, serie, next_number, is_default)
    values (v_org_id, v_br_id, 'Principal', '', 1, true);

    insert into public.payment_methods (organization_id, name, sat_form, allowed_usage, enabled, is_system) values
      (v_org_id, 'Efectivo', 'Efectivo', 'ambas', true, true),
      (v_org_id, 'A Crédito', 'Por definir', 'cobrar', true, true),
      (v_org_id, 'Tarjeta de Débito', 'Tarjeta de Débito', 'cobrar', true, false),
      (v_org_id, 'Tarjeta de Crédito', 'Tarjeta de Crédito', 'cobrar', true, false),
      (v_org_id, 'Transferencia', 'Transferencia', 'ambas', true, false);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
