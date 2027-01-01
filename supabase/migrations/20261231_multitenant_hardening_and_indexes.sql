-- ============================================================================
-- PuntualPOS — Multi-tenant Security Hardening & Performance FK Indexes
-- Applied to Supabase project pqjwvsdtdwidnojhuzej via MCP migrations:
--   1) multitenant_function_hardening
--   2) multitenant_rls_policy_hardening
--   3) multitenant_performance_fk_indexes
-- ============================================================================

-- 0. Ensure product_prices.updated_at exists (required by rpc_upsert_product_full)
ALTER TABLE public.product_prices
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- 1. Fix mutable search_path on utility/trigger functions
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.bump_row_version() SET search_path = public;
ALTER FUNCTION public.storage_folder_org_id(text) SET search_path = public, storage;

-- 2. Lock down EXECUTE privileges on internal triggers & helper SECURITY DEFINER functions
REVOKE ALL ON FUNCTION public._log_admin_action(text, uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_default_tenant_subscription() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.next_org_counter(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_profile_super_admin_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rpc_cleanup_old_idempotency_keys() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_initial_system_admin() FROM PUBLIC, anon, authenticated;

-- 3. Restrict RLS helper functions to authenticated only
REVOKE ALL ON FUNCTION public.has_org_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_org_permission(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.is_org_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_admin(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_org_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- 4. Restrict all authenticated & super-admin RPCs to authenticated role only
REVOKE ALL ON FUNCTION public.rpc_adjust_stock(uuid, uuid, jsonb, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_adjust_stock(uuid, uuid, jsonb, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_list_audit_logs(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_list_audit_logs(uuid, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_list_error_reports(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_list_error_reports(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_list_tenants(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_list_tenants(text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_list_tickets(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_list_tickets(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_reply_ticket(uuid, text, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_reply_ticket(uuid, text, boolean, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_update_error_report(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_error_report(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_update_ticket(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_ticket(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_admin_upsert_subscription(uuid, text, text, text, numeric, date, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_admin_upsert_subscription(uuid, text, text, text, numeric, date, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_cancel_or_return_sale(uuid, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_or_return_sale(uuid, uuid, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_close_cash_shift(uuid, uuid, text, text, numeric, numeric, numeric, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_close_cash_shift(uuid, uuid, text, text, numeric, numeric, numeric, text, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_complete_pos_sale(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_complete_pos_sale(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_complete_pos_sale_v2(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb, text, uuid, boolean, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_complete_pos_sale_v2(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, text, text, numeric, numeric, numeric, numeric, timestamptz, text, boolean, jsonb, jsonb, text, uuid, boolean, jsonb, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_create_cash_cut(uuid, uuid, text, text, numeric, numeric, numeric, numeric, numeric, numeric, text, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_create_cash_cut(uuid, uuid, text, text, numeric, numeric, numeric, numeric, numeric, numeric, text, jsonb, text, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_deliver_sale_order(uuid, uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_deliver_sale_order(uuid, uuid, boolean, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_emit_invoice(uuid, uuid, uuid, text, text, text, uuid[], text, text, text, numeric, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_emit_invoice(uuid, uuid, uuid, text, text, text, uuid[], text, text, text, numeric, text, text, text, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_force_close_cash_shift(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_force_close_cash_shift(uuid, uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_heartbeat_cash_shift(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_heartbeat_cash_shift(uuid, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_open_cash_shift(uuid, uuid, text, text, numeric, text, text, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_open_cash_shift(uuid, uuid, text, text, numeric, text, text, uuid, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_patch_organization_config(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_patch_organization_config(uuid, text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_register_sale_payment(uuid, uuid, numeric, text, text, text, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_register_sale_payment(uuid, uuid, numeric, text, text, text, boolean, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_set_member_pin(uuid, uuid, text, boolean, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_set_member_pin(uuid, uuid, text, boolean, numeric) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_tenant_create_ticket(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_tenant_create_ticket(uuid, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_upsert_product_full(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_upsert_product_full(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, boolean, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_verify_security_pin(uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_security_pin(uuid, text, text, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_verify_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_verify_super_admin() TO authenticated;

-- 5. Explicitly scope the 6 public storefront / client portal RPCs
REVOKE ALL ON FUNCTION public.rpc_get_public_catalog(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_get_public_catalog(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_create_public_order(text, text, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_create_public_order(text, text, text, text, text, text, jsonb) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_create_public_order_v2(text, text, text, text, text, text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_create_public_order_v2(text, text, text, text, text, text, jsonb, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_public_store_lookup_customer(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_public_store_lookup_customer(text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_get_client_portal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_get_client_portal(uuid) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_notify_portal_payment(uuid, numeric, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_notify_portal_payment(uuid, numeric, text, text) TO anon, authenticated;

-- 6. RLS Policy Hardening (idempotente)
DROP POLICY IF EXISTS categories_public_read ON public.categories;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_update_own'
  ) THEN
    ALTER POLICY profiles_update_own ON public.profiles
      USING (id = (SELECT auth.uid()))
      WITH CHECK (id = (SELECT auth.uid()));
  END IF;
END $$;

-- 7. Covering indexes for all 55 unindexed foreign keys
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor_user_id ON public.admin_audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_bank_statements_account_id ON public.bank_statements (account_id);
CREATE INDEX IF NOT EXISTS idx_bank_statements_linked_movement_id ON public.bank_statements (linked_movement_id);
CREATE INDEX IF NOT EXISTS idx_branch_stock_branch_id ON public.branch_stock (branch_id);
CREATE INDEX IF NOT EXISTS idx_branches_default_price_list_id ON public.branches (default_price_list_id);
CREATE INDEX IF NOT EXISTS idx_cash_cuts_branch_id ON public.cash_cuts (branch_id);
CREATE INDEX IF NOT EXISTS idx_cash_cuts_register_id ON public.cash_cuts (register_id);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_branch_id ON public.cash_register_sessions (branch_id);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_cash_cut_id ON public.cash_register_sessions (cash_cut_id);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_closed_by_user_id ON public.cash_register_sessions (closed_by_user_id);
CREATE INDEX IF NOT EXISTS idx_cash_register_sessions_opened_by_user_id ON public.cash_register_sessions (opened_by_user_id);
CREATE INDEX IF NOT EXISTS idx_customers_price_list_id ON public.customers (price_list_id);
CREATE INDEX IF NOT EXISTS idx_invoices_branch_id ON public.invoices (branch_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON public.invoices (customer_id);
CREATE INDEX IF NOT EXISTS idx_manufacturing_order_inputs_product_id ON public.manufacturing_order_inputs (product_id);
CREATE INDEX IF NOT EXISTS idx_manufacturing_orders_branch_id ON public.manufacturing_orders (branch_id);
CREATE INDEX IF NOT EXISTS idx_manufacturing_orders_product_id ON public.manufacturing_orders (product_id);
CREATE INDEX IF NOT EXISTS idx_money_movements_branch_id ON public.money_movements (branch_id);
CREATE INDEX IF NOT EXISTS idx_money_movements_cut_id ON public.money_movements (cut_id);
CREATE INDEX IF NOT EXISTS idx_money_movements_purchase_id ON public.money_movements (purchase_id);
CREATE INDEX IF NOT EXISTS idx_money_movements_register_id ON public.money_movements (register_id);
CREATE INDEX IF NOT EXISTS idx_money_movements_shift_id ON public.money_movements (shift_id);
CREATE INDEX IF NOT EXISTS idx_payment_methods_bank_account_id ON public.payment_methods (bank_account_id);
CREATE INDEX IF NOT EXISTS idx_product_lots_branch_id ON public.product_lots (branch_id);
CREATE INDEX IF NOT EXISTS idx_product_prices_price_list_id ON public.product_prices (price_list_id);
CREATE INDEX IF NOT EXISTS idx_product_recipes_component_product_id ON public.product_recipes (component_product_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_product_id ON public.purchase_items (product_id);
CREATE INDEX IF NOT EXISTS idx_purchases_branch_id ON public.purchases (branch_id);
CREATE INDEX IF NOT EXISTS idx_purchases_supplier_id ON public.purchases (supplier_id);
CREATE INDEX IF NOT EXISTS idx_quote_items_product_id ON public.quote_items (product_id);
CREATE INDEX IF NOT EXISTS idx_quotes_branch_id ON public.quotes (branch_id);
CREATE INDEX IF NOT EXISTS idx_quotes_converted_sale_id ON public.quotes (converted_sale_id);
CREATE INDEX IF NOT EXISTS idx_quotes_customer_id ON public.quotes (customer_id);
CREATE INDEX IF NOT EXISTS idx_sale_numbering_series_branch_id ON public.sale_numbering_series (branch_id);
CREATE INDEX IF NOT EXISTS idx_sales_branch_id ON public.sales (branch_id);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_id ON public.sales (invoice_id);
CREATE INDEX IF NOT EXISTS idx_sales_register_id ON public.sales (register_id);
CREATE INDEX IF NOT EXISTS idx_sales_shift_id ON public.sales (shift_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_actor_user_id ON public.security_audit_logs (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_authorized_by_user_id ON public.security_audit_logs (authorized_by_user_id);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_shift_id ON public.security_audit_logs (shift_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_product_id ON public.stock_adjustment_items (product_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_branch_id ON public.stock_adjustments (branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_branch_id ON public.stock_movements (branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON public.stock_movements (product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_user_id ON public.stock_movements (user_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_product_id ON public.stock_transfer_items (product_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_destination_branch_id ON public.stock_transfers (destination_branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_origin_branch_id ON public.stock_transfers (origin_branch_id);
CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_author_user_id ON public.support_ticket_messages (author_user_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_assigned_admin_id ON public.support_tickets (assigned_admin_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_created_by_user_id ON public.support_tickets (created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_error_reports_reported_by_user_id ON public.tenant_error_reports (reported_by_user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_error_reports_resolved_by ON public.tenant_error_reports (resolved_by);
CREATE INDEX IF NOT EXISTS idx_tenant_subscriptions_updated_by ON public.tenant_subscriptions (updated_by);
