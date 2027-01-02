import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Calculator,
  ChevronDown,
  ClipboardList,
  Copy,
  DollarSign,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Mail,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wallet,
} from 'lucide-react';
import {
  downloadCsv,
  formatMXN,
  formatShortDate,
  openPrintableDocument,
  round2,
} from '../../data/inventoryStore';
import {
  getCustomerFullName,
  useBusiness,
  type Customer,
  type SaleRecord,
} from '../../data/businessStore';
import { ConfirmModal, FilterDrawer, ResponsiveModal } from '../inventory/ui';
import { CustomerFormModal } from './CustomerFormModal';
import { parseCsvLine } from '../../lib/barcodeSvg';
import { usePreferences } from '../../data/preferencesStore';

export type CustomersTab = 'directorio' | 'cobranza' | 'portal' | 'monedero';

function getCustomerStats(customerId: string, sales: SaleRecord[]) {
  const list = sales.filter((s) => s.customerId === customerId);
  const totalSold = round2(list.reduce((sum, s) => sum + s.total, 0));
  let totalDebt = 0;
  let overdueDebt = 0;
  let due7Days = 0;
  let dueLater = 0;
  const now = Date.now();

  for (const s of list) {
    const debt = round2(Math.max(0, s.total - s.paidAmount));
    if (debt <= 0) continue;
    totalDebt += debt;
    if (s.dueDate) {
      const diffDays = Math.ceil((new Date(s.dueDate).getTime() - now) / 86400000);
      if (diffDays < 0) overdueDebt += debt;
      else if (diffDays <= 7) due7Days += debt;
      else dueLater += debt;
    } else if (s.paymentStatus === 'deuda_pendiente') {
      overdueDebt += debt;
    } else {
      due7Days += debt;
    }
  }

  return {
    sales: list,
    count: list.length,
    totalSold,
    totalDebt: round2(totalDebt),
    overdueDebt: round2(overdueDebt),
    due7Days: round2(due7Days),
    dueLater: round2(dueLater),
  };
}

/* ------------------------------------------------------------------ */
/* Módulo Principal de Clientes, Cobranza, Portal y Monedero           */
/* ------------------------------------------------------------------ */

