import { supabase } from './supabase';

export type SubscriptionPlan = 'trial' | 'emprendedor' | 'crecimiento' | 'empresarial' | 'personalizado';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled';
export type BillingCycle = 'mensual' | 'anual';

export type TicketCategory =
  | 'soporte_tecnico'
  | 'facturacion_cfdi'
  | 'sugerencia'
  | 'error_sistema'
  | 'suscripcion'
  | 'otro';

export type TicketPriority = 'baja' | 'media' | 'alta' | 'critica';
export type TicketStatus = 'abierto' | 'en_progreso' | 'esperando_cliente' | 'resuelto' | 'cerrado';

export type ErrorSource = 'error_boundary' | 'sync_engine' | 'pos' | 'cfdi' | 'manual';
export type ErrorSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ErrorReportStatus = 'nuevo' | 'investigando' | 'resuelto' | 'ignorado';

export interface SuperAdminVerification {
  isSuperAdmin: boolean;
  role: string | null;
  email: string | null;
  verifiedAt: string | null;
}

export interface AdminTenantSummary {
  tenant_id: string;
  name: string;
  slug: string;
  email: string;
  phone: string;
  active_industry: string;
  created_at: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  billing_cycle: BillingCycle;
  monthly_price_mxn: number;
  cutoff_date: string | null;
  rfc: string;
  tax_regime: string;
  billing_notes: string;
  subscription_updated_at: string | null;
  active_members_count: number;
  branches_count: number;
  open_tickets_count: number;
  open_errors_count: number;
}

export interface SupportTicketMessage {
  id: string;
  ticket_id: string;
  tenant_id: string;
  author_user_id: string | null;
  author_name: string;
  author_role: 'tenant_user' | 'super_admin';
  body: string;
  visible_to_client: boolean;
  created_at: string;
}

export interface AdminSupportTicket {
  id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_email: string;
  created_by_user_id: string | null;
  created_by_email: string;
  created_by_name: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  last_message_at: string;
  created_at: string;
  updated_at: string;
  messages: SupportTicketMessage[];
}

export interface AdminErrorReport {
  id: string;
  tenant_id: string;
  tenant_name: string;
  reported_by_email: string;
  source: ErrorSource;
  severity: ErrorSeverity;
  status: ErrorReportStatus;
  route: string;
  error_message: string;
  stack_trace: string | null;
  metadata: Record<string, unknown>;
  resolution_notes: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  actor_user_id: string;
  actor_email: string;
  action: string;
  target_tenant_id: string | null;
  target_tenant_name: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

/**
 * Verifica el rol de Super-Admin exclusivamente en el servidor (PostgreSQL RPC
 * vinculada a auth.uid() y tabla system_admins). Nunca confía en el correo en cliente.
 */
export async function verifySuperAdminRole(): Promise<SuperAdminVerification> {
  if (!supabase) {
    return { isSuperAdmin: false, role: null, email: null, verifiedAt: null };
  }
  const { data, error } = await supabase.rpc('rpc_verify_super_admin');
  if (error || !data || typeof data !== 'object') {
    return { isSuperAdmin: false, role: null, email: null, verifiedAt: null };
  }
  const payload = data as Partial<SuperAdminVerification>;
  return {
    isSuperAdmin: payload.isSuperAdmin === true,
    role: typeof payload.role === 'string' ? payload.role : null,
    email: typeof payload.email === 'string' ? payload.email : null,
    verifiedAt: typeof payload.verifiedAt === 'string' ? payload.verifiedAt : null,
  };
}

export async function listAdminTenants(search = '', status = 'all'): Promise<AdminTenantSummary[]> {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_list_tenants', {
    p_search: search,
    p_status: status,
  });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as AdminTenantSummary[]) : [];
}

export async function upsertTenantSubscription(params: {
  tenantId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
  monthlyPriceMxn: number;
  cutoffDate: string | null;
  rfc: string;
  taxRegime: string;
  billingNotes: string;
}) {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_upsert_subscription', {
    p_tenant_id: params.tenantId,
    p_plan: params.plan,
    p_status: params.status,
    p_billing_cycle: params.billingCycle,
    p_monthly_price_mxn: params.monthlyPriceMxn,
    p_cutoff_date: params.cutoffDate || null,
    p_rfc: params.rfc,
    p_tax_regime: params.taxRegime,
    p_billing_notes: params.billingNotes,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function listAdminTickets(params?: {
  tenantId?: string | null;
  status?: string;
  search?: string;
}): Promise<AdminSupportTicket[]> {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_list_tickets', {
    p_tenant_id: params?.tenantId ?? null,
    p_status: params?.status ?? 'all',
    p_search: params?.search ?? '',
  });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as AdminSupportTicket[]) : [];
}

export async function replyAdminTicket(params: {
  ticketId: string;
  body: string;
  visibleToClient: boolean;
  newStatus?: TicketStatus | null;
}): Promise<SupportTicketMessage> {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_reply_ticket', {
    p_ticket_id: params.ticketId,
    p_body: params.body,
    p_visible_to_client: params.visibleToClient,
    p_new_status: params.newStatus ?? null,
  });
  if (error) throw new Error(error.message);
  return data as SupportTicketMessage;
}

