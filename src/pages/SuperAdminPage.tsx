import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../data/authStore';
import {
  listAdminAuditLogs,
  listAdminErrorReports,
  listAdminTenants,
  listAdminTickets,
  replyAdminTicket,
  updateAdminErrorReport,
  updateAdminTicket,
  upsertTenantSubscription,
  type AdminAuditLog,
  type AdminErrorReport,
  type AdminSupportTicket,
  type AdminTenantSummary,
  type BillingCycle,
  type ErrorReportStatus,
  type SubscriptionPlan,
  type SubscriptionStatus,
  type TicketPriority,
  type TicketStatus,
} from '../lib/superAdminApi';

type AdminTab = 'tenants' | 'tickets' | 'errors' | 'audit';

const SUB_STATUS_META: Record<SubscriptionStatus, { label: string; cls: string }> = {
  trialing: { label: 'Prueba', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  active: { label: 'Activa', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  past_due: { label: 'Pago vencido', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  suspended: { label: 'Suspendida', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  cancelled: { label: 'Cancelada', cls: 'bg-carbon-100 text-carbon-600 ring-carbon-200' },
};

const TICKET_STATUS_META: Record<TicketStatus, { label: string; cls: string }> = {
  abierto: { label: 'Abierto', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  en_progreso: { label: 'En progreso', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  esperando_cliente: { label: 'Esperando cliente', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  resuelto: { label: 'Resuelto', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  cerrado: { label: 'Cerrado', cls: 'bg-carbon-100 text-carbon-600 ring-carbon-200' },
};

const PRIORITY_META: Record<TicketPriority, { label: string; cls: string }> = {
  baja: { label: 'Baja', cls: 'bg-carbon-100 text-carbon-600' },
  media: { label: 'Media', cls: 'bg-sky-50 text-sky-700' },
  alta: { label: 'Alta', cls: 'bg-amber-50 text-amber-700' },
  critica: { label: 'Crítica', cls: 'bg-rose-100 text-rose-700' },
};

const ERROR_STATUS_META: Record<ErrorReportStatus, { label: string; cls: string }> = {
  nuevo: { label: 'Nuevo', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  investigando: { label: 'Investigando', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  resuelto: { label: 'Resuelto', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  ignorado: { label: 'Ignorado', cls: 'bg-carbon-100 text-carbon-600 ring-carbon-200' },
};

const TAX_REGIMES = [
  '626 - Régimen Simplificado de Confianza (RESICO)',
  '612 - Personas Físicas con Actividades Empresariales y Profesionales',
  '601 - General de Ley Personas Morales',
  '621 - Incorporación Fiscal',
  '616 - Sin obligaciones fiscales',
];

function formatDate(iso: string | null | undefined) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function SuperAdminPage() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('tenants');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Datos cargados desde RPCs server-side
  const [tenants, setTenants] = useState<AdminTenantSummary[]>([]);
  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [errorReports, setErrorReports] = useState<AdminErrorReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  // Filtros de negocios
  const [tenantSearch, setTenantSearch] = useState('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState<string>('all');
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);

  // Editor de suscripción / RESICO
  const [subPlan, setSubPlan] = useState<SubscriptionPlan>('trial');
  const [subStatus, setSubStatus] = useState<SubscriptionStatus>('trialing');
  const [subCycle, setSubCycle] = useState<BillingCycle>('mensual');
  const [subPrice, setSubPrice] = useState<string>('0');
  const [subCutoff, setSubCutoff] = useState<string>('');
  const [subRfc, setSubRfc] = useState<string>('');
  const [subTaxRegime, setSubTaxRegime] = useState<string>(TAX_REGIMES[0]);
  const [subNotes, setSubNotes] = useState<string>('');
  const [savingSub, setSavingSub] = useState(false);

  // Filtros y estado CRM de tickets
  const [ticketTenantFilter, setTicketTenantFilter] = useState<string>('all');
  const [ticketStatusFilter, setTicketStatusFilter] = useState<string>('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyVisibleToClient, setReplyVisibleToClient] = useState(true);
  const [replyNextStatus, setReplyNextStatus] = useState<TicketStatus | ''>('');
  const [sendingReply, setSendingReply] = useState(false);

  // Filtros de errores
  const [errTenantFilter, setErrTenantFilter] = useState<string>('all');
  const [errStatusFilter, setErrStatusFilter] = useState<string>('all');
  const [editingErrorNotes, setEditingErrorNotes] = useState<Record<string, string>>({});
  const [updatingErrorId, setUpdatingErrorId] = useState<string | null>(null);

  // Filtro de auditoría
  const [auditTenantFilter, setAuditTenantFilter] = useState<string>('all');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [tList, tkList, erList, auList] = await Promise.all([
        listAdminTenants('', 'all'),
        listAdminTickets({ status: 'all' }),
        listAdminErrorReports({ status: 'all' }),
        listAdminAuditLogs({ limit: 150 }),
      ]);
      setTenants(tList);
      setTickets(tkList);
      setErrorReports(erList);
      setAuditLogs(auList);
      if (tkList.length > 0 && !selectedTicketId) {
        setSelectedTicketId(tkList[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudieron cargar los datos de administración.');
    } finally {
      setLoading(false);
    }
  }, [selectedTicketId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.tenant_id === selectedTenantId) ?? null,
    [tenants, selectedTenantId]
  );

  useEffect(() => {
    if (!selectedTenant) return;
    setSubPlan(selectedTenant.plan);
    setSubStatus(selectedTenant.status);
    setSubCycle(selectedTenant.billing_cycle);
    setSubPrice(String(selectedTenant.monthly_price_mxn ?? 0));
    setSubCutoff(selectedTenant.cutoff_date ?? '');
    setSubRfc(selectedTenant.rfc ?? '');
    setSubTaxRegime(selectedTenant.tax_regime || TAX_REGIMES[0]);
    setSubNotes(selectedTenant.billing_notes ?? '');
  }, [selectedTenant]);

  const filteredTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    return tenants.filter((t) => {
      const matchesStatus = tenantStatusFilter === 'all' || t.status === tenantStatusFilter;
      const matchesSearch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        (t.rfc || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [tenants, tenantSearch, tenantStatusFilter]);

  const filteredTickets = useMemo(() => {
    const q = ticketSearch.trim().toLowerCase();
    return tickets.filter((tk) => {
      const matchesTenant = ticketTenantFilter === 'all' || tk.tenant_id === ticketTenantFilter;
      const matchesStatus = ticketStatusFilter === 'all' || tk.status === ticketStatusFilter;
      const matchesSearch =
        !q ||
        tk.subject.toLowerCase().includes(q) ||
        tk.tenant_name.toLowerCase().includes(q) ||
        tk.created_by_email.toLowerCase().includes(q);
      return matchesTenant && matchesStatus && matchesSearch;
    });
  }, [tickets, ticketTenantFilter, ticketStatusFilter, ticketSearch]);

  const selectedTicket = useMemo(
    () => filteredTickets.find((t) => t.id === selectedTicketId) ?? filteredTickets[0] ?? null,
    [filteredTickets, selectedTicketId]
  );

  const filteredErrors = useMemo(() => {
    return errorReports.filter((er) => {
      const matchesTenant = errTenantFilter === 'all' || er.tenant_id === errTenantFilter;
      const matchesStatus = errStatusFilter === 'all' || er.status === errStatusFilter;
      return matchesTenant && matchesStatus;
    });
  }, [errorReports, errTenantFilter, errStatusFilter]);

  const filteredAuditLogs = useMemo(() => {
    return auditLogs.filter((l) => auditTenantFilter === 'all' || l.target_tenant_id === auditTenantFilter);
  }, [auditLogs, auditTenantFilter]);

  const stats = useMemo(() => {
    const activeCount = tenants.filter((t) => t.status === 'active').length;
    const trialCount = tenants.filter((t) => t.status === 'trialing').length;
    const openTickets = tickets.filter((t) => ['abierto', 'en_progreso', 'esperando_cliente'].includes(t.status)).length;
    const openErrors = errorReports.filter((e) => ['nuevo', 'investigando'].includes(e.status)).length;
    return { totalTenants: tenants.length, activeCount, trialCount, openTickets, openErrors };
  }, [tenants, tickets, errorReports]);

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenant) return;
    setSavingSub(true);
    try {
      await upsertTenantSubscription({
        tenantId: selectedTenant.tenant_id,
        plan: subPlan,
        status: subStatus,
        billingCycle: subCycle,
        monthlyPriceMxn: Number(subPrice) || 0,
        cutoffDate: subCutoff || null,
        rfc: subRfc,
        taxRegime: subTaxRegime,
        billingNotes: subNotes,
      });
      showToast(`Suscripción y notas RESICO de "${selectedTenant.name}" actualizadas.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar suscripción.');
    } finally {
      setSavingSub(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSendingReply(true);
    try {
      await replyAdminTicket({
        ticketId: selectedTicket.id,
        body: replyText.trim(),
        visibleToClient: replyVisibleToClient,
        newStatus: replyNextStatus || null,
      });
      setReplyText('');
      setReplyNextStatus('');
      showToast(
        replyVisibleToClient
          ? 'Respuesta enviada y visible para el cliente.'
          : 'Nota interna registrada en el hilo del ticket.'
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al responder ticket.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleUpdateTicketMeta = async (ticket: AdminSupportTicket, status: TicketStatus, priority: TicketPriority) => {
    try {
      await updateAdminTicket({ ticketId: ticket.id, status, priority });
      showToast('Ticket actualizado y registrado en auditoría.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar ticket.');
    }
  };

  const handleUpdateErrorStatus = async (report: AdminErrorReport, status: ErrorReportStatus) => {
    setUpdatingErrorId(report.id);
    try {
      const notes = editingErrorNotes[report.id] ?? report.resolution_notes ?? '';
      await updateAdminErrorReport({ reportId: report.id, status, resolutionNotes: notes });
      showToast(`Reporte de error marcado como "${ERROR_STATUS_META[status].label}".`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar reporte.');
    } finally {
      setUpdatingErrorId(null);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col" data-testid="super-admin-panel">
      {/* Barra superior oscura */}
      <header className="carbon-surface sticky top-0 z-30 border-b border-white/[0.08] text-white">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="light" size="sm" />
            <span className="h-5 w-px bg-white/15 hidden sm:block" />
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 ring-1 ring-emerald-400/30 text-emerald-300 text-xs font-bold">
                <ShieldCheck className="h-3.5 w-3.5" />
                Administración del sistema
              </span>
              {profile?.email && (
                <span className="text-xs text-carbon-400 hidden md:inline truncate">{profile.email}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] ring-1 ring-white/10 text-xs font-semibold text-carbon-200 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            <Link
              to="/app"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-carbon-950 text-xs font-bold transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a mi negocio
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {toast && (
          <div className="rounded-xl bg-emerald-950 ring-1 ring-emerald-500/30 text-white px-4 py-3 text-xs flex items-center justify-between gap-3 shadow-lg">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="font-medium">{toast}</span>
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-emerald-300/70 hover:text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 ring-1 ring-rose-200 text-rose-800 px-4 py-3 text-xs flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </span>
            <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-800 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* KPIs globales */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="premium-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-500">Negocios registrados</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-carbon-950 tabular-nums">{stats.totalTenants}</p>
            <p className="mt-1 text-xs text-carbon-500">
              {stats.activeCount} activos · {stats.trialCount} en prueba
            </p>
          </div>
          <div className="premium-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-500">Tickets CRM abiertos</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-carbon-950 tabular-nums">{stats.openTickets}</p>
            <p className="mt-1 text-xs text-carbon-500">{tickets.length} solicitudes totales</p>
          </div>
          <div className="premium-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-500">Errores por atender</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-rose-600 tabular-nums">{stats.openErrors}</p>
            <p className="mt-1 text-xs text-carbon-500">{errorReports.length} reportes históricos</p>
          </div>
          <div className="premium-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-500">Eventos auditados</p>
            <p className="mt-1 font-display text-2xl font-extrabold text-carbon-950 tabular-nums">{auditLogs.length}</p>
            <p className="mt-1 text-xs text-carbon-500">Registro inmutable en servidor</p>
          </div>
        </section>

        {/* Tabs de navegación */}
        <div className="flex flex-wrap items-center gap-2 border-b border-carbon-200 pb-3">
          {(
            [
              { id: 'tenants', label: 'Negocios y suscripciones', icon: Building2, count: tenants.length },
              { id: 'tickets', label: 'CRM de soporte', icon: MessageSquare, count: stats.openTickets },
              { id: 'errors', label: 'Errores por negocio', icon: AlertTriangle, count: stats.openErrors },
              { id: 'audit', label: 'Auditoría', icon: ClipboardList, count: auditLogs.length },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`admin-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-carbon-950 text-white shadow-sm'
                    : 'bg-white text-carbon-600 ring-1 ring-carbon-200 hover:text-carbon-950 hover:bg-carbon-50'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-emerald-400' : 'text-carbon-400'}`} />
                {tab.label}
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                    active ? 'bg-white/15 text-white' : 'bg-carbon-100 text-carbon-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {loading && tenants.length === 0 ? (
          <div className="premium-card rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-carbon-500">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            <p className="text-xs font-semibold">Cargando consola Super-Admin…</p>
          </div>
        ) : (
          <>
            {/* TAB 1: NEGOCIOS Y SUSCRIPCIONES */}
            {activeTab === 'tenants' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className={`${selectedTenant ? 'xl:col-span-7' : 'xl:col-span-12'} premium-card rounded-2xl overflow-hidden`}>
                  <div className="p-4 border-b border-carbon-100 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                    <div className="relative flex-1 max-w-md">
                      <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        data-testid="admin-tenant-search"
                        value={tenantSearch}
                        onChange={(e) => setTenantSearch(e.target.value)}
                        placeholder="Buscar negocio por nombre, correo, slug o RFC…"
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-carbon-200 text-xs text-carbon-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                    </div>
                    <select
                      data-testid="admin-tenant-status-filter"
                      value={tenantStatusFilter}
                      onChange={(e) => setTenantStatusFilter(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    >
                      <option value="all">Todos los estados</option>
                      <option value="active">Activa</option>
                      <option value="trialing">Prueba</option>
                      <option value="past_due">Pago vencido</option>
                      <option value="suspended">Suspendida</option>
                      <option value="cancelled">Cancelada</option>
                    </select>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-carbon-100 bg-carbon-50/70 text-[10px] font-bold uppercase tracking-wider text-carbon-500">
                          <th className="px-4 py-3">Negocio</th>
                          <th className="px-4 py-3">Plan / Estatus</th>
                          <th className="px-4 py-3">Corte</th>
                          <th className="px-4 py-3">Salud</th>
                          <th className="px-4 py-3 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-carbon-100 text-xs">
                        {filteredTenants.map((tenant) => {
                          const st = SUB_STATUS_META[tenant.status] ?? SUB_STATUS_META.trialing;
                          const isSelected = selectedTenantId === tenant.tenant_id;
                          return (
                            <tr
                              key={tenant.tenant_id}
                              data-testid={`tenant-row-${tenant.slug}`}
                              className={`transition-colors ${isSelected ? 'bg-emerald-50/50' : 'hover:bg-carbon-50/60'}`}
                            >
                              <td className="px-4 py-3">
                                <p className="font-bold text-carbon-950">{tenant.name}</p>
                                <p className="text-[11px] text-carbon-500">
                                  {tenant.email || tenant.slug} · {tenant.active_members_count} usuario(s)
                                </p>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold capitalize text-carbon-800">{tenant.plan}</span>
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ring-1 ${st.cls}`}>
                                    {st.label}
                                  </span>
                                </div>
                                <p className="text-[11px] text-carbon-500 mt-0.5">
                                  ${Number(tenant.monthly_price_mxn || 0).toLocaleString('es-MX')} MXN / {tenant.billing_cycle}
                                </p>
                              </td>
                              <td className="px-4 py-3 text-carbon-700 tabular-nums">
                                {tenant.cutoff_date || 'Sin fecha'}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] text-carbon-600">
                                    Tickets: <strong className="text-carbon-900">{tenant.open_tickets_count}</strong>
                                  </span>
                                  <span className="text-[11px] text-carbon-600">
                                    Errores:{' '}
                                    <strong className={tenant.open_errors_count > 0 ? 'text-rose-600' : 'text-carbon-900'}>
                                      {tenant.open_errors_count}
                                    </strong>
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTenantId(tenant.tenant_id)}
                                  className="px-3 py-1.5 rounded-lg bg-carbon-950 hover:bg-emerald-600 text-white text-[11px] font-bold transition-colors cursor-pointer"
                                >
                                  Gestionar
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredTenants.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-10 text-center text-xs text-carbon-500">
                              No se encontraron negocios con esos filtros.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Panel lateral de detalle de suscripción y facturación RESICO */}
                {selectedTenant && (
                  <form
                    onSubmit={handleSaveSubscription}
                    data-testid="subscription-editor"
                    className="xl:col-span-5 premium-card rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-carbon-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <CreditCard className="h-4 w-4 text-emerald-600" />
                          <h2 className="font-display text-sm font-extrabold text-carbon-950">{selectedTenant.name}</h2>
                        </div>
                        <p className="text-[11px] text-carbon-500 mt-0.5">
                          ID: <span className="font-mono">{selectedTenant.tenant_id}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTenantId(null)}
                        className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">Plan</span>
                        <select
                          value={subPlan}
                          onChange={(e) => setSubPlan(e.target.value as SubscriptionPlan)}
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white"
                        >
                          <option value="trial">Trial (Prueba)</option>
                          <option value="emprendedor">Emprendedor</option>
                          <option value="crecimiento">Crecimiento</option>
                          <option value="empresarial">Empresarial</option>
                          <option value="personalizado">Personalizado</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">Estatus</span>
                        <select
                          value={subStatus}
                          onChange={(e) => setSubStatus(e.target.value as SubscriptionStatus)}
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white"
                        >
                          <option value="trialing">Prueba</option>
                          <option value="active">Activa</option>
                          <option value="past_due">Pago vencido</option>
                          <option value="suspended">Suspendida</option>
                          <option value="cancelled">Cancelada</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">Ciclo</span>
                        <select
                          value={subCycle}
                          onChange={(e) => setSubCycle(e.target.value as BillingCycle)}
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white"
                        >
                          <option value="mensual">Mensual</option>
                          <option value="anual">Anual</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">Monto MXN</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={subPrice}
                          onChange={(e) => setSubPrice(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs tabular-nums"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">Fecha de corte</span>
                        <input
                          type="date"
                          value={subCutoff}
                          onChange={(e) => setSubCutoff(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">RFC del cliente</span>
                        <input
                          type="text"
                          value={subRfc}
                          onChange={(e) => setSubRfc(e.target.value.toUpperCase())}
                          placeholder="XAXX010101000"
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs font-mono uppercase"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-bold text-carbon-700">Régimen fiscal</span>
                        <select
                          value={subTaxRegime}
                          onChange={(e) => setSubTaxRegime(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white"
                        >
                          {TAX_REGIMES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-carbon-700">Notas de facturación / RESICO</span>
                      <textarea
                        rows={3}
                        value={subNotes}
                        onChange={(e) => setSubNotes(e.target.value)}
                        placeholder="Ej. Solicita factura CFDI mensual en RESICO (626), retención 1.25% ISR, pago por SPEI los días 5…"
                        className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs resize-none"
                      />
                    </label>

                    <div className="flex items-center justify-between pt-2 border-t border-carbon-100">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setTicketTenantFilter(selectedTenant.tenant_id);
                            setActiveTab('tickets');
                          }}
                          className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Ver tickets ({selectedTenant.open_tickets_count})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setErrTenantFilter(selectedTenant.tenant_id);
                            setActiveTab('errors');
                          }}
                          className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                        >
                          Ver errores ({selectedTenant.open_errors_count})
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={savingSub}
                        data-testid="save-subscription-btn"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {savingSub ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        Guardar suscripción
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* TAB 2: CRM DE SOPORTE Y FEEDBACK */}
            {activeTab === 'tickets' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 premium-card rounded-2xl overflow-hidden">
                  <div className="p-3.5 border-b border-carbon-100 space-y-2.5">
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={ticketSearch}
                        onChange={(e) => setTicketSearch(e.target.value)}
                        placeholder="Buscar por asunto, negocio o correo…"
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-carbon-200 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={ticketTenantFilter}
                        onChange={(e) => setTicketTenantFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-carbon-200 text-xs bg-white"
                      >
                        <option value="all">Todos los negocios</option>
                        {tenants.map((t) => (
                          <option key={t.tenant_id} value={t.tenant_id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={ticketStatusFilter}
                        onChange={(e) => setTicketStatusFilter(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-carbon-200 text-xs bg-white"
                      >
                        <option value="all">Todos los estados</option>
                        <option value="abierto">Abierto</option>
                        <option value="en_progreso">En progreso</option>
                        <option value="esperando_cliente">Esperando cliente</option>
                        <option value="resuelto">Resuelto</option>
                        <option value="cerrado">Cerrado</option>
                      </select>
                    </div>
                  </div>

                  <div className="divide-y divide-carbon-100 max-h-[600px] overflow-y-auto">
                    {filteredTickets.map((tk) => {
                      const active = selectedTicket?.id === tk.id;
                      const st = TICKET_STATUS_META[tk.status];
                      const pr = PRIORITY_META[tk.priority];
                      return (
                        <button
                          key={tk.id}
                          type="button"
                          onClick={() => setSelectedTicketId(tk.id)}
                          className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                            active ? 'bg-emerald-50/70' : 'hover:bg-carbon-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-emerald-700 truncate">{tk.tenant_name}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ring-1 ${st.cls}`}>{st.label}</span>
                          </div>
                          <p className="mt-1 text-xs font-bold text-carbon-950 line-clamp-1">{tk.subject}</p>
                          <div className="mt-1.5 flex items-center justify-between text-[10px] text-carbon-500">
                            <span className={`px-1.5 py-0.5 rounded font-semibold ${pr.cls}`}>{pr.label}</span>
                            <span>{formatDate(tk.last_message_at)}</span>
                          </div>
                        </button>
                      );
                    })}
                    {filteredTickets.length === 0 && (
                      <p className="p-8 text-center text-xs text-carbon-500">Sin tickets en este filtro.</p>
                    )}
                  </div>
                </div>

                {/* Hilo y respuesta del ticket */}
                <div className="lg:col-span-7 premium-card rounded-2xl overflow-hidden flex flex-col min-h-[540px]">
                  {selectedTicket ? (
                    <>
                      <div className="p-4 border-b border-carbon-100 flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-bold text-emerald-700">
                            {selectedTicket.tenant_name} · {selectedTicket.created_by_email}
                          </p>
                          <h3 className="font-display text-sm font-extrabold text-carbon-950 mt-0.5">
                            {selectedTicket.subject}
                          </h3>
                          <p className="text-[11px] text-carbon-500 mt-0.5">
                            Categoría: <span className="font-semibold">{selectedTicket.category.replace('_', ' ')}</span> · Creado{' '}
                            {formatDate(selectedTicket.created_at)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={selectedTicket.status}
                            onChange={(e) =>
                              void handleUpdateTicketMeta(
                                selectedTicket,
                                e.target.value as TicketStatus,
                                selectedTicket.priority
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-carbon-200 text-xs font-semibold bg-white"
                          >
                            <option value="abierto">Abierto</option>
                            <option value="en_progreso">En progreso</option>
                            <option value="esperando_cliente">Esperando cliente</option>
                            <option value="resuelto">Resuelto</option>
                            <option value="cerrado">Cerrado</option>
                          </select>
                          <select
                            value={selectedTicket.priority}
                            onChange={(e) =>
                              void handleUpdateTicketMeta(
                                selectedTicket,
                                selectedTicket.status,
                                e.target.value as TicketPriority
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-carbon-200 text-xs font-semibold bg-white"
                          >
                            <option value="baja">Baja</option>
                            <option value="media">Media</option>
                            <option value="alta">Alta</option>
                            <option value="critica">Crítica</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[380px] bg-carbon-50/40">
                        {selectedTicket.messages.map((m) => {
                          const isAdmin = m.author_role === 'super_admin';
                          return (
                            <div
                              key={m.id}
                              className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                                isAdmin
                                  ? m.visible_to_client
                                    ? 'ml-auto bg-carbon-950 text-white'
                                    : 'ml-auto bg-amber-50 border border-amber-200 text-amber-950'
                                  : 'bg-white border border-carbon-200 text-carbon-900'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3 mb-1 text-[10px] opacity-75">
                                <span className="font-bold">
                                  {m.author_name} {isAdmin ? (m.visible_to_client ? '· Respuesta al cliente' : '· Nota interna') : '· Cliente'}
                                </span>
                                <span>{formatDate(m.created_at)}</span>
                              </div>
                              <p className="whitespace-pre-wrap">{m.body}</p>
                            </div>
                          );
                        })}
                      </div>

                      <form onSubmit={handleSendReply} className="p-4 border-t border-carbon-100 space-y-3 bg-white">
                        <textarea
                          rows={3}
                          data-testid="admin-ticket-reply-input"
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={
                            replyVisibleToClient
                              ? 'Escribe tu respuesta o feedback visible para el cliente…'
                              : 'Escribe una nota interna (invisible para el cliente)…'
                          }
                          className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setReplyVisibleToClient((v) => !v)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold ring-1 cursor-pointer ${
                                replyVisibleToClient
                                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                  : 'bg-amber-50 text-amber-800 ring-amber-200'
                              }`}
                            >
                              {replyVisibleToClient ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                              {replyVisibleToClient ? 'Visible al cliente' : 'Solo nota interna'}
                            </button>
                            <select
                              value={replyNextStatus}
                              onChange={(e) => setReplyNextStatus(e.target.value as TicketStatus | '')}
                              className="px-2.5 py-1.5 rounded-lg border border-carbon-200 text-[11px] bg-white"
                            >
                              <option value="">Mantener estado</option>
                              <option value="en_progreso">Pasar a En progreso</option>
                              <option value="esperando_cliente">Esperando cliente</option>
                              <option value="resuelto">Marcar Resuelto</option>
                              <option value="cerrado">Cerrar ticket</option>
                            </select>
                          </div>

                          <button
                            type="submit"
                            disabled={sendingReply || !replyText.trim()}
                            data-testid="admin-ticket-reply-submit"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {sendingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                            Enviar respuesta
                          </button>
                        </div>
                      </form>
                    </>
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-10 text-xs text-carbon-500">
                      Selecciona un ticket para ver el historial y responder.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: ERRORES REPORTADOS POR NEGOCIO */}
            {activeTab === 'errors' && (
              <div className="premium-card rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-carbon-100 flex flex-wrap items-center gap-3">
                  <select
                    value={errTenantFilter}
                    onChange={(e) => setErrTenantFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white font-semibold"
                  >
                    <option value="all">Todos los negocios</option>
                    {tenants.map((t) => (
                      <option key={t.tenant_id} value={t.tenant_id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={errStatusFilter}
                    onChange={(e) => setErrStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white font-semibold"
                  >
                    <option value="all">Todos los estados</option>
                    <option value="nuevo">Nuevo</option>
                    <option value="investigando">Investigando</option>
                    <option value="resuelto">Resuelto</option>
                    <option value="ignorado">Ignorado</option>
                  </select>
                </div>

                <div className="divide-y divide-carbon-100">
                  {filteredErrors.map((er) => {
                    const st = ERROR_STATUS_META[er.status];
                    return (
                      <div key={er.id} className="p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-carbon-950">{er.tenant_name}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ring-1 ${st.cls}`}>
                              {st.label}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-carbon-100 text-carbon-700 text-[10px] font-mono">
                              {er.source} · {er.severity}
                            </span>
                            {er.route && (
                              <span className="text-[11px] font-mono text-carbon-500">{er.route}</span>
                            )}
                          </div>
                          <span className="text-[11px] text-carbon-500">{formatDate(er.created_at)}</span>
                        </div>

                        <p className="text-xs font-mono bg-rose-50/70 text-rose-900 rounded-xl p-2.5 border border-rose-100 break-words">
                          {er.error_message}
                        </p>

                        {er.stack_trace && (
                          <details className="text-[11px] text-carbon-600">
                            <summary className="cursor-pointer font-semibold hover:text-carbon-900">Ver stack trace</summary>
                            <pre className="mt-1.5 p-2.5 rounded-xl bg-carbon-950 text-carbon-200 overflow-x-auto text-[10px]">
                              {er.stack_trace}
                            </pre>
                          </details>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            value={editingErrorNotes[er.id] ?? er.resolution_notes ?? ''}
                            onChange={(e) =>
                              setEditingErrorNotes((prev) => ({ ...prev, [er.id]: e.target.value }))
                            }
                            placeholder="Notas de resolución o causa raíz…"
                            className="flex-1 px-3 py-1.5 rounded-lg border border-carbon-200 text-xs"
                          />
                          <div className="flex items-center gap-1.5">
                            {(['investigando', 'resuelto', 'ignorado'] as ErrorReportStatus[]).map((nextSt) => (
                              <button
                                key={nextSt}
                                type="button"
                                disabled={updatingErrorId === er.id}
                                onClick={() => void handleUpdateErrorStatus(er, nextSt)}
                                className="px-2.5 py-1.5 rounded-lg border border-carbon-200 hover:bg-carbon-950 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                              >
                                {ERROR_STATUS_META[nextSt].label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredErrors.length === 0 && (
                    <p className="p-10 text-center text-xs text-carbon-500">
                      Sin errores reportados para los filtros actuales.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: AUDITORÍA (admin_audit_logs) */}
            {activeTab === 'audit' && (
              <div className="premium-card rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-carbon-100 flex items-center justify-between gap-3">
                  <p className="text-xs font-bold text-carbon-900">Bitácora inmutable de acciones administrativas</p>
                  <select
                    value={auditTenantFilter}
                    onChange={(e) => setAuditTenantFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-carbon-200 text-xs bg-white font-semibold"
                  >
                    <option value="all">Todos los negocios</option>
                    {tenants.map((t) => (
                      <option key={t.tenant_id} value={t.tenant_id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-carbon-100 bg-carbon-50/70 text-[10px] font-bold uppercase tracking-wider text-carbon-500">
                        <th className="px-4 py-3">Fecha</th>
                        <th className="px-4 py-3">Administrador</th>
                        <th className="px-4 py-3">Acción</th>
                        <th className="px-4 py-3">Negocio</th>
                        <th className="px-4 py-3">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-carbon-100">
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-carbon-50/50">
                          <td className="px-4 py-2.5 text-carbon-500 whitespace-nowrap">{formatDate(log.created_at)}</td>
                          <td className="px-4 py-2.5 font-semibold text-carbon-900">{log.actor_email}</td>
                          <td className="px-4 py-2.5">
                            <span className="px-2 py-0.5 rounded bg-carbon-100 text-carbon-800 font-mono text-[11px]">
                              {log.action}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-medium text-carbon-800">{log.target_tenant_name || '—'}</td>
                          <td className="px-4 py-2.5 font-mono text-[10px] text-carbon-500 max-w-md truncate">
                            {JSON.stringify(log.details)}
                          </td>
                        </tr>
                      ))}
                      {filteredAuditLogs.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-xs text-carbon-500">
                            Aún no hay eventos registrados en la bitácora.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
