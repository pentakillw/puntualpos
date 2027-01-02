import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  FileCheck2,
  FileCode2,
  FileText,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadCsv,
  formatMXN,
  formatShortDate,
  getProductMinStock,
  getProductPublicPrice,
  getProductReservedStock,
  getProductTotalStock,
  openPrintableDocument,
  round2,
  useInventory,
  type BranchName,
} from '../../data/inventoryStore';
import {
  SAT_CFDI_USES,
  SAT_PAYMENT_FORMS,
  SAT_TAX_REGIMES,
  getCustomerFullName,
  useBusiness,
  type Customer,
  type InvoiceRecord,
  type SaleRecord,
} from '../../data/businessStore';
import { usePreferences, useTenantBranches, type CustomerPreferences, type GeneralPreferences, type ProductPreferences } from '../../data/preferencesStore';
import { ConfirmModal, ProductAvatar, ResponsiveModal } from '../inventory/ui';
import { CustomerFormModal } from '../sales/CustomerFormModal';

import { useAuth } from '../../data/authStore';
import { supabase } from '../../lib/supabase';

export type InvoicesTab = 'emitidas' | 'globales' | 'csd';

function downloadInvoiceXml(inv: InvoiceRecord & { xmlContent?: string; xmlUrl?: string }) {
  // Si el PAC devolvió una URL oficial de XML o el XML timbrado real, usarlo directamente
  if (inv.xmlUrl) {
    window.open(inv.xmlUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  const emitterName =
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('puntual_business_name') : null) ||
    'MI NEGOCIO';
  const xml =
    inv.xmlContent && inv.xmlContent.includes('<cfdi:Comprobante')
      ? inv.xmlContent
      : `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante Version="4.0" Folio="${inv.folio}" Fecha="${inv.date}" Total="${inv.total.toFixed(2)}" Moneda="MXN" TipoDeComprobante="I">
  <cfdi:Emisor Nombre="${emitterName.toUpperCase()}" RegimenFiscal="601" />
  <cfdi:Receptor Rfc="${inv.customerRfc}" Nombre="${inv.customerName}" UsoCFDI="${inv.cfdiUse.slice(0, 3)}" />
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital UUID="${inv.uuid}" />
  </cfdi:Complemento>
</cfdi:Comprobante>`;
  const blob = new Blob([xml], { type: 'application/xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${inv.folio}-${inv.uuid.slice(0, 8)}.xml`;
  a.click();
  URL.revokeObjectURL(url);
}

function openInvoicePdf(
  inv: InvoiceRecord,
  opts?: {
    general?: GeneralPreferences;
    customerPrefs?: CustomerPreferences;
    productPrefs?: ProductPreferences;
  }
) {
  const bizName = opts?.general?.businessName;
  const logoHtml = opts?.general?.logoUrl
    ? `<img src="${opts.general.logoUrl}" alt="${bizName || ''}" style="max-height:48px;object-fit:contain;margin-bottom:8px" />`
    : '';
  const contactLine = [opts?.general?.email, opts?.general?.phone].filter(Boolean).join(' · ');
  const portalUrl =
    typeof window !== 'undefined' && inv.customerId
      ? `${window.location.origin}/portal/${inv.customerId}`
      : typeof window !== 'undefined'
        ? `${window.location.origin}/portal/demo`
        : '';
  const qrHtml =
    opts?.customerPrefs?.showPortalQrInPdfs && portalUrl
      ? `<div style="margin-top:18px;padding-top:14px;border-top:1px dashed #d4d4d8;display:flex;align-items:center;gap:14px">
          <img src="https://api.qrserver.com/v1/create-qr-code/?size=96x96&data=${encodeURIComponent(portalUrl)}" alt="QR Portal" style="width:76px;height:76px;border:1px solid #e4e4e7;border-radius:6px;padding:3px" />
          <div class="muted"><strong style="color:#121214">Portal de Clientes</strong><br/>Escanea para consultar tu historial y descargar comprobantes.<br/><span style="font-family:monospace;font-size:10px">${portalUrl}</span></div>
         </div>`
      : '';
  const lotsNote = opts?.productPrefs?.showLotsOnInvoices
    ? `<p class="muted" style="margin-top:10px"><strong>Control de Lotes (${opts.productPrefs.lotExitMode === 'auto' ? 'FEFO Automático' : 'Selección Manual'}):</strong> Lotes asignados conforme a existencias de ${inv.branch}.</p>`
    : '';

  openPrintableDocument(
    `Factura CFDI 4.0 · ${inv.folio}`,
    `${logoHtml}
     ${contactLine ? `<p class="muted" style="margin-top:0">${contactLine}</p>` : ''}
     <p><span class="badge">${inv.status}</span></p>
     <p><strong>Folio Fiscal (UUID):</strong> ${inv.uuid}</p>
     <p><strong>Receptor:</strong> ${inv.customerName} (${inv.customerRfc})</p>
     <p><strong>Uso de CFDI:</strong> ${inv.cfdiUse} · <strong>Forma de Pago:</strong> ${inv.paymentMethod}</p>
     <div class="totals"><div class="grand"><span>Total Facturado</span><span>${formatMXN(inv.total)}</span></div></div>
     ${lotsNote}
     ${inv.footerNote ? `<p class="muted" style="margin-top:16px">${inv.footerNote}</p>` : ''}
     ${qrHtml}`,
    bizName
  );
}

/* ------------------------------------------------------------------ */
/* Módulo de Facturación CFDI 4.0, Globales y Sellos CSD (Págs 36–46)  */
/* ------------------------------------------------------------------ */

export function InvoicesModule({
  initialTab = 'emitidas',
  initialSaleIdToInvoice,
  onNotify,
  onOpenPosNewSale,
}: {
  initialTab?: InvoicesTab;
  initialSaleIdToInvoice?: string;
  onNotify: (msg: string) => void;
  onOpenPosNewSale: () => void;
}) {
  const {
    customers,
    sales,
    invoices,
    branchFiscalConfigs,
    emitInvoice,
    cancelInvoice,
    updateBranchFiscalConfig,
  } = useBusiness();
  const { general, customerPrefs, productPrefs } = usePreferences();

  const [tab, setTab] = useState<InvoicesTab>(initialTab);
  const [query, setQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<'all' | BranchName>('all');

  // Flujo Nueva Factura
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [pickSaleOpen, setPickSaleOpen] = useState(false);
  const [pickSaleSearch, setPickSaleSearch] = useState('');
  const [saleDetailForInvoice, setSaleDetailForInvoice] = useState<SaleRecord | null>(
    initialSaleIdToInvoice ? sales.find((s) => s.id === initialSaleIdToInvoice) ?? null : null
  );
  const [emitModalSale, setEmitModalSale] = useState<SaleRecord | null>(null);
  const [selectedClientId, setSelectedClientId] = useState<string>('general');
  const [cfdiUse, setCfdiUse] = useState(SAT_CFDI_USES[0]);
  const [emitDate, setEmitDate] = useState(new Date().toISOString().slice(0, 10));
  const [emitPayMethod, setEmitPayMethod] = useState('Efectivo');
  const [footerNote, setFooterNote] = useState('');
  const [confirmEmitOpen, setConfirmEmitOpen] = useState(false);
  const [createdInvoice, setCreatedInvoice] = useState<InvoiceRecord | null>(null);
  const [dlMenuOpen, setDlMenuOpen] = useState(false);
  const [sendMenuOpen, setSendMenuOpen] = useState(false);

  // Cliente sin RFC -> abre el MISMO CustomerFormModal en pestaña Datos de Facturación (Página 40)
  const [missingRfcCustomer, setMissingRfcCustomer] = useState<Customer | null>(null);

  const { organizationId } = useAuth();
  const { branchList, defaultBranch } = useTenantBranches();
  const [csdCerFile, setCsdCerFile] = useState<{ name: string; base64: string } | null>(null);
  const [csdKeyFile, setCsdKeyFile] = useState<{ name: string; base64: string } | null>(null);
  const [csdPassword, setCsdPassword] = useState('');
  const [csdPacKey, setCsdPacKey] = useState('');
  const [csdUploading, setCsdUploading] = useState(false);

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = typeof reader.result === 'string' ? reader.result : '';
        resolve(str.includes(',') ? str.split(',')[1] : str);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
      reader.readAsDataURL(file);
    });
  // Facturas Globales
  const [globalBranch, setGlobalBranch] = useState<BranchName>(defaultBranch);
  const [periodDetailMonth, setPeriodDetailMonth] = useState<string | null>(null);
  const [globalMenuId, setGlobalMenuId] = useState<string | null>(null);

  // Configuración CSD por sucursal
  const [editingCsdBranch, setEditingCsdBranch] = useState<BranchName | null>(null);

  const uninvoicedSales = sales.filter((s) => !s.invoiceId);
  const globalBranchUninvoicedSales = sales.filter((s) => !s.invoiceId && s.branch === globalBranch);
  const hasRealCsd = branchFiscalConfigs.some((c) => c.csdLoaded);

  const startEmitForSale = (sale: SaleRecord) => {
    setSaleDetailForInvoice(null);
    setEmitModalSale(sale);
    setSelectedClientId(sale.customerId || 'general');
    setEmitPayMethod(sale.paymentMethod || 'Efectivo');
    setCfdiUse(sale.customerId ? SAT_CFDI_USES[1] : SAT_CFDI_USES[0]);
    setFooterNote('');
  };

  const handleClientChange = (cid: string) => {
    setSelectedClientId(cid);
    if (cid === 'general') {
      setCfdiUse(SAT_CFDI_USES[0]);
      return;
    }
    const cust = customers.find((c) => c.id === cid);
    if (cust && !cust.billing?.rfc) {
      setMissingRfcCustomer(cust);
    }
  };

  const doEmitInvoice = () => {
    if (!emitModalSale) return;
    const cust = selectedClientId === 'general' ? null : customers.find((c) => c.id === selectedClientId);
    const inv = emitInvoice({
      date: new Date(emitDate).toISOString(),
      branch: emitModalSale.branch,
      customerId: cust?.id,
      customerName: cust ? cust.billing?.razonSocial || getCustomerFullName(cust) : 'Público en General',
      customerRfc: cust?.billing?.rfc || 'XAXX010101000',
      type: 'Individual',
      saleIds: [emitModalSale.id],
      cfdiUse,
      paymentMethod: emitPayMethod,
      status: hasRealCsd ? 'Timbrada' : 'Factura de Prueba',
      total: emitModalSale.total,
      footerNote: footerNote.trim() || undefined,
    });
    setConfirmEmitOpen(false);
    setEmitModalSale(null);
    setCreatedInvoice(inv);
  };

  const months2026 = useMemo(() => {
    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
    ];
    const now = new Date();
    const list: string[] = [];
    for (let i = 0; i < 10; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      list.push(`${monthNames[d.getMonth()]} ${d.getFullYear()}`);
    }
    return list;
  }, []);
  const currentPeriodLabel = months2026[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">
            {tab === 'emitidas' ? 'Facturas CFDI 4.0' : tab === 'globales' ? 'Facturas Globales' : 'Sellos CSD por Sucursal'}
          </h1>
          <p className="text-xs text-carbon-500">
            Timbra ventas individuales, genera facturas globales al Público en General y administra tus certificados SAT.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'emitidas', label: 'Facturas emitidas' },
              { id: 'globales', label: 'Factura global' },
              { id: 'csd', label: 'Sellos CSD' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                tab === t.id ? 'bg-carbon-950 text-white' : 'bg-white border border-carbon-200 text-carbon-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---- TAB 1: FACTURAS EMITIDAS ---- */}
      {tab === 'emitidas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `puntualpos-facturas-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Número', 'Fecha', 'Cliente', 'RFC', 'Tipo', 'Estado', 'Total'],
                  invoices.map((i) => [i.folio, formatShortDate(i.date), i.customerName, i.customerRfc, i.type, i.status, i.total])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Exportar
            </button>
            <button
              type="button"
              onClick={() => setChoiceOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva Factura
            </button>
          </div>

          <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar por folio, cliente o RFC…"
                className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="relative flex items-center">
              <Building2 className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value as 'all' | BranchName)}
                className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold"
              >
                <option value="all">Todas las Sucursales</option>
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="premium-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Número</th>
                    <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                    <th className="text-left px-4 py-3 font-semibold">Cliente</th>
                    <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                    <th className="text-left px-4 py-3 font-semibold">Venta</th>
                    <th className="text-left px-4 py-3 font-semibold">Estado</th>
                    <th className="text-right px-5 py-3 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {invoices
                    .filter((i) => {
                      if (branchFilter !== 'all' && i.branch !== branchFilter) return false;
                      if (
                        query.trim() &&
                        !i.folio.toLowerCase().includes(query.toLowerCase()) &&
                        !i.customerName.toLowerCase().includes(query.toLowerCase())
                      )
                        return false;
                      return true;
                    })
                    .map((i) => (
                      <tr
                        key={i.id}
                        onClick={() => setCreatedInvoice(i)}
                        className="hover:bg-carbon-50 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-bold text-emerald-700">{i.folio}</td>
                        <td className="px-4 py-3 text-carbon-600">{formatShortDate(i.date)}</td>
                        <td className="px-4 py-3 font-semibold text-carbon-900">{i.customerName}</td>
                        <td className="px-4 py-3 text-carbon-600">{i.type}</td>
                        <td className="px-4 py-3 text-sky-700 font-semibold">{i.saleIds.length} venta(s)</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              i.status === 'Cancelada'
                                ? 'bg-rose-50 text-rose-700'
                                : i.status === 'Timbrada'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            {i.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-extrabold tabular-nums">{formatMXN(i.total)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---- TAB 2: FACTURAS GLOBALES (Páginas 45–46) ---- */}
      {tab === 'globales' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={globalBranch}
              onChange={(e) => setGlobalBranch(e.target.value as BranchName)}
              className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              {branchList.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            {globalBranchUninvoicedSales.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const total = round2(globalBranchUninvoicedSales.reduce((s, x) => s + x.total, 0));
                  const inv = emitInvoice({
                    date: new Date().toISOString(),
                    branch: globalBranch,
                    customerName: 'Público en General',
                    customerRfc: 'XAXX010101000',
                    type: 'Global',
                    saleIds: globalBranchUninvoicedSales.map((s) => s.id),
                    cfdiUse: 'S01 - Sin efectos fiscales',
                    paymentMethod: 'Efectivo',
                    status: hasRealCsd ? 'Timbrada' : 'Factura de Prueba',
                    total,
                    periodLabel: currentPeriodLabel,
                  });
                  setCreatedInvoice(inv);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Facturar {globalBranchUninvoicedSales.length} venta(s) de {globalBranch} ({currentPeriodLabel})
              </button>
            )}
          </div>

          <div className="premium-card rounded-2xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Período</th>
                  <th className="text-left px-4 py-3 font-semibold">Disponible a Facturar</th>
                  <th className="text-left px-4 py-3 font-semibold">Facturado</th>
                  <th className="text-left px-4 py-3 font-semibold">Facturas</th>
                  <th className="text-right px-5 py-3 font-semibold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-100">
                {months2026.map((m, idx) => {
                  const monthInvs = invoices.filter((i) => i.type === 'Global' && i.periodLabel === m);
                  const sumFact = round2(monthInvs.reduce((s, i) => s + i.total, 0));
                  return (
                    <tr key={m} className="hover:bg-carbon-50/70">
                      <td className="px-4 py-3 font-semibold text-carbon-900">{m}</td>
                      <td className="px-4 py-3 text-carbon-500">
                        {idx === 0 && uninvoicedSales.length > 0
                          ? `${uninvoicedSales.length} venta(s) pendientes`
                          : 'No tienes ventas facturables'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                            sumFact > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-carbon-100 text-carbon-500'
                          }`}
                        >
                          {formatMXN(sumFact)} facturados
                        </span>
                      </td>
                      <td className="px-4 py-3 text-carbon-600">
                        {monthInvs.length > 0 ? `${monthInvs.length} Factura(s)` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {monthInvs.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setPeriodDetailMonth(m)}
                            className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Ver Detalle
                          </button>
                        ) : (
                          <span className="text-carbon-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---- TAB 3: SELLOS CSD POR SUCURSAL (Páginas 15 y 37) ---- */}
      {tab === 'csd' && (
        <div className="space-y-4">
          <div className="premium-card rounded-2xl divide-y divide-carbon-100">
            {branchFiscalConfigs.map((cfg) => (
              <div key={cfg.branch} className="p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-carbon-950">{cfg.branch}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          cfg.csdLoaded ? 'bg-emerald-50 text-emerald-700' : 'bg-carbon-100 text-carbon-500'
                        }`}
                      >
                        {cfg.csdLoaded ? 'CSD Activo' : 'Sin Configurar'}
                      </span>
                    </div>
                    <p className="text-xs text-carbon-500">
                      {cfg.rfc ? `${cfg.razonSocial} · RFC ${cfg.rfc} · CP ${cfg.postalCode}` : 'Sin datos de facturación'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCsdBranch(cfg.branch)}
                  className="px-3.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-bold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
                >
                  Configurar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= MODALES DE FACTURACIÓN ================= */}

      {/* Nueva Factura: Elegir modo (Página 36) */}
      <ResponsiveModal
        open={choiceOpen}
        onClose={() => setChoiceOpen(false)}
        title="Nueva Factura"
        maxWidth="max-w-lg"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setChoiceOpen(false);
              setPickSaleOpen(true);
            }}
            className="p-5 rounded-2xl border border-carbon-200 hover:border-emerald-500 hover:bg-emerald-50/30 text-center space-y-2 transition cursor-pointer"
          >
            <RotateCcw className="h-6 w-6 text-emerald-600 mx-auto" />
            <p className="text-xs font-bold text-carbon-950">Facturar Venta Pasada</p>
            <p className="text-[11px] text-carbon-500">Elegirás una de tus ventas para generarle una factura.</p>
          </button>
          <button
            type="button"
            onClick={() => {
              setChoiceOpen(false);
              onOpenPosNewSale();
            }}
            className="p-5 rounded-2xl border border-carbon-200 hover:border-emerald-500 hover:bg-emerald-50/30 text-center space-y-2 transition cursor-pointer"
          >
            <Plus className="h-6 w-6 text-emerald-600 mx-auto" />
            <p className="text-xs font-bold text-carbon-950">Nueva Factura</p>
            <p className="text-[11px] text-carbon-500">
              Registra una venta en Caja y emite su factura CFDI al instante.
            </p>
          </button>
        </div>
      </ResponsiveModal>

      {/* Elegir venta pasada NO facturada (Página 37) */}
      <ResponsiveModal
        open={pickSaleOpen}
        onClose={() => setPickSaleOpen(false)}
        title="Elige la venta que deseas facturar"
        maxWidth="max-w-xl"
      >
        <div className="space-y-3">
          {!hasRealCsd && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/70 text-xs text-sky-900">
              Tu factura se emitirá en modo prueba. Para emitir facturas reales carga tus certificados{' '}
              <button
                type="button"
                onClick={() => {
                  setPickSaleOpen(false);
                  setTab('csd');
                }}
                className="font-bold underline cursor-pointer"
              >
                aquí
              </button>
              .
            </div>
          )}
          <input
            type="text"
            value={pickSaleSearch}
            onChange={(e) => setPickSaleSearch(e.target.value)}
            placeholder="Buscar por número de venta o cliente…"
            className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
          />
          <div className="divide-y divide-carbon-100 max-h-72 overflow-y-auto">
            {uninvoicedSales
              .filter(
                (s) =>
                  !pickSaleSearch.trim() ||
                  `#${s.number}`.includes(pickSaleSearch) ||
                  s.customerName.toLowerCase().includes(pickSaleSearch.toLowerCase())
              )
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setPickSaleOpen(false);
                    setSaleDetailForInvoice(s);
                  }}
                  className="w-full py-3 px-2 flex items-center justify-between hover:bg-carbon-50 rounded-xl text-xs cursor-pointer"
                >
                  <div className="text-left">
                    <p className="font-bold text-carbon-950">
                      Venta #{s.number} · {s.customerName}
                    </p>
                    <p className="text-[11px] text-carbon-500">{formatShortDate(s.date)}</p>
                  </div>
                  <span className="font-extrabold tabular-nums">{formatMXN(s.total)}</span>
                </button>
              ))}
          </div>
        </div>
      </ResponsiveModal>

      {/* Venta #N - Detalle de Facturas (Páginas 38 y 44) */}
      <ResponsiveModal
        open={Boolean(saleDetailForInvoice)}
        onClose={() => setSaleDetailForInvoice(null)}
        title={saleDetailForInvoice ? `Venta #${saleDetailForInvoice.number} - Detalle de Facturas` : ''}
        maxWidth="max-w-md"
      >
        {saleDetailForInvoice && (
          <div className="p-4 rounded-xl border border-carbon-200 flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="flex items-center gap-2">
                <p className="font-bold text-carbon-950">Venta #{saleDetailForInvoice.number}</p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    saleDetailForInvoice.invoiceId ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {saleDetailForInvoice.invoiceId ? 'Facturada' : 'No Facturada'}
                </span>
              </div>
              <p className="text-[11px] text-carbon-500 mt-0.5">
                {formatShortDate(saleDetailForInvoice.date)} · {formatMXN(saleDetailForInvoice.total)}
              </p>
            </div>
            {saleDetailForInvoice.invoiceId ? (
              <button
                type="button"
                onClick={() => {
                  const inv = invoices.find((i) => i.id === saleDetailForInvoice.invoiceId);
                  setSaleDetailForInvoice(null);
                  if (inv) setCreatedInvoice(inv);
                }}
                className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                Ver Factura
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startEmitForSale(saleDetailForInvoice)}
                className="px-3.5 py-1.5 rounded-lg bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                Facturar
              </button>
            )}
          </div>
        )}
      </ResponsiveModal>

      {/* Facturar Venta #N (Páginas 39–42) */}
      <ResponsiveModal
        open={Boolean(emitModalSale)}
        onClose={() => setEmitModalSale(null)}
        title={emitModalSale ? `Facturar Venta #${emitModalSale.number}` : ''}
        maxWidth="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                if (!emitModalSale) return;
                openPrintableDocument(
                  `Vista Previa Factura Venta #${emitModalSale.number}`,
                  `<p>Total: <strong>${formatMXN(emitModalSale.total)}</strong> · Uso CFDI: ${cfdiUse} · Método: ${emitPayMethod}</p>`
                );
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" /> Vista Previa
            </button>
            <button
              type="button"
              onClick={() => setConfirmEmitOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
            >
              <FileCheck2 className="h-3.5 w-3.5" /> Emitir Factura
            </button>
          </>
        }
      >
        <div className="space-y-3.5 text-xs">
          {!hasRealCsd && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/70 text-sky-900">
              Tu factura se emitirá en modo prueba. Carga tus certificados{' '}
              <button
                type="button"
                onClick={() => {
                  setEmitModalSale(null);
                  setTab('csd');
                }}
                className="font-bold underline cursor-pointer"
              >
                aquí
              </button>
              .
            </div>
          )}

          <div>
            <label className="block font-bold text-carbon-800 mb-1">Cliente</label>
            <select
              value={selectedClientId}
              onChange={(e) => handleClientChange(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="general">Público en General (XAXX010101000)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCustomerFullName(c)} {c.billing?.rfc ? `(${c.billing.rfc})` : '(Sin RFC)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-carbon-800 mb-1">Uso de CFDI</label>
            <select
              value={cfdiUse}
              onChange={(e) => setCfdiUse(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
            >
              {SAT_CFDI_USES.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-carbon-800 mb-1">Fecha de Emisión</label>
              <input
                type="date"
                value={emitDate}
                onChange={(e) => setEmitDate(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-bold text-carbon-800 mb-1">Método de Pago</label>
              <select
                value={emitPayMethod}
                onChange={(e) => setEmitPayMethod(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
              >
                {SAT_PAYMENT_FORMS.map((f) => (
                  <option key={f.code} value={f.label}>{f.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-carbon-800 mb-1">Nota al Pie</label>
            <textarea
              rows={2}
              value={footerNote}
              onChange={(e) => setFooterNote(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </ResponsiveModal>

      <ConfirmModal
        open={confirmEmitOpen}
        onClose={() => setConfirmEmitOpen(false)}
        title="¿Deseas emitir esta factura?"
        message="Al confirmar, la factura será timbrada y registrada ante el SAT."
        confirmLabel="Emitir Factura"
        tone="emerald"
        onConfirm={doEmitInvoice}
      />

      {/* ¡Listo! Factura Creada / Detalle de Factura (Páginas 43–44) */}
      <ResponsiveModal
        open={Boolean(createdInvoice)}
        onClose={() => setCreatedInvoice(null)}
        title={createdInvoice ? `Factura ${createdInvoice.folio}` : '¡Listo!'}
        maxWidth="max-w-md"
      >
        {createdInvoice && (
          <div className="space-y-4 text-center">
            <span className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <div>
              <h3 className="font-display text-base font-extrabold text-carbon-950">
                {createdInvoice.status === 'Cancelada' ? 'Factura Cancelada' : 'Tu factura está lista'}
              </h3>
              <p className="text-xs text-carbon-500 mt-0.5">
                {createdInvoice.customerName} · {createdInvoice.customerRfc} · {formatMXN(createdInvoice.total)}
              </p>
              <p className="text-[10px] font-mono text-carbon-400 mt-1">UUID: {createdInvoice.uuid}</p>
            </div>

            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDlMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Descargar Factura <ChevronDown className="h-3.5 w-3.5" />
                </button>
                {dlMenuOpen && (
                  <div className="absolute left-0 mt-1.5 w-44 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 text-left text-xs z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setDlMenuOpen(false);
                        openInvoicePdf(createdInvoice, { general, customerPrefs, productPrefs });
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> Descargar en PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDlMenuOpen(false);
                        downloadInvoiceXml(createdInvoice);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <FileCode2 className="h-3.5 w-3.5" /> Descargar en XML
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSendMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-bold text-carbon-800 cursor-pointer"
                >
                  Enviar Factura <ChevronDown className="h-3.5 w-3.5" />
                </button>
                {sendMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 text-left text-xs z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setSendMenuOpen(false);
                        window.open(
                          `https://wa.me/?text=${encodeURIComponent(`Tu factura ${createdInvoice.folio} (UUID ${createdInvoice.uuid}) por ${formatMXN(createdInvoice.total)} está lista.`)}`,
                          '_blank'
                        );
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Enviar por WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSendMenuOpen(false);
                        window.open(`mailto:?subject=Factura ${createdInvoice.folio}&body=UUID: ${createdInvoice.uuid}`);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5" /> Enviar por Email
                    </button>
                  </div>
                )}
              </div>
            </div>

            {createdInvoice.status !== 'Cancelada' && (
              <button
                type="button"
                onClick={() => {
                  cancelInvoice(createdInvoice.id);
                  setCreatedInvoice(null);
                  onNotify(`Factura ${createdInvoice.folio} cancelada.`);
                }}
                className="text-xs font-bold text-rose-600 hover:underline pt-2 cursor-pointer"
              >
                Cancelar Factura
              </button>
            )}
          </div>
        )}
      </ResponsiveModal>

      {/* Detalle del Período — Facturas Globales (Páginas 45–46) */}
      <ResponsiveModal
        open={Boolean(periodDetailMonth)}
        onClose={() => setPeriodDetailMonth(null)}
        title="Detalle del Período"
        subtitle={periodDetailMonth || ''}
        maxWidth="max-w-md"
      >
        {periodDetailMonth && (
          <div className="space-y-3">
            {invoices
              .filter((i) => i.type === 'Global' && i.periodLabel === periodDetailMonth)
              .map((inv) => (
                <div key={inv.id} className="p-4 rounded-xl border border-carbon-200 flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-carbon-950">{inv.folio}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        {inv.status}
                      </span>
                    </div>
                    <p className="font-extrabold text-sm mt-1 tabular-nums">{formatMXN(inv.total)}</p>
                    <p className="text-[11px] text-carbon-500">
                      {inv.saleIds.length} venta(s) · {inv.paymentMethod}
                    </p>
                  </div>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setGlobalMenuId(globalMenuId === inv.id ? null : inv.id)}
                      className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-950 cursor-pointer"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    {globalMenuId === inv.id && (
                      <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 z-30 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setGlobalMenuId(null);
                            openInvoicePdf(inv, { general, customerPrefs, productPrefs });
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5" /> Descargar en PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGlobalMenuId(null);
                            downloadInvoiceXml(inv);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                        >
                          <FileCode2 className="h-3.5 w-3.5" /> Descargar en XML
                        </button>
                        {inv.status !== 'Cancelada' && (
                          <button
                            type="button"
                            onClick={() => {
                              setGlobalMenuId(null);
                              cancelInvoice(inv.id);
                              onNotify(`Factura global ${inv.folio} cancelada.`);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-rose-50 text-rose-600 font-semibold cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" /> Cancelar Factura
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </ResponsiveModal>

      {/* Modal Configurar Sellos CSD */}
      <ResponsiveModal
        open={Boolean(editingCsdBranch)}
        onClose={() => {
          setEditingCsdBranch(null);
          setCsdCerFile(null);
          setCsdKeyFile(null);
          setCsdPassword('');
          setCsdPacKey('');
        }}
        title={`Sellos CSD · ${editingCsdBranch || ''}`}
        maxWidth="max-w-md"
        footer={
          <button
            type="button"
            disabled={csdUploading}
            onClick={async () => {
              if (!editingCsdBranch) return;
              const cfg = branchFiscalConfigs.find((c) => c.branch === editingCsdBranch);
              if (!cfg?.rfc?.trim() || cfg.rfc.trim().length < 12) {
                onNotify('Ingresa un RFC emisor válido (12 o 13 caracteres).');
                return;
              }
              if (csdCerFile && csdKeyFile && !csdPassword.trim()) {
                onNotify('Ingresa la contraseña de la llave privada (.key).');
                return;
              }
              setCsdUploading(true);
              try {
                if (supabase && organizationId && csdCerFile && csdKeyFile) {
                  const { data, error } = await supabase.functions.invoke('stamp-cfdi', {
                    body: {
                      action: 'upload_csd',
                      organizationId,
                      branch: editingCsdBranch,
                      rfc: cfg.rfc,
                      razonSocial: cfg.razonSocial,
                      taxRegime: cfg.taxRegime,
                      postalCode: cfg.postalCode,
                      cerFileName: csdCerFile.name,
                      keyFileName: csdKeyFile.name,
                      cerBase64: csdCerFile.base64,
                      keyBase64: csdKeyFile.base64,
                      password: csdPassword,
                      pacApiKey: csdPacKey.trim() || undefined,
                    },
                  });
                  if (error || !data?.ok) {
                    onNotify(data?.error || error?.message || 'No se pudieron subir los sellos CSD al PAC.');
                    return;
                  }
                  updateBranchFiscalConfig(editingCsdBranch, { csdLoaded: true });
                  onNotify(data.message || `Certificados CSD subidos y guardados para ${editingCsdBranch}.`);
                } else {
                  updateBranchFiscalConfig(editingCsdBranch, { csdLoaded: Boolean(cfg.csdLoaded || (csdCerFile && csdKeyFile)) });
                  onNotify(`Datos fiscales guardados para ${editingCsdBranch}.`);
                }
                setEditingCsdBranch(null);
                setCsdCerFile(null);
                setCsdKeyFile(null);
                setCsdPassword('');
                setCsdPacKey('');
              } finally {
                setCsdUploading(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-50 cursor-pointer"
          >
            {csdUploading ? 'Subiendo al PAC…' : 'Guardar y Subir Sellos CSD'}
          </button>
        }
      >
        {editingCsdBranch &&
          (() => {
            const cfg = branchFiscalConfigs.find((c) => c.branch === editingCsdBranch)!;
            return (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-carbon-700 mb-1">RFC Emisor</label>
                  <input
                    type="text"
                    value={cfg.rfc}
                    onChange={(e) => updateBranchFiscalConfig(editingCsdBranch, { rfc: e.target.value.toUpperCase() })}
                    placeholder="XAXX010101000"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-carbon-700 mb-1">Razón Social</label>
                  <input
                    type="text"
                    value={cfg.razonSocial}
                    onChange={(e) => updateBranchFiscalConfig(editingCsdBranch, { razonSocial: e.target.value })}
                    placeholder="MI TIENDA PRINCIPAL"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-carbon-700 mb-1">Régimen Fiscal</label>
                  <select
                    value={cfg.taxRegime}
                    onChange={(e) => updateBranchFiscalConfig(editingCsdBranch, { taxRegime: e.target.value })}
                    className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
                  >
                    {SAT_TAX_REGIMES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-carbon-700 mb-1">Código Postal</label>
                  <input
                    type="text"
                    maxLength={5}
                    value={cfg.postalCode}
                    onChange={(e) => updateBranchFiscalConfig(editingCsdBranch, { postalCode: e.target.value })}
                    placeholder="06700"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-mono"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <label className="p-3 rounded-xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 text-center cursor-pointer transition-colors">
                    <Upload className="h-4 w-4 mx-auto mb-1 text-emerald-600" />
                    <span className="block font-semibold text-carbon-800 truncate">
                      {csdCerFile ? csdCerFile.name : 'Certificado (.cer)'}
                    </span>
                    <input
                      type="file"
                      accept=".cer"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const base64 = await readFileAsBase64(file);
                        setCsdCerFile({ name: file.name, base64 });
                      }}
                    />
                  </label>
                  <label className="p-3 rounded-xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 text-center cursor-pointer transition-colors">
                    <Upload className="h-4 w-4 mx-auto mb-1 text-emerald-600" />
                    <span className="block font-semibold text-carbon-800 truncate">
                      {csdKeyFile ? csdKeyFile.name : 'Llave privada (.key)'}
                    </span>
                    <input
                      type="file"
                      accept=".key"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const base64 = await readFileAsBase64(file);
                        setCsdKeyFile({ name: file.name, base64 });
                      }}
                    />
                  </label>
                </div>
                <div>
                  <label className="block font-semibold text-carbon-700 mb-1">Contraseña de la llave privada (.key)</label>
                  <input
                    type="password"
                    value={csdPassword}
                    onChange={(e) => setCsdPassword(e.target.value)}
                    placeholder="Contraseña del CSD (se envía cifrada al PAC, nunca se guarda en texto plano)"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-carbon-700 mb-1">API Key PAC por sucursal (opcional)</label>
                  <input
                    type="password"
                    value={csdPacKey}
                    onChange={(e) => setCsdPacKey(e.target.value)}
                    placeholder="sk_live_... (dejar vacío para usar la clave global)"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-mono"
                  />
                </div>
              </div>
            );
          })()}
      </ResponsiveModal>

      {/* Reutilización del ÚNICO CustomerFormModal cuando un cliente no tiene RFC (Página 40) */}
      <CustomerFormModal
        open={Boolean(missingRfcCustomer)}
        customer={missingRfcCustomer}
        initialTab="billing"
        onClose={() => setMissingRfcCustomer(null)}
        onSaved={(updated) => {
          setSelectedClientId(updated.id);
          onNotify(`Datos fiscales de "${getCustomerFullName(updated)}" guardados.`);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Módulo de Reportes y Analítica Completa (Páginas 34–35)             */
/* ------------------------------------------------------------------ */

type ReportDrillId =
  | null
  | 'top_products'
  | 'sales_list'
  | 'by_payment'
  | 'by_category'
  | 'by_client'
  | 'money_movements'
  | 'stock_value'
  | 'low_stock'
  | 'purchases_list'
  | 'expenses_list';

export function ReportsModule({ onNotify }: { onNotify: (msg: string) => void }) {
  const { products, purchases } = useInventory();
  const { sales, moneyMovements } = useBusiness();
  const { branchList } = useTenantBranches();
  const { hasPermission, canAccessBranch, allSellers } = usePreferences();

  const canSeeCost = hasPermission('productos.ver_costo');
  const canSeeFinance = hasPermission('reportes.finanzas');
  const allowedBranches = useMemo(
    () => branchList.filter((b) => canAccessBranch(b)),
    [branchList, canAccessBranch]
  );

  const [branch, setBranch] = useState<'all' | BranchName>('all');
  const [range, setRange] = useState<'7' | '30' | '90'>('30');
  const [drill, setDrill] = useState<ReportDrillId>(null);

  const cutoffMs = useMemo(() => Date.now() - Number(range) * 24 * 60 * 60 * 1000, [range]);

  const filteredSales = useMemo(
    () =>
      sales.filter((s) => {
        if (!canAccessBranch(s.branch)) return false;
        if (branch !== 'all' && s.branch !== branch) return false;
        const ts = new Date(s.date).getTime();
        return Number.isNaN(ts) || ts >= cutoffMs;
      }),
    [sales, branch, cutoffMs, canAccessBranch]
  );

  const filteredMovements = useMemo(
    () =>
      moneyMovements.filter((m) => {
        if (!canAccessBranch(m.branch)) return false;
        if (branch !== 'all' && m.branch !== branch) return false;
        const ts = new Date(m.date).getTime();
        return Number.isNaN(ts) || ts >= cutoffMs;
      }),
    [moneyMovements, branch, cutoffMs, canAccessBranch]
  );

  const onlyPurchases = useMemo(
    () =>
      purchases.filter((p) => {
        if (p.kind !== 'compra') return false;
        if (!canAccessBranch(p.branch)) return false;
        if (branch !== 'all' && p.branch !== branch) return false;
        const ts = new Date(p.date).getTime();
        return Number.isNaN(ts) || ts >= cutoffMs;
      }),
    [purchases, branch, cutoffMs, canAccessBranch]
  );

  const onlyExpenses = useMemo(
    () =>
      purchases.filter((p) => {
        if (p.kind !== 'gasto') return false;
        if (!canAccessBranch(p.branch)) return false;
        if (branch !== 'all' && p.branch !== branch) return false;
        const ts = new Date(p.date).getTime();
        return Number.isNaN(ts) || ts >= cutoffMs;
      }),
    [purchases, branch, cutoffMs, canAccessBranch]
  );

  // Sparklines reales de 7 tramos dentro del rango seleccionado (7 / 30 / 90 días)
  const sparklines = useMemo(() => {
    const buckets = 7;
    const now = Date.now();
    const spanMs = Math.max(1, now - cutoffMs);
    const counts = new Array<number>(buckets).fill(0);
    const revs = new Array<number>(buckets).fill(0);
    const margins = new Array<number>(buckets).fill(0);

    for (const s of filteredSales) {
      const ts = new Date(s.date).getTime();
      const idx = Number.isNaN(ts)
        ? buckets - 1
        : Math.min(buckets - 1, Math.max(0, Math.floor(((ts - cutoffMs) / spanMs) * buckets)));
      counts[idx] += 1;
      revs[idx] += s.total;
      const saleCost = s.items.reduce((a, i) => a + i.unitCost * i.quantity, 0);
      margins[idx] += Math.max(0, s.total - saleCost);
    }

    const normalize = (arr: number[]) => {
      const max = Math.max(...arr, 0);
      if (max <= 0) return arr.map(() => 10);
      return arr.map((v) => Math.max(10, Math.round((v / max) * 100)));
    };

    return {
      count: normalize(counts),
      revenue: normalize(revs),
      margin: normalize(margins),
    };
  }, [filteredSales, cutoffMs]);

  const totalRevenue = round2(filteredSales.reduce((s, x) => s + x.total, 0));
  const totalCostSold = round2(
    filteredSales.reduce((s, x) => s + x.items.reduce((a, i) => a + i.unitCost * i.quantity, 0), 0)
  );
  const totalMargin = round2(totalRevenue - totalCostSold);
  const totalExpensesAmt = round2(onlyExpenses.reduce((s, e) => s + e.total, 0));
  const netProfit = round2(totalMargin - totalExpensesAmt);

  const bySeller = useMemo(() => {
    const rateByName = new Map<string, number>();
    allSellers.forEach((s) => rateByName.set(s.name.toLowerCase(), s.commissionPercent ?? 0));
    const map = new Map<string, { name: string; count: number; total: number; rate: number; commission: number }>();
    for (const s of filteredSales) {
      const name = s.seller || s.cashier || 'Sin vendedor';
      const rate = rateByName.get(name.toLowerCase()) ?? 0;
      const cur = map.get(name) || { name, count: 0, total: 0, rate, commission: 0 };
      cur.count += 1;
      cur.total = round2(cur.total + s.total);
      cur.commission = round2(cur.total * (rate / 100));
      map.set(name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredSales, allSellers]);

  const byClient = useMemo(() => {
    const map = new Map<string, { name: string; count: number; total: number }>();
    for (const s of filteredSales) {
      const key = s.customerId || s.customerName || 'Público en General';
      const cur = map.get(key) || { name: s.customerName || 'Público en General', count: 0, total: 0 };
      cur.count += 1;
      cur.total = round2(cur.total + s.total);
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredSales]);

  const byCategory = useMemo(() => {
    const map = new Map<string, { category: string; units: number; total: number }>();
    for (const s of filteredSales) {
      for (const it of s.items) {
        const prod = products.find((p) => p.id === it.productId);
        const cat = prod?.category || 'General';
        const cur = map.get(cat) || { category: cat, units: 0, total: 0 };
        cur.units += it.quantity;
        cur.total = round2(cur.total + it.unitPrice * it.quantity);
        map.set(cat, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredSales, products]);

  const productAgg = useMemo(() => {
    const map = new Map<string, { name: string; revenue: number; margin: number; qty: number }>();
    for (const s of filteredSales) {
      for (const it of s.items) {
        const cur = map.get(it.productId) || { name: it.productName, revenue: 0, margin: 0, qty: 0 };
        cur.revenue = round2(cur.revenue + it.unitPrice * it.quantity);
        cur.margin = round2(cur.margin + (it.unitPrice - it.unitCost) * it.quantity);
        cur.qty += it.quantity;
        map.set(it.productId, cur);
      }
    }
    return Array.from(map.entries())
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [filteredSales]);

  const byPayment = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of filteredSales) {
      map.set(s.paymentMethod, round2((map.get(s.paymentMethod) || 0) + s.total));
    }
    return Array.from(map.entries()).map(([method, total]) => ({ method, total }));
  }, [filteredSales]);

  const invValuation = useMemo(() => {
    let valorTotal = 0;
    let costoTotal = 0;
    for (const p of products) {
      if (!p.trackStock) continue;
      const st = getProductTotalStock(p, branch);
      valorTotal += st * getProductPublicPrice(p);
      costoTotal += st * p.cost;
    }
    return {
      valorTotal: round2(valorTotal),
      costoTotal: round2(costoTotal),
      margenTotal: round2(valorTotal - costoTotal),
    };
  }, [products, branch]);

  const lowStockProducts = products.filter(
    (p) => p.trackStock && getProductTotalStock(p, branch) <= getProductMinStock(p, branch)
  );
  const reservedProducts = products.filter((p) => getProductReservedStock(p, branch) > 0);

  /* ---- Vista Drill-Down de cualquier reporte ---- */
  if (drill) {
    const titleMap: Record<Exclude<ReportDrillId, null>, string> = {
      top_products: 'Productos más Vendidos y Margen',
      sales_list: 'Listado de Ventas',
      by_payment: 'Ventas por Método de Pago',
      by_category: 'Ventas por Categoría',
      by_client: 'Ventas por Cliente',
      money_movements: 'Movimientos de Dinero',
      stock_value: 'Valor y Stock del Inventario',
      low_stock: 'Productos por Reponer',
      purchases_list: 'Listado de Compras',
      expenses_list: 'Listado de Gastos',
    };

    const exportCurrent = () => {
      if (drill === 'top_products') {
        downloadCsv('reporte-productos.csv', ['Producto', 'Unidades', 'Facturación', 'Margen'], productAgg.map((r) => [r.name, r.qty, r.revenue, r.margin]));
      } else if (drill === 'sales_list') {
        downloadCsv('reporte-ventas.csv', ['Venta', 'Fecha', 'Cliente', 'Método', 'Total'], filteredSales.map((s) => [`#${s.number}`, formatShortDate(s.date), s.customerName, s.paymentMethod, s.total]));
      } else if (drill === 'by_payment') {
        downloadCsv('reporte-metodos-pago.csv', ['Método de Pago', 'Total'], byPayment.map((r) => [r.method, r.total]));
      } else if (drill === 'by_client') {
        downloadCsv('reporte-clientes.csv', ['Cliente', 'Ventas', 'Total Facturado'], byClient.map((r) => [r.name, r.count, r.total]));
      } else if (drill === 'by_category') {
        downloadCsv('reporte-categorias.csv', ['Categoría', 'Unidades', 'Total'], byCategory.map((r) => [r.category, r.units, r.total]));
      } else if (drill === 'purchases_list') {
        downloadCsv('reporte-compras.csv', ['Código', 'Fecha', 'Proveedor', 'Sucursal', 'Total', 'Estado'], onlyPurchases.map((p) => [p.code, formatShortDate(p.date), p.supplierName, p.branch, p.total, p.status]));
      } else if (drill === 'expenses_list') {
        downloadCsv('reporte-gastos.csv', ['Código', 'Fecha', 'Concepto', 'Sucursal', 'Total', 'Estado'], onlyExpenses.map((e) => [e.code, formatShortDate(e.date), e.concept || e.supplierName, e.branch, e.total, e.status]));
      } else if (drill === 'stock_value' || drill === 'low_stock') {
        const list = drill === 'low_stock' ? lowStockProducts : products.filter((p) => p.trackStock);
        downloadCsv('reporte-inventario.csv', ['Producto', 'Stock', 'Costo', 'Precio', 'Valor Total'], list.map((p) => {
          const st = getProductTotalStock(p, branch);
          return [p.name, st, p.cost, getProductPublicPrice(p), round2(st * getProductPublicPrice(p))];
        }));
      } else {
        downloadCsv('reporte-movimientos.csv', ['Fecha', 'Sucursal', 'Concepto', 'Método', 'Monto'], filteredMovements.map((m) => [formatShortDate(m.date), m.branch, m.concept, m.method, m.amount]));
      }
      onNotify(`Reporte "${titleMap[drill]}" descargado en CSV.`);
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrill(null)}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">{titleMap[drill]}</h2>
          </div>
          <button
            type="button"
            onClick={exportCurrent}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Descargar Reporte
          </button>
        </div>

        <div className="premium-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            {drill === 'top_products' && (
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Producto</th>
                    <th className="text-right px-4 py-3 font-semibold">Unidades</th>
                    <th className="text-right px-4 py-3 font-semibold">Facturación</th>
                    <th className="text-right px-5 py-3 font-semibold">Margen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {productAgg.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-bold text-carbon-950">{r.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.qty}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">{formatMXN(r.revenue)}</td>
                      <td className="px-5 py-3 text-right font-extrabold text-emerald-700 tabular-nums">{formatMXN(r.margin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(drill === 'sales_list' || drill === 'by_client' || drill === 'by_category') && (
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Venta</th>
                    <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                    <th className="text-left px-4 py-3 font-semibold">Cliente</th>
                    <th className="text-left px-4 py-3 font-semibold">Método</th>
                    <th className="text-right px-5 py-3 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {filteredSales.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-bold text-emerald-700">#{s.number}</td>
                      <td className="px-4 py-3 text-carbon-500">{formatShortDate(s.date)}</td>
                      <td className="px-4 py-3 font-semibold">{s.customerName}</td>
                      <td className="px-4 py-3 text-carbon-600">{s.paymentMethod}</td>
                      <td className="px-5 py-3 text-right font-extrabold tabular-nums">{formatMXN(s.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {drill === 'by_payment' && (
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Método de Pago</th>
                    <th className="text-right px-5 py-3 font-semibold">Facturación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {byPayment.map((r) => (
                    <tr key={r.method}>
                      <td className="px-4 py-3 font-bold">{r.method}</td>
                      <td className="px-5 py-3 text-right font-extrabold tabular-nums">{formatMXN(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(drill === 'stock_value' || drill === 'low_stock') && (
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Producto</th>
                    <th className="text-right px-4 py-3 font-semibold">Stock</th>
                    <th className="text-right px-4 py-3 font-semibold">Costo Unit.</th>
                    <th className="text-right px-5 py-3 font-semibold">Valor Inventario</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {(drill === 'low_stock' ? lowStockProducts : products.filter((p) => p.trackStock)).map((p) => {
                    const st = getProductTotalStock(p, branch);
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-bold text-carbon-950">{p.name}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">{st}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatMXN(p.cost)}</td>
                        <td className="px-5 py-3 text-right font-extrabold tabular-nums">
                          {formatMXN(round2(st * getProductPublicPrice(p)))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {drill === 'money_movements' && (
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                    <th className="text-left px-4 py-3 font-semibold">Movimiento</th>
                    <th className="text-left px-4 py-3 font-semibold">Método</th>
                    <th className="text-right px-5 py-3 font-semibold">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {moneyMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 text-carbon-500">{formatShortDate(m.date)}</td>
                      <td className="px-4 py-3 font-bold">{m.concept}</td>
                      <td className="px-4 py-3 text-carbon-600">{m.method}</td>
                      <td className={`px-5 py-3 text-right font-extrabold tabular-nums ${m.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {formatMXN(m.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(drill === 'purchases_list' || drill === 'expenses_list') && (
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Código</th>
                    <th className="text-left px-4 py-3 font-semibold">Proveedor / Concepto</th>
                    <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                    <th className="text-right px-5 py-3 font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {(drill === 'purchases_list' ? onlyPurchases : onlyExpenses).map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-bold text-emerald-700">{p.code}</td>
                      <td className="px-4 py-3 font-semibold">{p.kind === 'gasto' ? p.concept : p.supplierName}</td>
                      <td className="px-4 py-3 text-carbon-500">{formatShortDate(p.date)}</td>
                      <td className="px-5 py-3 text-right font-extrabold tabular-nums">{formatMXN(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">Reportes y Finanzas</h1>
          <p className="text-xs text-carbon-500">
            Métricas ejecutivas de ventas, márgenes, dinero, inventario y compras con vista detallada exportable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branch}
            onChange={(e) => setBranch(e.target.value as 'all' | BranchName)}
            className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="all">Todas las Sucursales</option>
            {allowedBranches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <select
            value={range}
            onChange={(e) => setRange(e.target.value as '7' | '30' | '90')}
            className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="7">Últimos 7 días</option>
            <option value="30">Últimos 30 días</option>
            <option value="90">Últimos 90 días</option>
          </select>
        </div>
      </div>

      {/* SECCIÓN VENTAS */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold text-carbon-900 uppercase tracking-wider">Ventas</h2>
        <div className={`grid grid-cols-1 ${canSeeCost ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
          {[
            { label: 'Ventas', value: String(filteredSales.length), target: 'sales_list' as const, bars: sparklines.count },
            { label: 'Facturación', value: formatMXN(totalRevenue), target: 'sales_list' as const, bars: sparklines.revenue },
            ...(canSeeCost
              ? [{ label: 'Margen', value: formatMXN(totalMargin), target: 'top_products' as const, bars: sparklines.margin }]
              : []),
          ].map((kpi) => (
            <div key={kpi.label} className="premium-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-carbon-700">{kpi.label}</span>
                <button
                  type="button"
                  onClick={() => setDrill(kpi.target)}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Ver reporte
                </button>
              </div>
              <p className="text-2xl font-extrabold text-carbon-950 tabular-nums">{kpi.value}</p>
              <div className="h-12 flex items-end gap-1.5 pt-2">
                {kpi.bars.map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className="flex-1 rounded-t-md bg-gradient-to-t from-emerald-600/80 to-emerald-400/90 transition-all"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className={`grid grid-cols-1 ${canSeeCost ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Productos más Vendidos</span>
              <button type="button" onClick={() => setDrill('top_products')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {productAgg.slice(0, 4).map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-carbon-700 truncate pr-2">{p.name}</span>
                  <span className="font-bold tabular-nums">{formatMXN(p.revenue)}</span>
                </div>
              ))}
            </div>
          </div>

          {canSeeCost && (
            <div className="premium-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-carbon-900">Productos con más Margen</span>
                <button type="button" onClick={() => setDrill('top_products')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                  Ver reporte
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {[...productAgg].sort((a, b) => b.margin - a.margin).slice(0, 4).map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span className="text-carbon-700 truncate pr-2">{p.name}</span>
                    <span className="font-bold text-emerald-700 tabular-nums">{formatMXN(p.margin)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Ventas por Método de Pago</span>
              <button type="button" onClick={() => setDrill('by_payment')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {byPayment.map((r) => (
                <div key={r.method} className="flex justify-between">
                  <span className="text-carbon-700">{r.method}</span>
                  <span className="font-bold tabular-nums">{formatMXN(r.total)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Ventas y Comisiones por Vendedor</span>
              <span className="text-[11px] text-carbon-400">{bySeller.length} vendedor(es)</span>
            </div>
            <div className="space-y-2 text-xs">
              {bySeller.length === 0 ? (
                <p className="text-carbon-400">Sin ventas en este periodo.</p>
              ) : (
                bySeller.slice(0, 5).map((v) => (
                  <div key={v.name} className="flex items-center justify-between gap-2">
                    <span className="text-carbon-700 truncate">
                      {v.name} <span className="text-[10px] text-carbon-400">({v.count})</span>
                    </span>
                    <span className="text-right tabular-nums shrink-0">
                      <span className="font-bold text-carbon-950">{formatMXN(v.total)}</span>
                      {v.rate > 0 && (
                        <span className="ml-1.5 text-[10px] font-bold text-emerald-700">
                          ({v.rate}% = {formatMXN(v.commission)})
                        </span>
                      )}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECCIÓN INVENTARIO */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold text-carbon-900 uppercase tracking-wider">Inventario</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Valor del Inventario</span>
              <button type="button" onClick={() => setDrill('stock_value')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-center py-1">
              <div>
                <p className="text-[11px] text-carbon-500">Valor Total</p>
                <p className="text-xl font-extrabold text-carbon-950 tabular-nums">{formatMXN(invValuation.valorTotal)}</p>
              </div>
              {canSeeCost && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-carbon-100">
                  <div>
                    <p className="text-[10px] text-carbon-500">Costo Total</p>
                    <p className="text-xs font-bold tabular-nums">{formatMXN(invValuation.costoTotal)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-carbon-500">Margen Total</p>
                    <p className="text-xs font-bold text-emerald-700 tabular-nums">{formatMXN(invValuation.margenTotal)}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Productos por Reponer</span>
              <button type="button" onClick={() => setDrill('low_stock')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {lowStockProducts.length === 0 ? (
                <p className="text-carbon-400">Todo el stock en niveles óptimos.</p>
              ) : (
                lowStockProducts.slice(0, 4).map((p) => (
                  <div key={p.id} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 truncate pr-2">
                      <ProductAvatar product={p} size="sm" />
                      <span className="truncate font-medium">{p.name}</span>
                    </span>
                    <span className="text-rose-600 font-bold tabular-nums shrink-0">{getProductTotalStock(p, branch)} uds</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Productos Apartados</span>
              <span className="text-[11px] text-carbon-400">{reservedProducts.length} artículo(s)</span>
            </div>
            <div className="space-y-2 text-xs">
              {reservedProducts.length === 0 ? (
                <p className="text-carbon-400">Sin productos apartados.</p>
              ) : (
                reservedProducts.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span className="font-medium text-carbon-800">{p.name}</span>
                    <span className="font-bold text-sky-700 tabular-nums">{getProductReservedStock(p, branch)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECCIÓN FINANZAS Y COMPRAS */}
      {canSeeFinance && (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold text-carbon-900 uppercase tracking-wider">Finanzas, Compras y Gastos</h2>
          {canSeeCost && (
            <div className="inline-flex items-center gap-3 rounded-xl bg-carbon-950 text-white px-3.5 py-1.5 text-xs">
              <span className="text-carbon-400">Utilidad Neta ({range}d):</span>
              <span className={`font-extrabold tabular-nums ${netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {formatMXN(netProfit)}
              </span>
              <span className="text-[10px] text-carbon-400">(Margen {formatMXN(totalMargin)} − Gastos {formatMXN(totalExpensesAmt)})</span>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Movimientos de Dinero</span>
              <button type="button" onClick={() => setDrill('money_movements')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {filteredMovements.slice(0, 4).map((m) => (
                <div key={m.id} className="flex justify-between">
                  <span className="text-carbon-700 truncate pr-2">{m.concept}</span>
                  <span className={`font-bold tabular-nums ${m.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {formatMXN(m.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Listado de Compras</span>
              <button type="button" onClick={() => setDrill('purchases_list')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {onlyPurchases.slice(0, 4).map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span className="text-carbon-700">{p.code} · {p.supplierName}</span>
                  <span className="font-bold tabular-nums">{formatMXN(p.total)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Listado de Gastos</span>
              <button type="button" onClick={() => setDrill('expenses_list')} className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer">
                Ver reporte
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {onlyExpenses.slice(0, 4).map((g) => (
                <div key={g.id} className="flex justify-between">
                  <span className="text-carbon-700 truncate pr-2">{g.concept}</span>
                  <span className="font-bold text-rose-600 tabular-nums">{formatMXN(g.total)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      )}

      <div className="hidden">
        <TrendingUp />
      </div>
    </div>
  );
}