export function CustomersModule({
  initialTab = 'directorio',
  onNotify,
  onOpenPosWithCustomer,
  onCreateQuoteForCustomer,
  onOpenSalesForCustomer,
  onOpenFiscalConfig,
}: {
  initialTab?: CustomersTab;
  onNotify: (msg: string) => void;
  onOpenPosWithCustomer: (customerId: string) => void;
  onCreateQuoteForCustomer: (customerId: string) => void;
  onOpenSalesForCustomer: (customerName: string) => void;
  onOpenFiscalConfig: () => void;
}) {
  const {
    customers,
    sales,
    quotes,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    recordCustomerReminder,
    registerSalePayment,
    registerCustomerBulkPayment,
    bankTransferInfo,
    updateBankTransferInfo,
    walletConfig,
    updateWalletConfig,
    paymentMethods,
  } = useBusiness();
  const { activeBranchName, resolvedActiveRegisterName } = usePreferences();

  const [tab, setTab] = useState<CustomersTab>(initialTab);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'name' | 'debt' | 'sales'>('name');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState({
    priceList: '',
    wallet: '' as '' | 'with' | 'without',
    debt: '' as '' | 'none' | 'overdue' | 'current',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals compartidos
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [formInitialTab, setFormInitialTab] = useState<'basic' | 'billing'>('basic');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'selected' | 'search'>('search');
  const [importOpen, setImportOpen] = useState(false);

  // Detail modals
  const [moreOpen, setMoreOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);
  const [statementShareOpen, setStatementShareOpen] = useState(false);
  const [reminderCustomer, setReminderCustomer] = useState<Customer | null>(null);
  const [reminderPhone, setReminderPhone] = useState('');
  const [collectStep, setCollectStep] = useState<null | 'choose' | 'pick_sale' | 'fixed'>(null);
  const [collectSale, setCollectSale] = useState<SaleRecord | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState('Efectivo');

  // Portal Admin modals
  const [previewPickerOpen, setPreviewPickerOpen] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [bankDraft, setBankDraft] = useState(bankTransferInfo);

  // Monedero custom %
  const [customWalletPct, setCustomWalletPct] = useState(String(walletConfig.cashbackPercent));

  const selectedCustomer = customers.find((c) => c.id === selectedId) ?? null;
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = customers.filter((c) => {
      const full = getCustomerFullName(c).toLowerCase();
      const stats = getCustomerStats(c.id, sales);
      if (tab === 'cobranza' && stats.totalDebt <= 0) return false;
      if (
        q &&
        !full.includes(q) &&
        !c.phone.toLowerCase().includes(q) &&
        !c.email.toLowerCase().includes(q) &&
        !(c.billing?.razonSocial || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (filters.priceList && c.priceList !== filters.priceList) return false;
      if (filters.wallet === 'with' && c.walletBalance <= 0) return false;
      if (filters.wallet === 'without' && c.walletBalance > 0) return false;
      if (filters.debt === 'none' && stats.totalDebt > 0) return false;
      if (filters.debt === 'overdue' && stats.overdueDebt <= 0) return false;
      if (filters.debt === 'current' && !(stats.totalDebt > 0 && stats.overdueDebt === 0)) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sort === 'debt') return getCustomerStats(b.id, sales).totalDebt - getCustomerStats(a.id, sales).totalDebt;
      if (sort === 'sales') return getCustomerStats(b.id, sales).count - getCustomerStats(a.id, sales).count;
      return getCustomerFullName(a).localeCompare(getCustomerFullName(b));
    });
  }, [customers, sales, query, filters, sort, tab]);

  const openWhatsAppReminder = (c: Customer) => {
    setReminderCustomer(c);
    setReminderPhone(c.phone.replace(/^\+52\s*/, ''));
  };

  const sendReminderNow = () => {
    if (!reminderCustomer) return;
    const stats = getCustomerStats(reminderCustomer.id, sales);
    const portalUrl = `${window.location.origin}/portal/${reminderCustomer.id}`;
    const msg = encodeURIComponent(
      `Hola ${getCustomerFullName(reminderCustomer)}, te recordamos que tienes un saldo pendiente de ${formatMXN(stats.totalDebt)}. Puedes ver tu estado de cuenta y registrar tu pago aquí: ${portalUrl}`
    );
    const cleanPhone = reminderPhone.replace(/\D/g, '');
    window.open(`https://wa.me/52${cleanPhone}?text=${msg}`, '_blank');
    recordCustomerReminder(reminderCustomer.id);
    onNotify(`Recordatorio enviado por WhatsApp a ${getCustomerFullName(reminderCustomer)}.`);
    setReminderCustomer(null);
  };

  /* ================================================================== */
  /* VISTA DETALLE DEL CLIENTE (Páginas 5–6, 10–11)                     */
  /* ================================================================== */
  if (selectedCustomer) {
    const fullName = getCustomerFullName(selectedCustomer);
    const stats = getCustomerStats(selectedCustomer.id, sales);
    const pendingSales = stats.sales.filter((s) => round2(s.total - s.paidAmount) > 0);

    const printStatement = () => {
      const rows = pendingSales
        .map(
          (s) =>
            `<tr><td>Venta #${s.number}</td><td>${formatShortDate(s.date)}</td><td class="num">${formatMXN(s.total)}</td><td class="num">${formatMXN(round2(s.total - s.paidAmount))}</td></tr>`
        )
        .join('');
      openPrintableDocument(
        `Estado de Cuenta — ${fullName}`,
        `<p><strong>Cliente:</strong> ${fullName} · ${selectedCustomer.phone}</p>
         <p><strong>Ventas con Deuda:</strong> ${pendingSales.length} · <strong>Deuda Pendiente:</strong> ${formatMXN(stats.totalDebt)}</p>
         <table><thead><tr><th>Venta</th><th>Fecha</th><th class="num">Total</th><th class="num">Adeudado</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Sin adeudos pendientes</td></tr>'}</tbody></table>`
      );
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="font-display text-xl font-extrabold text-carbon-950">{fullName}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/portal/${selectedCustomer.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Portal del Cliente
            </a>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Más Acciones <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {moreOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMoreOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-48 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 space-y-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onOpenPosWithCustomer(selectedCustomer.id);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 font-semibold text-carbon-800 cursor-pointer"
                    >
                      <Calculator className="h-3.5 w-3.5 text-emerald-600" /> Nueva Venta
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onCreateQuoteForCustomer(selectedCustomer.id);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 font-semibold text-carbon-800 cursor-pointer"
                    >
                      <ClipboardList className="h-3.5 w-3.5 text-sky-600" /> Crear Cotización
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setDeleteConfirm(true);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-rose-50 font-semibold text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar Cliente
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => window.open(`/portal/${selectedCustomer.id}`, '_blank')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" /> Ver Portal del Cliente
            </button>
            <button
              type="button"
              onClick={() => setStatementOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" /> Ver Estado de Cuenta
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Columna izquierda */}
          <div className="lg:col-span-2 space-y-4">
            <div className="premium-card rounded-2xl p-5 grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-carbon-500">Ventas</p>
                <p className="text-xl font-extrabold text-carbon-950 tabular-nums mt-0.5">{stats.count}</p>
              </div>
              <div>
                <p className="text-xs text-carbon-500">Total Vendido</p>
                <p className="text-xl font-extrabold text-carbon-950 tabular-nums mt-0.5">{formatMXN(stats.totalSold)}</p>
              </div>
              <div>
                <p className="text-xs text-carbon-500">Deuda Pendiente</p>
                <p className={`text-xl font-extrabold tabular-nums mt-0.5 ${stats.totalDebt > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatMXN(stats.totalDebt)}
                </p>
              </div>
            </div>

            {stats.overdueDebt > 0 && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-semibold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  El cliente tiene una deuda vencida de {formatMXN(stats.overdueDebt)}
                </span>
                <button
                  type="button"
                  onClick={() => openWhatsAppReminder(selectedCustomer)}
                  className="font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Enviar Recordatorio
                </button>
              </div>
            )}

            {/* Últimas Ventas y Pedidos */}
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-carbon-950">Últimas Ventas y Pedidos</h2>
                <button
                  type="button"
                  onClick={() => onOpenSalesForCustomer(fullName)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Ver Todas las Ventas
                </button>
              </div>

              {stats.sales.length === 0 ? (
                <p className="text-xs text-carbon-400 text-center py-6">Aún no tiene ventas ni pedidos registrados.</p>
              ) : (
                <div className="divide-y divide-carbon-100">
                  {stats.sales.slice(0, 6).map((s) => (
                    <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-emerald-700">
                          {s.deliveryStatus === 'no_entregada' ? 'Pedido' : 'Venta'} #{s.number}
                        </p>
                        <p className="text-[11px] text-carbon-500">
                          {formatShortDate(s.date)} · {s.paymentMethod}
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="text-xs font-extrabold text-carbon-950 tabular-nums">{formatMXN(s.total)}</p>
                        <div className="flex items-center justify-end gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.paymentStatus === 'pagada'
                                ? 'bg-emerald-50 text-emerald-700'
                                : s.paymentStatus === 'deuda_pendiente'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {s.paymentStatus === 'pagada' ? 'Pagada' : s.paymentStatus === 'deuda_pendiente' ? 'Deuda pendiente' : 'Impaga'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.deliveryStatus === 'entregada' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {s.deliveryStatus === 'entregada' ? 'Entregada' : 'No Entregada'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cotizaciones del Cliente */}
            {(() => {
              const customerQuotes = quotes.filter((q) => q.customerId === selectedCustomer.id);
              return (
                <div className="premium-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-carbon-950">
                      Cotizaciones ({customerQuotes.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => onCreateQuoteForCustomer(selectedCustomer.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                    >
                      <ClipboardList className="h-3.5 w-3.5 text-sky-600" /> Crear Cotización
                    </button>
                  </div>

                  {customerQuotes.length === 0 ? (
                    <p className="text-xs text-carbon-400 text-center py-5">Sin cotizaciones vinculadas a este cliente.</p>
                  ) : (
                    <div className="divide-y divide-carbon-100">
                      {customerQuotes.slice(0, 5).map((qt) => (
                        <div key={qt.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-bold text-carbon-950">Cotización #{qt.number}</p>
                            <p className="text-[11px] text-carbon-500">
                              {formatShortDate(qt.createdAt)} · {qt.items.length} artículo(s)
                            </p>
                          </div>
                          <div className="text-right space-y-0.5">
                            <p className="font-extrabold text-carbon-950 tabular-nums">{formatMXN(qt.total)}</p>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                qt.status === 'vendida'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : qt.status === 'cancelada'
                                    ? 'bg-carbon-100 text-carbon-500'
                                    : 'bg-sky-50 text-sky-700'
                              }`}
                            >
                              {qt.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Columna derecha */}
          <div className="space-y-4">
            <div className="premium-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-carbon-950">Detalle de Deuda</span>
                {stats.overdueDebt > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">Vencida</span>
                )}
              </div>
              <p className="text-2xl font-extrabold text-carbon-950 tabular-nums">{formatMXN(stats.totalDebt)}</p>
              <div className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-carbon-500">Vencida</span>
                  <span className="font-bold text-rose-600 tabular-nums">{formatMXN(stats.overdueDebt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-carbon-500">A cobrar en 0 a 7 días</span>
                  <span className="font-semibold text-carbon-800 tabular-nums">{formatMXN(stats.due7Days)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-carbon-500">A cobrar en +7 días</span>
                  <span className="font-semibold text-carbon-800 tabular-nums">{formatMXN(stats.dueLater)}</span>
                </div>
              </div>
              <button
                type="button"
                disabled={stats.totalDebt <= 0}
                onClick={() => setCollectStep('choose')}
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
              >
                Registrar Cobro
              </button>
              <button
                type="button"
                onClick={() => openWhatsAppReminder(selectedCustomer)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Enviar Recordatorio
              </button>
            </div>

            <div className="premium-card rounded-2xl p-5 divide-y divide-carbon-100 text-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-carbon-900">Datos Básicos</p>
                  <p className="text-carbon-700 mt-1 font-medium">{fullName}</p>
                  {selectedCustomer.phone && <p className="text-carbon-500">{selectedCustomer.phone}</p>}
                  {selectedCustomer.email && <p className="text-carbon-500">{selectedCustomer.email}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(selectedCustomer);
                    setFormInitialTab('basic');
                    setFormOpen(true);
                  }}
                  className="p-1 text-carbon-400 hover:text-carbon-950 cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="pt-3 flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-carbon-900">Datos de Facturación</p>
                  {selectedCustomer.billing?.rfc ? (
                    <div className="mt-1 space-y-0.5 text-carbon-600">
                      <p className="font-semibold text-carbon-800">{selectedCustomer.billing.razonSocial}</p>
                      <p className="font-mono">{selectedCustomer.billing.rfc} · CP {selectedCustomer.billing.postalCode}</p>
                    </div>
                  ) : (
                    <p className="text-carbon-400 mt-1">Sin Datos de Facturación</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(selectedCustomer);
                    setFormInitialTab('billing');
                    setFormOpen(true);
                  }}
                  className="p-1 text-carbon-400 hover:text-carbon-950 cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="pt-3">
                <p className="font-bold text-carbon-900">Lista de Precios</p>
                <p className="text-carbon-500 mt-0.5">{selectedCustomer.priceList || 'Sin lista asignada'}</p>
              </div>

              <div className="pt-3">
                <p className="font-bold text-carbon-900">Límite de Crédito</p>
                <p className="text-carbon-500 mt-0.5">
                  {selectedCustomer.creditLimit !== undefined ? formatMXN(selectedCustomer.creditLimit) : 'Sin limitar'}
                </p>
              </div>

              <div className="pt-3">
                <p className="font-bold text-carbon-900">Saldo en Monedero</p>
                {selectedCustomer.walletEnabled ? (
                  <p className="text-emerald-700 font-bold tabular-nums mt-0.5">
                    {formatMXN(selectedCustomer.walletBalance)} disponibles
                  </p>
                ) : (
                  <div className="mt-1 space-y-1">
                    <span className="inline-block px-2 py-0.5 rounded bg-carbon-100 text-carbon-500 text-[10px] font-semibold">
                      Desactivado
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        updateCustomer(selectedCustomer.id, { walletEnabled: true });
                        onNotify(`Monedero activado para ${fullName}.`);
                      }}
                      className="block text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Activar Monedero
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-3">
                <p className="font-bold text-carbon-900">Comentarios</p>
                <p className="text-carbon-500 mt-0.5">{selectedCustomer.comments || 'Sin comentarios'}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Estado de Cuenta (Página 10) */}
        <ResponsiveModal
          open={statementOpen}
          onClose={() => setStatementOpen(false)}
          title="Estado de Cuenta"
          maxWidth="max-w-lg"
          footer={
            <div className="flex items-center justify-between w-full gap-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setStatementShareOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" /> Compartir <ChevronDown className="h-3.5 w-3.5" />
                </button>
                {statementShareOpen && (
                  <div className="absolute left-0 bottom-11 w-48 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 text-xs space-y-0.5 z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setStatementShareOpen(false);
                        printStatement();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> Descargar en PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatementShareOpen(false);
                        openWhatsAppReminder(selectedCustomer);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Enviar por WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatementShareOpen(false);
                        window.open(`mailto:${selectedCustomer.email}?subject=Estado de Cuenta&body=Deuda pendiente: ${formatMXN(stats.totalDebt)}`);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" /> Enviar por Mail
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={printStatement}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" /> Imprimir Ticket
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-carbon-50 border border-carbon-200/70 flex items-center gap-3">
              <span className="h-10 w-10 rounded-full bg-white border border-carbon-200 flex items-center justify-center text-carbon-600">
                <User className="h-5 w-5" />
              </span>
              <div className="text-xs">
                <p className="font-bold text-carbon-950">{fullName}</p>
                <p className="text-carbon-500">Ventas con Deuda: {pendingSales.length}</p>
                <p className="font-bold text-rose-600">Deuda Pendiente: {formatMXN(stats.totalDebt)}</p>
              </div>
            </div>
            {pendingSales.length === 0 ? (
              <p className="text-xs text-carbon-500 text-center py-4">¡Al corriente! Sin ventas con deuda.</p>
            ) : (
              <div className="divide-y divide-carbon-100 border border-carbon-200/70 rounded-xl">
                {pendingSales.map((s) => (
                  <div key={s.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-emerald-700">Venta #{s.number}</p>
                      <p className="text-[11px] text-carbon-500">{formatShortDate(s.date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-carbon-950 tabular-nums">{formatMXN(s.total)}</p>
                      <span className="inline-block px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">
                        {formatMXN(round2(s.total - s.paidAmount))} adeudados
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ResponsiveModal>

        {/* Modal Registrar Cobro (Páginas 10–11) */}
        <ResponsiveModal
          open={collectStep !== null}
          onClose={() => {
            setCollectStep(null);
            setCollectSale(null);
          }}
          title={
            collectStep === 'choose'
              ? '¿Cómo quieres registrar el cobro?'
              : collectStep === 'pick_sale'
                ? 'Elige la venta que deseas cobrar'
                : 'Registrar Cobro'
          }
          maxWidth="max-w-md"
          footer={
            collectStep === 'fixed' ? (
              <>
                <button
                  type="button"
                  onClick={() => setCollectStep('choose')}
                  className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={(Number(collectAmount) || 0) <= 0}
                  onClick={() => {
                    const amt = Number(collectAmount) || 0;
                    if (collectSale) {
                      registerSalePayment(collectSale.id, amt, collectMethod, resolvedActiveRegisterName);
                      onNotify(`Cobro de ${formatMXN(amt)} aplicado a Venta #${collectSale.number}.`);
                    } else {
                      registerCustomerBulkPayment(selectedCustomer.id, amt, collectMethod, resolvedActiveRegisterName);
                      onNotify(`Cobro de ${formatMXN(amt)} aplicado a la cuenta de ${fullName}.`);
                    }
                    setCollectStep(null);
                    setCollectSale(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                >
                  Registrar Cobro
                </button>
              </>
            ) : undefined
          }
        >
          {collectStep === 'choose' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCollectStep('pick_sale')}
                className="p-5 rounded-2xl border border-carbon-200 hover:border-emerald-500 hover:bg-emerald-50/30 text-center space-y-2 transition cursor-pointer"
              >
                <FileText className="h-6 w-6 text-emerald-600 mx-auto" />
                <p className="text-xs font-bold text-carbon-950">Elegir Venta</p>
                <p className="text-[11px] text-carbon-500">
                  Seleccionas una venta y cancelas una parte o el total de la deuda
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCollectSale(null);
                  setCollectAmount(String(stats.totalDebt));
                  setCollectStep('fixed');
                }}
                className="p-5 rounded-2xl border border-carbon-200 hover:border-emerald-500 hover:bg-emerald-50/30 text-center space-y-2 transition cursor-pointer"
              >
                <DollarSign className="h-6 w-6 text-emerald-600 mx-auto" />
                <p className="text-xs font-bold text-carbon-950">Cobrar Monto Fijo</p>
                <p className="text-[11px] text-carbon-500">
                  Ingresa el total a cobrar y se descontará de una o más ventas
                </p>
              </button>
            </div>
          )}

          {collectStep === 'pick_sale' && (
            <div className="divide-y divide-carbon-100">
              {pendingSales.map((s) => {
                const debt = round2(s.total - s.paidAmount);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setCollectSale(s);
                      setCollectAmount(String(debt));
                      setCollectStep('fixed');
                    }}
                    className="w-full py-3 flex items-center justify-between hover:bg-carbon-50 px-2 rounded-xl text-left cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-bold text-emerald-700">Venta #{s.number}</p>
                      <p className="text-[11px] text-carbon-500">{formatShortDate(s.date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-carbon-950 tabular-nums">{formatMXN(s.total)}</p>
                      <p className="text-[11px] font-bold text-rose-600 tabular-nums">{formatMXN(debt)} adeudados</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {collectStep === 'fixed' && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Cobro</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-carbon-400 font-bold">$</span>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    value={collectAmount}
                    onChange={(e) => setCollectAmount(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 pl-7 pr-3 py-2 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Método de pago</label>
                <select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {Array.from(
                    new Set([
                      'Efectivo',
                      'Transferencia',
                      'Tarjeta de Débito',
                      'Tarjeta de Crédito',
                      ...paymentMethods
                        .filter((pm) => pm.enabled && !pm.name.toLowerCase().includes('a crédito'))
                        .map((pm) => pm.name),
                    ])
                  ).map((mName) => (
                    <option key={mName} value={mName}>
                      {mName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="p-3 rounded-xl bg-carbon-50 border border-carbon-200/70 text-xs flex items-center justify-between">
                <span className="text-carbon-500">Caja destino</span>
                <span className="font-bold text-carbon-900">
                  {resolvedActiveRegisterName} ({activeBranchName})
                </span>
              </div>
              <div className="text-center pt-1">
                <p className="text-[11px] text-carbon-500">Adeudado</p>
                <p className="text-base font-extrabold text-carbon-950 tabular-nums">
                  {formatMXN(collectSale ? round2(collectSale.total - collectSale.paidAmount) : stats.totalDebt)}
                </p>
              </div>
            </div>
          )}
        </ResponsiveModal>

        <CustomerFormModal
          open={formOpen}
          customer={editingCustomer}
          initialTab={formInitialTab}
          onClose={() => setFormOpen(false)}
          onSaved={() => onNotify('Datos del cliente actualizados.')}
        />

        <ConfirmModal
          open={deleteConfirm}
          onClose={() => setDeleteConfirm(false)}
          title="¿Eliminar cliente?"
          message={`Se eliminará a "${fullName}" del directorio.`}
          confirmLabel="Eliminar"
          tone="danger"
          onConfirm={() => {
            deleteCustomer(selectedCustomer.id);
            setSelectedId(null);
            onNotify(`Cliente "${fullName}" eliminado.`);
          }}
        />

        {/* Recordatorio WhatsApp */}
        <ResponsiveModal
          open={Boolean(reminderCustomer)}
          onClose={() => setReminderCustomer(null)}
          title="Enviar por WhatsApp"
          maxWidth="max-w-sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setReminderCustomer(null)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={sendReminderNow}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Enviar Recordatorio
              </button>
            </>
          }
        >
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">WhatsApp</label>
            <div className="flex rounded-xl border border-carbon-200 overflow-hidden">
              <span className="px-3 py-2 bg-carbon-50 text-xs font-semibold border-r border-carbon-200">🇲🇽 +52</span>
              <input
                type="tel"
                value={reminderPhone}
                onChange={(e) => setReminderPhone(e.target.value)}
                className="flex-1 px-3 py-2 text-sm focus:outline-none"
              />
            </div>
          </div>
        </ResponsiveModal>
      </div>
    );
  }

  /* ================================================================== */
  /* VISTA PRINCIPAL: DIRECTORIO, COBRANZA, PORTAL Y MONEDERO           */
  /* ================================================================== */
  const customersWithDebt = customers.filter((c) => getCustomerStats(c.id, sales).totalDebt > 0);
  const bankConfigured = Boolean(bankTransferInfo.clabe.trim());

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">
            {tab === 'portal'
              ? 'Portal de Clientes'
              : tab === 'monedero'
                ? 'Monedero Electrónico'
                : tab === 'cobranza'
                  ? 'Cobranza y Cuentas por Cobrar'
                  : 'Clientes'}
          </h1>
          <p className="text-xs text-carbon-500">
            Directorio unificado, crédito, recordatorios por WhatsApp, monedero y portal exclusivo.
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              { id: 'directorio', label: 'Directorio' },
              { id: 'cobranza', label: `Cobranza (${customersWithDebt.length})` },
              { id: 'portal', label: 'Portal de Clientes' },
              { id: 'monedero', label: 'Monedero' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-carbon-950 text-white'
                  : 'bg-white border border-carbon-200 text-carbon-600 hover:text-carbon-950'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---- TAB: PORTAL DE CLIENTES (Páginas 13–15) ---- */}
      {tab === 'portal' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setPreviewPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" /> Previsualizar Portal
            </button>
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/portal`;
                navigator.clipboard?.writeText(url);
                onNotify('Enlace general del Portal de Clientes copiado al portapapeles.');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" /> Compartir Portal
            </button>
          </div>

          <div className="premium-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-carbon-950 to-emerald-950 text-white">
            <div className="space-y-1">
              <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[10px] font-bold">
                Nuevo Portal de Clientes
              </span>
              <h2 className="font-display text-lg font-bold">Permite a tus clientes ver sus deudas y pagarlas</h2>
              <p className="text-xs text-carbon-300">
                Envía recordatorios por WhatsApp para que revisen sus compras, cotizaciones y suban su comprobante de pago.
              </p>
            </div>
            <Sparkles className="h-10 w-10 text-emerald-400 shrink-0 hidden sm:block" />
          </div>

          {!bankConfigured && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-950">Agrega los datos de transferencia bancaria</p>
                  <p className="text-amber-800/80">
                    Carga tu cuenta para que tus clientes puedan realizarte transferencias desde el portal.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBankDraft(bankTransferInfo);
                  setBankModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-xs font-bold text-amber-950 hover:bg-amber-100 cursor-pointer"
              >
                Completar Datos
              </button>
            </div>
          )}

          {/* Deudas de Clientes */}
          <div className="premium-card rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-carbon-950">Deudas de Clientes</h3>
            {customersWithDebt.length === 0 ? (
              <p className="text-xs text-carbon-400 py-4 text-center">No hay clientes con deudas pendientes.</p>
            ) : (
              <div className="divide-y divide-carbon-100">
                {customersWithDebt.map((c) => {
                  const st = getCustomerStats(c.id, sales);
                  return (
                    <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="h-9 w-9 rounded-full bg-carbon-100 flex items-center justify-center text-carbon-600">
                          <User className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-xs font-bold text-carbon-950">
                            {formatMXN(st.totalDebt)} adeudados{' '}
                            {st.overdueDebt > 0 && (
                              <span className="ml-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px]">
                                {formatMXN(st.overdueDebt)} vencidos
                              </span>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => setSelectedId(c.id)}
                            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            {getCustomerFullName(c)}
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openWhatsAppReminder(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-800 hover:bg-emerald-50 cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Enviar Recordatorio
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="premium-card rounded-2xl p-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-carbon-950">Datos de Transferencia</p>
                <p className="text-[11px] text-carbon-500 mt-0.5">
                  {bankConfigured ? `${bankTransferInfo.bank} · CLABE ${bankTransferInfo.clabe}` : 'Tus clientes podrán ver tu CLABE y adjuntar comprobante.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBankDraft(bankTransferInfo);
                  setBankModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer shrink-0"
              >
                {bankConfigured ? 'Editar' : 'Completar'}
              </button>
            </div>

            <div className="premium-card rounded-2xl p-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-carbon-950">Autofacturar Compras</p>
                <p className="text-[11px] text-carbon-500 mt-0.5">
                  Configura los sellos fiscales de tus sucursales para que tus clientes se autofacturen.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenFiscalConfig}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-bold text-carbon-800 hover:bg-carbon-50 cursor-pointer shrink-0"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Gestionar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- TAB: MONEDERO ELECTRÓNICO (Página 16) ---- */}
      {tab === 'monedero' && (
        <div className="premium-card rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-4">
            <div>
              <h2 className="font-display text-lg font-extrabold text-carbon-950">
                ¡Ofrece recompensas a tus clientes para que regresen!
              </h2>
              <p className="text-xs text-carbon-500 mt-1">
                Cada vez que un cliente registrado compra, acumula un porcentaje en su monedero electrónico.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-carbon-800">Porcentaje a Otorgar:</p>
              {[1, 2, 3].map((pct) => (
                <label
                  key={pct}
                  className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer text-xs font-semibold ${
                    walletConfig.cashbackPercent === pct
                      ? 'border-emerald-500 bg-emerald-50/40 text-carbon-950'
                      : 'border-carbon-200 text-carbon-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="walletPct"
                    checked={walletConfig.cashbackPercent === pct}
                    onChange={() => {
                      updateWalletConfig({ cashbackPercent: pct });
                      setCustomWalletPct(String(pct));
                    }}
                    className="accent-emerald-600"
                  />
                  {pct}% de sus compras
                </label>
              ))}
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs text-carbon-600">Personalizado (%):</span>
                <input
                  type="number"
                  min={0.5}
                  max={50}
                  step="0.5"
                  value={customWalletPct}
                  onChange={(e) => {
                    setCustomWalletPct(e.target.value);
                    const n = Number(e.target.value);
                    if (n > 0) updateWalletConfig({ cashbackPercent: n });
                  }}
                  className="w-20 rounded-xl border border-carbon-200 px-2.5 py-1.5 text-xs font-bold text-center tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = !walletConfig.enabled;
                updateWalletConfig({ enabled: next });
                onNotify(next ? 'Monedero Electrónico activado en tu tienda.' : 'Monedero Electrónico pausado.');
              }}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                walletConfig.enabled
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-carbon-950 text-white hover:bg-emerald-600'
              }`}
            >
              {walletConfig.enabled ? 'Pausar Monedero Electrónico' : 'Activar Monedero Electrónico'}
            </button>
          </div>

          <div className="rounded-2xl carbon-surface text-white p-6 space-y-5">
            <div className="flex items-center gap-3">
              <span className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center text-emerald-400">
                <DollarSign className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs text-carbon-400">Tus clientes gastan</p>
                <p className="text-lg font-extrabold tabular-nums">$100.00</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="h-9 w-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                <Wallet className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs text-carbon-400">Reciben en Monedero</p>
                <p className="text-lg font-extrabold text-emerald-400 tabular-nums">
                  {formatMXN(walletConfig.cashbackPercent)}
                </p>
              </div>
            </div>
            <div className="pt-2 border-t border-white/10 text-xs text-carbon-300">
              Estado actual:{' '}
              <strong className={walletConfig.enabled ? 'text-emerald-400' : 'text-amber-300'}>
                {walletConfig.enabled ? 'Activo' : 'Desactivado'}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* ---- TAB: DIRECTORIO / COBRANZA (Páginas 1, 3–4) ---- */}
      {(tab === 'directorio' || tab === 'cobranza') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Importar Clientes
            </button>
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Exportar
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingCustomer(null);
                setFormInitialTab('basic');
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar Cliente
            </button>
          </div>

          <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar por nombre, teléfono, email o razón social…"
                className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  activeFilterCount > 0 ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-carbon-200 bg-white text-carbon-700'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filtrar {activeFilterCount > 0 && `(${activeFilterCount})`}
              </button>
              <div className="relative flex items-center">
                <ArrowUpDown className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as typeof sort)}
                  className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold text-carbon-700"
                >
                  <option value="name">Nombre (A - Z)</option>
                  <option value="debt">Mayor Deuda</option>
                  <option value="sales">Más Ventas</option>
                </select>
              </div>
            </div>
          </div>

          <div className="premium-card rounded-2xl overflow-hidden">
            {filteredCustomers.length === 0 ? (
              <div className="py-12 text-center text-xs text-carbon-500">No se encontraron clientes.</div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                      <tr>
                        <th className="w-10 px-4 py-3 text-left">
                          <input
                            type="checkbox"
                            checked={selectedIds.length === filteredCustomers.length && filteredCustomers.length > 0}
                            onChange={() =>
                              setSelectedIds(
                                selectedIds.length === filteredCustomers.length ? [] : filteredCustomers.map((c) => c.id)
                              )
                            }
                            className="accent-emerald-600"
                          />
                        </th>
                        <th className="text-left px-3 py-3 font-semibold">Nombre</th>
                        <th className="text-left px-3 py-3 font-semibold">Teléfono</th>
                        <th className="text-left px-3 py-3 font-semibold">Email</th>
                        <th className="text-right px-3 py-3 font-semibold">Cantidad de Ventas</th>
                        <th className="text-right px-5 py-3 font-semibold">Deuda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-carbon-100">
                      {filteredCustomers.map((c) => {
                        const st = getCustomerStats(c.id, sales);
                        return (
                          <tr key={c.id} className="hover:bg-carbon-50 cursor-pointer">
                            <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(c.id)}
                                onChange={() =>
                                  setSelectedIds((prev) =>
                                    prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                                  )
                                }
                                className="accent-emerald-600"
                              />
                            </td>
                            <td className="px-3 py-3 font-bold text-emerald-700" onClick={() => setSelectedId(c.id)}>
                              {getCustomerFullName(c)}
                            </td>
                            <td className="px-3 py-3 font-mono text-carbon-600" onClick={() => setSelectedId(c.id)}>
                              {c.phone || '—'}
                            </td>
                            <td className="px-3 py-3 text-carbon-600" onClick={() => setSelectedId(c.id)}>
                              {c.email || '—'}
                            </td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums" onClick={() => setSelectedId(c.id)}>
                              {st.count}
                            </td>
                            <td
                              className={`px-5 py-3 text-right font-extrabold tabular-nums ${
                                st.totalDebt > 0 ? 'text-rose-600' : 'text-carbon-400'
                              }`}
                              onClick={() => setSelectedId(c.id)}
                            >
                              {st.totalDebt > 0 ? formatMXN(st.totalDebt) : '$0.00'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-carbon-100">
                  {filteredCustomers.map((c) => {
                    const st = getCustomerStats(c.id, sales);
                    return (
                      <div
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className="p-4 flex items-center justify-between gap-3 active:bg-carbon-50 cursor-pointer"
                      >
                        <div>
                          <p className="text-sm font-bold text-carbon-950">{getCustomerFullName(c)}</p>
                          <p className="text-[11px] text-carbon-500">{c.phone || c.email || 'Sin contacto'}</p>
                        </div>
                        <div className="text-right">
                          <p className={`text-sm font-extrabold tabular-nums ${st.totalDebt > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {st.totalDebt > 0 ? formatMXN(st.totalDebt) : 'Al día'}
                          </p>
                          <p className="text-[11px] text-carbon-400">{st.count} venta(s)</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Filter Drawer Clientes (Página 4) */}
      <FilterDrawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        activeCount={activeFilterCount}
        onClear={() => setFilters({ priceList: '', wallet: '', debt: '' })}
      >
        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <label className="block text-xs font-bold text-carbon-900">Lista de Precio</label>
          <select
            value={filters.priceList}
            onChange={(e) => setFilters((f) => ({ ...f, priceList: e.target.value }))}
            className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
          >
            <option value="">Todas las listas</option>
            <option value="Público">Público</option>
            <option value="Mayoreo (6+)">Mayoreo (6+)</option>
          </select>
        </div>

        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <p className="text-xs font-bold text-carbon-900">Saldo en Monedero</p>
          <div className="flex gap-2">
            {(
              [
                { v: 'with', l: 'Con Saldo' },
                { v: 'without', l: 'Sin Saldo' },
              ] as const
            ).map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, wallet: f.wallet === o.v ? '' : o.v }))}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  filters.wallet === o.v ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white text-carbon-700 border-carbon-200'
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <p className="text-xs font-bold text-carbon-900">Estado de Deuda</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { v: 'none', l: 'Sin deuda' },
                { v: 'overdue', l: 'Deuda Vencida' },
                { v: 'current', l: 'Deuda no Vencida' },
              ] as const
            ).map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, debt: f.debt === o.v ? '' : o.v }))}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  filters.debt === o.v ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white text-carbon-700 border-carbon-200'
                }`}
              >
                {o.l}
              </button>
            ))}
          </div>
        </div>
      </FilterDrawer>

      {/* Modals de Exportar / Importar Clientes (Página 3) */}
      <ResponsiveModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Descargar Clientes"
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setExportOpen(false)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                const list =
                  exportScope === 'selected'
                    ? customers.filter((c) => selectedIds.includes(c.id))
                    : exportScope === 'search'
                      ? filteredCustomers
                      : customers;
                downloadCsv(
                  `puntualpos-clientes-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Nombre', 'Teléfono', 'Email', 'RFC', 'Ventas', 'Deuda'],
                  list.map((c) => {
                    const st = getCustomerStats(c.id, sales);
                    return [getCustomerFullName(c), c.phone, c.email, c.billing?.rfc || '', st.count, st.totalDebt];
                  })
                );
                onNotify(`Se exportaron ${list.length} cliente(s).`);
                setExportOpen(false);
              }}
              className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              Descargar
            </button>
          </>
        }
      >
        <div className="space-y-2.5">
          {[
            { id: 'all' as const, label: 'Todos los clientes', count: customers.length, disabled: false },
            { id: 'selected' as const, label: 'Clientes seleccionados', count: selectedIds.length, disabled: selectedIds.length === 0 },
            { id: 'search' as const, label: 'Clientes en tu búsqueda actual', count: filteredCustomers.length, disabled: false },
          ].map((o) => (
            <label
              key={o.id}
              className={`flex items-center justify-between p-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                o.disabled ? 'opacity-40 cursor-not-allowed border-carbon-100' : exportScope === o.id ? 'border-emerald-500 bg-emerald-50/40' : 'border-carbon-200'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <input
                  type="radio"
                  disabled={o.disabled}
                  checked={exportScope === o.id}
                  onChange={() => setExportScope(o.id)}
                  className="accent-emerald-600"
                />
                {o.label}
              </span>
              <span className="text-carbon-500">({o.count})</span>
            </label>
          ))}
        </div>
      </ResponsiveModal>

      <ResponsiveModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Importar Clientes desde CSV"
        maxWidth="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => setImportOpen(false)}
            className="px-4 py-2 rounded-xl border border-carbon-200 text-carbon-700 text-xs font-bold hover:bg-carbon-50 cursor-pointer"
          >
            Cerrar
          </button>
        }
      >
        <div className="space-y-4 text-xs text-carbon-600">
          <p>Descarga la plantilla CSV, agrega tus clientes (Nombre, Apellido, Teléfono, Email, RFC) y súbela aquí para importarlos realmente.</p>
          <button
            type="button"
            onClick={() =>
              downloadCsv('plantilla-clientes-puntualpos.csv', ['Nombre', 'Apellido', 'Telefono', 'Email', 'RFC'], [
                ['Ana', 'Martínez', '5512345678', 'ana@correo.mx', 'MAAA900101XXX'],
              ])
            }
            className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:underline cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Descargar Plantilla de Clientes
          </button>
          <label className="block rounded-xl border-2 border-dashed border-carbon-300 hover:border-emerald-500 p-4 text-center cursor-pointer transition-colors">
            <Upload className="h-5 w-5 text-carbon-400 mx-auto mb-1.5" />
            <span className="font-bold text-carbon-800 block">Seleccionar archivo .CSV</span>
            <span className="text-[11px] text-carbon-500">Se omitirá la primera fila de encabezados</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const text = String(reader.result || '');
                  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                  let count = 0;
                  for (const line of lines.slice(1)) {
                    const cols = parseCsvLine(line);
                    const firstName = cols[0] || '';
                    if (!firstName) continue;
                    const lastName = cols[1] || '';
                    const phone = cols[2] || '';
                    const email = cols[3] || '';
                    const rfc = (cols[4] || '').toUpperCase();
                    addCustomer({
                      firstName,
                      lastName,
                      phone,
                      email,
                      billing: rfc ? { rfc, razonSocial: `${firstName} ${lastName}`.trim(), taxRegime: '616', postalCode: '' } : undefined,
                    });
                    count++;
                  }
                  onNotify(
                    count > 0
                      ? `Se importaron ${count} cliente(s) correctamente desde ${file.name}.`
                      : 'No se encontraron filas válidas en el archivo CSV.'
                  );
                  setImportOpen(false);
                };
                reader.readAsText(file);
              }}
            />
          </label>
        </div>
      </ResponsiveModal>

      {/* Modal Previsualizar Portal (Página 14) */}
      <ResponsiveModal
        open={previewPickerOpen}
        onClose={() => setPreviewPickerOpen(false)}
        title="Elige el Cliente a Previsualizar"
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <input
            type="text"
            value={previewSearch}
            onChange={(e) => setPreviewSearch(e.target.value)}
            placeholder="Buscar por nombre, teléfono, email o razón social…"
            className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
          />
          <div className="divide-y divide-carbon-100 max-h-64 overflow-y-auto">
            {customers
              .filter((c) => getCustomerFullName(c).toLowerCase().includes(previewSearch.toLowerCase()))
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setPreviewPickerOpen(false);
                    window.open(`/portal/${c.id}`, '_blank');
                  }}
                  className="w-full py-3 px-2 flex items-center gap-3 hover:bg-carbon-50 rounded-xl text-left cursor-pointer"
                >
                  <span className="h-8 w-8 rounded-full bg-carbon-100 flex items-center justify-center text-carbon-600">
                    <User className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-carbon-950">{getCustomerFullName(c)}</p>
                    <p className="text-[11px] text-carbon-500">{c.phone}</p>
                  </div>
                </button>
              ))}
          </div>
        </div>
      </ResponsiveModal>

      {/* Modal Datos de Transferencia (Página 15) */}
      <ResponsiveModal
        open={bankModalOpen}
        onClose={() => setBankModalOpen(false)}
        title="Datos de Transferencia"
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setBankModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                updateBankTransferInfo(bankDraft);
                setBankModalOpen(false);
                onNotify('Datos de transferencia guardados para el Portal de Clientes.');
              }}
              className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              Guardar
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">CLABE</label>
            <input
              type="text"
              maxLength={18}
              value={bankDraft.clabe}
              onChange={(e) => setBankDraft({ ...bankDraft, clabe: e.target.value })}
              placeholder="Ej.: 002010077777777771"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Titular de la cuenta</label>
            <input
              type="text"
              value={bankDraft.holder}
              onChange={(e) => setBankDraft({ ...bankDraft, holder: e.target.value })}
              placeholder="Opcional"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Banco</label>
              <input
                type="text"
                value={bankDraft.bank}
                onChange={(e) => setBankDraft({ ...bankDraft, bank: e.target.value })}
                placeholder="Ej: BBVA, Santander"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Número de Cuenta</label>
              <input
                type="text"
                value={bankDraft.accountNumber}
                onChange={(e) => setBankDraft({ ...bankDraft, accountNumber: e.target.value })}
                placeholder="Opcional"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Comentarios</label>
            <textarea
              rows={2}
              maxLength={250}
              value={bankDraft.comments}
              onChange={(e) => setBankDraft({ ...bankDraft, comments: e.target.value })}
              placeholder="Opcional"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </ResponsiveModal>

      {/* Formulario maestro único de Cliente */}
      <CustomerFormModal
        open={formOpen}
        customer={editingCustomer}
        initialTab={formInitialTab}
        onClose={() => setFormOpen(false)}
        onSaved={(saved) => onNotify(`Cliente "${getCustomerFullName(saved)}" guardado.`)}
      />

      {/* Modal Recordatorio WhatsApp desde lista */}
      <ResponsiveModal
        open={Boolean(reminderCustomer)}
        onClose={() => setReminderCustomer(null)}
        title="Enviar por WhatsApp"
        maxWidth="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setReminderCustomer(null)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={sendReminderNow}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
            >
              Enviar Recordatorio
            </button>
          </>
        }
      >
        <div>
          <label className="block text-xs font-semibold text-carbon-700 mb-1">WhatsApp</label>
          <div className="flex rounded-xl border border-carbon-200 overflow-hidden">
            <span className="px-3 py-2 bg-carbon-50 text-xs font-semibold border-r border-carbon-200">🇲🇽 +52</span>
            <input
              type="tel"
              value={reminderPhone}
              onChange={(e) => setReminderPhone(e.target.value)}
              className="flex-1 px-3 py-2 text-sm focus:outline-none"
            />
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