export async function updateAdminTicket(params: {
  ticketId: string;
  status: TicketStatus;
  priority: TicketPriority;
}) {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_update_ticket', {
    p_ticket_id: params.ticketId,
    p_status: params.status,
    p_priority: params.priority,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function listAdminErrorReports(params?: {
  tenantId?: string | null;
  status?: string;
}): Promise<AdminErrorReport[]> {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_list_error_reports', {
    p_tenant_id: params?.tenantId ?? null,
    p_status: params?.status ?? 'all',
  });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as AdminErrorReport[]) : [];
}

export async function updateAdminErrorReport(params: {
  reportId: string;
  status: ErrorReportStatus;
  resolutionNotes: string;
}) {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_update_error_report', {
    p_report_id: params.reportId,
    p_status: params.status,
    p_resolution_notes: params.resolutionNotes,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function listAdminAuditLogs(params?: {
  tenantId?: string | null;
  limit?: number;
}): Promise<AdminAuditLog[]> {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_admin_list_audit_logs', {
    p_tenant_id: params?.tenantId ?? null,
    p_limit: params?.limit ?? 100,
  });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as AdminAuditLog[]) : [];
}

/* ------------------------------------------------------------------ */
/* Operaciones de cliente (estrictamente aisladas al propio tenant_id) */
/* ------------------------------------------------------------------ */

export interface TenantTicketWithMessages {
  id: string;
  tenant_id: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  last_message_at: string;
  created_at: string;
  messages: SupportTicketMessage[];
}

export async function listMyTenantTickets(tenantId: string): Promise<TenantTicketWithMessages[]> {
  if (!supabase) return [];
  const { data: tickets, error } = await supabase
    .from('support_tickets')
    .select('id, tenant_id, subject, category, priority, status, last_message_at, created_at')
    .eq('tenant_id', tenantId)
    .order('last_message_at', { ascending: false });

  if (error) throw new Error(error.message);
  const typedTickets = (tickets ?? []) as Omit<TenantTicketWithMessages, 'messages'>[];
  if (typedTickets.length === 0) return [];

  const ticketIds = typedTickets.map((t) => t.id);
  const { data: msgs, error: msgErr } = await supabase
    .from('support_ticket_messages')
    .select('id, ticket_id, tenant_id, author_user_id, author_name, author_role, body, visible_to_client, created_at')
    .in('ticket_id', ticketIds)
    .eq('visible_to_client', true)
    .order('created_at', { ascending: true });

  if (msgErr) throw new Error(msgErr.message);

  const byTicket = new Map<string, SupportTicketMessage[]>();
  for (const m of (msgs ?? []) as SupportTicketMessage[]) {
    const arr = byTicket.get(m.ticket_id) ?? [];
    arr.push(m);
    byTicket.set(m.ticket_id, arr);
  }

  return typedTickets.map((t) => ({
    ...t,
    messages: byTicket.get(t.id) ?? [],
  }));
}

export async function createTenantTicket(params: {
  tenantId: string;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  message: string;
}) {
  if (!supabase) throw new Error('Supabase no configurado.');
  const { data, error } = await supabase.rpc('rpc_tenant_create_ticket', {
    p_tenant_id: params.tenantId,
    p_subject: params.subject,
    p_category: params.category,
    p_priority: params.priority,
    p_message: params.message,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function replyTenantTicket(params: {
  ticketId: string;
  tenantId: string;
  userId: string;
  authorName: string;
  body: string;
}) {
  if (!supabase) throw new Error('Supabase no configurado.');
  // Intentar RPC segura que actualiza last_message_at y reabre tickets esperando_cliente
  const rpcRes = await supabase.rpc('rpc_tenant_reply_ticket', {
    p_ticket_id: params.ticketId,
    p_message: params.body.trim(),
    p_sender_name: params.authorName,
  });
  if (!rpcRes.error && rpcRes.data) {
    return {
      id: (rpcRes.data as { messageId?: string }).messageId || `msg-${Date.now()}`,
      ticket_id: params.ticketId,
      tenant_id: params.tenantId,
      author_user_id: params.userId,
      author_name: params.authorName,
      author_role: 'tenant_user',
      body: params.body.trim(),
      visible_to_client: true,
      created_at: new Date().toISOString(),
    } as SupportTicketMessage;
  }
  // Fallback si la migración RPC aún no se aplicó
  const { data, error } = await supabase
    .from('support_ticket_messages')
    .insert({
      ticket_id: params.ticketId,
      tenant_id: params.tenantId,
      author_user_id: params.userId,
      author_name: params.authorName,
      author_role: 'tenant_user',
      body: params.body.trim(),
      visible_to_client: true,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as SupportTicketMessage;
}

export async function reportTenantError(params: {
  tenantId: string;
  userId?: string | null;
  userEmail?: string;
  source: ErrorSource;
  severity?: ErrorSeverity;
  route?: string;
  errorMessage: string;
  stackTrace?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (!supabase || !params.tenantId) return;
  try {
    await supabase.from('tenant_error_reports').insert({
      tenant_id: params.tenantId,
      reported_by_user_id: params.userId ?? null,
      reported_by_email: params.userEmail ?? '',
      source: params.source,
      severity: params.severity ?? 'high',
      status: 'nuevo',
      route: params.route ?? (typeof window !== 'undefined' ? window.location.pathname : ''),
      error_message: params.errorMessage.slice(0, 2000),
      stack_trace: params.stackTrace ? params.stackTrace.slice(0, 8000) : null,
      metadata: params.metadata ?? {},
    });
  } catch {
    // Nunca romper la app si falla el reporte de error
  }
}
