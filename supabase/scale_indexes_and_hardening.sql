-- ============================================================================
-- PuntualPOS — Índices de Alto Rendimiento Multi-Tenant (30–40+ Negocios en Paralelo)
-- Ejecutar en Supabase -> SQL Editor (100% idempotente, no borra ni bloquea datos).
--
-- Elimina Full Table Scans en tablas hijas, filtros por organization_id,
-- cortes de caja abiertos, cancelaciones de ventas y consultas de catálogo.
-- ============================================================================

-- 0. Índice parcial ultra-rápido para is_org_member() / has_org_permission() en RLS
create index if not exists idx_org_members_org_user_active
  on public.organization_members(organization_id, user_id)
  where active = true;

-- 1. Tablas hijas (evita Full Table Scans en .in('parent_id', ids) y RLS EXISTS)
create index if not exists idx_sale_items_sale_id on public.sale_items(sale_id);
create index if not exists idx_sale_items_product_id on public.sale_items(product_id);
create index if not exists idx_sale_payments_sale_id on public.sale_payments(sale_id);
create index if not exists idx_quote_items_quote_id on public.quote_items(quote_id);
create index if not exists idx_purchase_items_purchase_id on public.purchase_items(purchase_id);
create index if not exists idx_purchase_payments_purchase_id on public.purchase_payments(purchase_id);
create index if not exists idx_transfer_items_transfer_id on public.stock_transfer_items(transfer_id);
create index if not exists idx_adjustment_items_adjustment_id on public.stock_adjustment_items(adjustment_id);
create index if not exists idx_mfg_inputs_order_id on public.manufacturing_order_inputs(order_id);

-- 2. Índices por organization_id en catálogos y configuración
create index if not exists idx_branches_org on public.branches(organization_id);
create index if not exists idx_warehouses_org on public.warehouses(organization_id);
create index if not exists idx_cash_registers_org_branch on public.cash_registers(organization_id, branch_id);
create index if not exists idx_sale_numbering_org_branch on public.sale_numbering_series(organization_id, branch_id);
create index if not exists idx_price_lists_org on public.price_lists(organization_id);
create index if not exists idx_standalone_sellers_org on public.standalone_sellers(organization_id);
create index if not exists idx_categories_org on public.categories(organization_id);
create index if not exists idx_brands_org on public.brands(organization_id);
create index if not exists idx_units_org on public.units(organization_id);
create index if not exists idx_suppliers_org on public.suppliers(organization_id);
create index if not exists idx_promotions_org_status on public.promotions(organization_id, status);
create index if not exists idx_bank_accounts_org on public.bank_accounts(organization_id);
create index if not exists idx_payment_methods_org on public.payment_methods(organization_id);
create index if not exists idx_bank_statements_org_date on public.bank_statements(organization_id, date desc);

-- 3. Índices compuestos críticos para operación en paralelo (POS, Stock, Caja, Facturas)
create index if not exists idx_product_prices_org_product on public.product_prices(organization_id, product_id);
create index if not exists idx_product_recipes_org_product on public.product_recipes(organization_id, product_id, kind);
create index if not exists idx_products_org_catalog on public.products(organization_id, show_in_catalog) where show_in_catalog = true;
create index if not exists idx_sales_org_invoice on public.sales(organization_id, invoice_id) where invoice_id is not null;
create index if not exists idx_quotes_org_date on public.quotes(organization_id, created_at desc);
create index if not exists idx_stock_transfers_org_date on public.stock_transfers(organization_id, created_at desc);
create index if not exists idx_stock_adjustments_org_date on public.stock_adjustments(organization_id, created_at desc);
create index if not exists idx_mfg_orders_org_date on public.manufacturing_orders(organization_id, created_at desc);
create index if not exists idx_cash_cuts_org_date on public.cash_cuts(organization_id, created_at desc);

-- 4. Índices parciales ultra-rápidos para Caja Abierta y Cancelaciones
create index if not exists idx_money_movements_open_register
  on public.money_movements(organization_id, branch_id, register_name)
  where cut_id is null;

create index if not exists idx_money_movements_sale_id
  on public.money_movements(sale_id)
  where sale_id is not null;

-- 5. Estadísticas actualizadas para el optimizador de PostgreSQL
analyze public.organizations;
analyze public.organization_members;
analyze public.products;
analyze public.branch_stock;
analyze public.sales;
analyze public.sale_items;
analyze public.sale_payments;
analyze public.money_movements;
analyze public.cash_cuts;
analyze public.invoices;
analyze public.customers;
