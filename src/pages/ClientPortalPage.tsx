import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  History,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Printer,
  ShieldCheck,
  Store,
  Upload,
  User,
} from 'lucide-react';
import {
  formatMXN,
  formatShortDate,
  getProductPublicPrice,
  openPrintableDocument,
  openThermalTicketDocument,
  round2,
  useInventory,
} from '../data/inventoryStore';
import {
  getCustomerFullName,
  SAT_CFDI_USES,
  SAT_TAX_REGIMES,
  useBusiness,
  type Customer,
  type QuoteRecord,
  type SaleRecord,
} from '../data/businessStore';
import { ProductAvatar, ResponsiveModal } from '../components/inventory/ui';
import { buildConfiguredTicketHtml, usePreferences } from '../data/preferencesStore';
import {
  invokePortalSelfInvoice,
  isUuid,
  newUuid,
  rpcClientPortalAuthenticate,
  rpcClientPortalSetupPassword,
  rpcGetClientPortal,
  rpcGetClientPortalMeta,
  rpcGetPublicSaleForInvoice,
  rpcNotifyPortalPayment,
} from '../lib/supabaseSync';
import { uploadPublicAsset } from '../lib/supabaseStorage';
import {
  buildPortalInviteMailto,
  buildPortalSetupUrl,
  clearPortalSession,
  generatePortalSetupToken,
  hashPortalPassword,
  isPortalSessionAuthenticated,
  loadLocalPortalCreds,
  saveLocalPortalCreds,
  setPortalSessionAuthenticated,
} from '../lib/portalAuth';

export default function ClientPortalPage() {
  const { customerId, saleId } = useParams<{ customerId?: string; saleId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { products } = useInventory();
  const {
    customers,
    sales,
    quotes,
    invoices,
    bankTransferInfo,
    catalogConfig,
    addCustomer,
    updateCustomer,
    updateSale,
    emitInvoice,
  } = useBusiness();
  const { general, tickets, whatsappConfig } = usePreferences();

  const localCustomer = customers.find((c) => c.id === customerId);
  const [remoteHasPassword, setRemoteHasPassword] = useState<boolean>(false);
  const [remotePortal, setRemotePortal] = useState<{
    organization: Record<string, any>;
    customer: Customer;
    sales: SaleRecord[];
    quotes: QuoteRecord[];
  } | null>(null);
  const [loadingRemote, setLoadingRemote] = useState<boolean>(
    Boolean(!localCustomer && customerId && isUuid(customerId))
  );

  const hydrateRemotePortalFromPayload = useCallback((res: Record<string, any>) => {
    if (!res?.found || !res.customer || !res.organization) return;
    const c = res.customer;
    setRemoteHasPassword(Boolean(res.hasPassword || c.hasPassword || (res.sales && res.sales.length >= 0 && res.authenticated)));
    setRemotePortal({
      organization: res.organization,
      customer: {
        id: c.id,
        firstName: c.firstName || 'Cliente',
        lastName: c.lastName || '',
        phone: c.phone || '',
        email: c.email || '',
        walletEnabled: Boolean(c.walletEnabled),
        walletBalance: Number(c.walletBalance) || 0,
        creditLimit: c.creditLimit != null ? Number(c.creditLimit) : undefined,
        billing: c.billing || undefined,
        createdAt: new Date().toISOString(),
      },
      sales: (res.sales ?? []).map((s: Record<string, any>) => ({
        id: s.id,
        number: Number(s.number) || 0,
        folio: s.folio || undefined,
        branch: 'Sucursal Centro',
        date: s.date,
        customerId: c.id,
        customerName: `${c.firstName || ''} ${c.lastName || ''}`.trim(),
        paymentStatus: s.paymentStatus || 'pagada',
        deliveryStatus: s.deliveryStatus || 'entregada',
        deliveryMethod: s.deliveryMethod || undefined,
        deliveryAddress: s.deliveryAddress || undefined,
        channel: s.channel || 'Punto de Venta',
        cashier: '',
        paymentMethod: s.paymentMethod || 'Efectivo',
        invoiceId: s.invoiceId || undefined,
        items: Array.isArray(s.items)
          ? s.items.map((it: Record<string, any>) => ({
              productId: it.productId || '',
              productName: it.productName || 'Producto',
              quantity: Number(it.quantity) || 1,
              unitPrice: Number(it.unitPrice) || 0,
              unitCost: Number(it.unitCost) || 0,
            }))
          : [],
        subtotal: s.subtotal != null ? Number(s.subtotal) : Number(s.total) || 0,
        discount: Number(s.discount) || 0,
        total: Number(s.total) || 0,
        paidAmount: Number(s.paidAmount) || 0,
        payments: Array.isArray(s.payments)
          ? s.payments.map((p: Record<string, any>) => ({
              id: p.id || `sp-${Math.random()}`,
              date: p.date || s.date,
              amount: Number(p.amount) || 0,
              method: p.method || 'Efectivo',
              register: p.register || 'Caja Principal',
              proofFileName: p.proofFileName || undefined,
              fromPortal: Boolean(p.fromPortal),
            }))
          : [],
        notes: s.notes || undefined,
        history: Array.isArray(s.history) ? s.history : [],
      })),
      quotes: (res.quotes ?? []).map((q: Record<string, any>) => ({
        id: q.id,
        number: Number(q.number) || 0,
        branch: 'Sucursal Centro',
        createdAt: q.createdAt,
        validFrom: q.createdAt?.slice(0, 10) || '',
        validUntil: q.validUntil || undefined,
        createdBy: '',
        customerId: c.id,
        status: q.status || 'abierta',
        items: Array.isArray(q.items)
          ? q.items.map((it: Record<string, any>) => ({
              productId: it.productId || '',
              productName: it.productName || 'Producto',
              quantity: Number(it.quantity) || 1,
              unitPrice: Number(it.unitPrice) || 0,
              unitCost: Number(it.unitCost) || 0,
            }))
          : [],
        subtotal: q.subtotal != null ? Number(q.subtotal) : Number(q.total) || 0,
        discount: Number(q.discount) || 0,
        total: Number(q.total) || 0,
        history: Array.isArray(q.history) ? q.history : [],
      })),
    });
  }, []);

  const fetchRemotePortal = useCallback(async (showSpinner = false) => {
    if (localCustomer || !customerId || !isUuid(customerId)) {
      setLoadingRemote(false);
      return;
    }
    if (showSpinner) setLoadingRemote(true);
    // Seguridad: antes de autenticar, solo consultar metadatos públicos (sin ventas, cotizaciones ni saldos)
    const isAuthed = isPortalSessionAuthenticated(customerId);
    if (!isAuthed) {
      const meta = await rpcGetClientPortalMeta(customerId);
      if (meta?.found) {
        setRemoteHasPassword(Boolean(meta.hasPassword || meta.customer?.hasPassword));
        hydrateRemotePortalFromPayload({ ...meta, sales: [], quotes: [] });
      }
      setLoadingRemote(false);
      return;
    }
    const res = await rpcGetClientPortal(customerId);
    if (res?.found) {
      hydrateRemotePortalFromPayload(res);
    }
    setLoadingRemote(false);
  }, [customerId, localCustomer, hydrateRemotePortalFromPayload]);

  // Carga inicial + actualización en vivo cada 8s (solo si la pestaña está visible)
  // y refresco inmediato al volver a la pestaña o recuperar internet
  useEffect(() => {
    void fetchRemotePortal(true);
    if (localCustomer || !customerId || !isUuid(customerId)) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void fetchRemotePortal(false);
      }
    }, 8_000);
    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void fetchRemotePortal(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    window.addEventListener('online', onVisibleOrOnline);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
    };
  }, [fetchRemotePortal, customerId, localCustomer]);

  const businessTitle = remotePortal?.organization?.name || general.businessName || 'Mi Tienda Principal';
  const businessLogo = remotePortal?.organization?.logoUrl || general.logoUrl;
  const effectiveBankInfo = remotePortal?.organization?.bankTransferInfo || bankTransferInfo;
  const showBrandFooter =
    remotePortal?.organization?.showPuntualBrand !== undefined
      ? Boolean(remotePortal.organization.showPuntualBrand)
      : general.showPuntualBrand;
  const storePath = remotePortal?.organization?.slug ? `/tienda/${remotePortal.organization.slug}` : '/tienda';
  const contactPhone = (
    remotePortal?.organization?.whatsappConfig?.phoneNumber ||
    remotePortal?.organization?.phone ||
    whatsappConfig.phoneNumber ||
    general.phone ||
    catalogConfig.whatsappPhone ||
    ''
  ).replace(/[^\d]/g, '');

  const customer = localCustomer ?? remotePortal?.customer ?? customers[0];
  const [tab, setTab] = useState<'inicio' | 'compras' | 'cotizaciones' | 'estado' | 'perfil'>('inicio');
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(() => searchParams.get('invoiceSale'));
  const [selectedQuote, setSelectedQuote] = useState<QuoteRecord | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [proofName, setProofName] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [remotePublicSale, setRemotePublicSale] = useState<SaleRecord | null>(null);
  const [loadingPublicSale, setLoadingPublicSale] = useState<boolean>(Boolean(saleId && isUuid(saleId)));
  const [notice, setNotice] = useState<string | null>(null);
  const [invoiceModalSale, setInvoiceModalSale] = useState<SaleRecord | null>(null);
  const [invRazonSocial, setInvRazonSocial] = useState('');
  const [invRfc, setInvRfc] = useState('');
  const [invCp, setInvCp] = useState('');
  const [invRegime, setInvRegime] = useState(SAT_TAX_REGIMES[5]);
  const [invCfdiUse, setInvCfdiUse] = useState(SAT_CFDI_USES[2]);
  const [invError, setInvError] = useState<string | null>(null);

  // Estado de autenticación del portal privado (Login / Configurar Contraseña)
  const setupTokenParam = searchParams.get('setup') || '';
  const [portalAuthed, setPortalAuthed] = useState<boolean>(() =>
    customer?.id ? isPortalSessionAuthenticated(customer.id) : false
  );
  const [authEmail, setAuthEmail] = useState(customer?.email || '');
  const [authPassword, setAuthPassword] = useState('');
  const [authPasswordConfirm, setAuthPasswordConfirm] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Estado para registro manual y autofactura desde venta pública (/portal/venta/:saleId)
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regWantsInvoice, setRegWantsInvoice] = useState(true);
  const [regRazonSocial, setRegRazonSocial] = useState('');
  const [regRfc, setRegRfc] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');
  const [regTaxRegime, setRegTaxRegime] = useState(SAT_TAX_REGIMES[5]);
  const [regCfdiUse, setRegCfdiUse] = useState(SAT_CFDI_USES[2]);
  const [regError, setRegError] = useState<string | null>(null);
  const [regBusy, setRegBusy] = useState(false);

  useEffect(() => {
    if (customer?.id) {
      setPortalAuthed(isPortalSessionAuthenticated(customer.id));
      if (customer.email && !authEmail) setAuthEmail(customer.email);
    }
  }, [customer?.id, customer?.email]);

  useEffect(() => {
    if (!saleId || !isUuid(saleId) || sales.some((s) => s.id === saleId)) {
      setLoadingPublicSale(false);
      return;
    }
    let active = true;
    setLoadingPublicSale(true);
    void rpcGetPublicSaleForInvoice(saleId).then((res) => {
      if (!active) return;
      if (res?.found && res.sale) {
        const s = res.sale;
        setRemotePublicSale({
          id: s.id,
          number: Number(s.number) || 0,
          folio: s.folio || undefined,
          branch: 'Sucursal Centro',
          date: s.date || new Date().toISOString(),
          customerId: s.customerId || undefined,
          customerName: s.customerName || 'Público en General',
          paymentStatus: 'pagada',
          deliveryStatus: 'entregada',
          channel: 'Punto de Venta',
          cashier: '',
          paymentMethod: s.paymentMethod || 'Efectivo',
          invoiceId: s.invoiceId || undefined,
          items: Array.isArray(s.items) ? s.items : [],
          subtotal: Number(s.subtotal ?? s.total) || 0,
          discount: Number(s.discount) || 0,
          total: Number(s.total) || 0,
          paidAmount: Number(s.total) || 0,
          payments: [],
          history: [],
        });
      }
      setLoadingPublicSale(false);
    });
    return () => {
      active = false;
    };
  }, [saleId, sales]);

  // ===== MODO A: /portal/venta/:saleId — Registro + Autofactura de venta sin cliente =====
  if (saleId) {
    if (loadingPublicSale) {
      return (
        <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3 text-carbon-600">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
          <p className="text-xs font-semibold">Buscando tu ticket de compra…</p>
        </div>
      );
    }
    const targetSale = sales.find((s) => s.id === saleId) ?? remotePublicSale;
    if (!targetSale) {
      return (
        <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md premium-card rounded-3xl p-8 space-y-3">
            <h1 className="font-display text-xl font-extrabold text-carbon-950">Venta no encontrada</h1>
            <p className="text-xs text-carbon-600">
              Verifica el enlace o código QR de tu ticket e intenta nuevamente.
            </p>
            <Link
              to={storePath}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold"
            >
              <Store className="h-3.5 w-3.5" /> Ir a la Tienda
            </Link>
          </div>
        </div>
      );
    }

    // Si la venta YA tiene cliente registrado, dirigir directamente a su portal privado
    if (targetSale.customerId) {
      return (
        <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-6 text-center">
          <div className="max-w-md premium-card rounded-3xl p-8 space-y-4">
            <span className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h1 className="font-display text-xl font-extrabold text-carbon-950">
              Esta compra ya está vinculada a un Portal de Cliente
            </h1>
            <p className="text-xs text-carbon-600">
              Ticket <strong>#{targetSale.number}</strong> · Cliente: <strong>{targetSale.customerName}</strong>.
              Inicia sesión en tu portal privado para ver tu historial y facturar.
            </p>
            <button
              type="button"
              onClick={() => navigate(`/portal/${targetSale.customerId}`)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              Ir a mi Portal de Cliente
            </button>
          </div>
        </div>
      );
    }

    const handleSelfRegisterFromSale = async (e: React.FormEvent) => {
      e.preventDefault();
      setRegError(null);
      if (!regFirstName.trim() || !regEmail.trim()) {
        setRegError('Ingresa tu nombre y correo electrónico.');
        return;
      }
      if (regPassword.length < 6) {
        setRegError('Tu contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (regPassword !== regPasswordConfirm) {
        setRegError('Las contraseñas no coinciden.');
        return;
      }
      if (regWantsInvoice) {
        const cleanRfc = regRfc.trim().toUpperCase();
        if (!regRazonSocial.trim() || cleanRfc.length < 12 || cleanRfc.length > 13 || !/^\d{5}$/.test(regPostalCode.trim())) {
          setRegError('Para emitir tu factura CFDI 4.0 completa Razón Social, RFC (12-13 caracteres) y Código Postal (5 dígitos).');
          return;
        }
      }

      setRegBusy(true);
      try {
        const cleanEmail = regEmail.trim().toLowerCase();
        const passwordHash = await hashPortalPassword(regPassword, cleanEmail);
        const created = addCustomer({
          firstName: regFirstName.trim(),
          lastName: regLastName.trim(),
          phone: regPhone.trim() ? (regPhone.trim().startsWith('+') ? regPhone.trim() : `+52 ${regPhone.trim()}`) : '',
          email: cleanEmail,
          portalPasswordHash: passwordHash,
          billing: regWantsInvoice
            ? {
                razonSocial: regRazonSocial.trim().toUpperCase(),
                rfc: regRfc.trim().toUpperCase(),
                postalCode: regPostalCode.trim(),
                taxRegime: regTaxRegime,
              }
            : undefined,
        });

        saveLocalPortalCreds({
          customerId: created.id,
          email: cleanEmail,
          passwordHash,
          updatedAt: new Date().toISOString(),
        });
        setPortalSessionAuthenticated(created.id, cleanEmail);

        const createdFullName = getCustomerFullName(created);
        updateSale(
          targetSale.id,
          { customerId: created.id, customerName: createdFullName },
          `Cliente registrado y vinculado desde Portal / Autofactura: ${createdFullName}`
        );

        if (regWantsInvoice && !targetSale.invoiceId) {
          if (remotePublicSale && isUuid(targetSale.id)) {
            const stampRes = await invokePortalSelfInvoice({
              saleId: targetSale.id,
              customer: {
                firstName: regFirstName.trim(),
                lastName: regLastName.trim(),
                email: cleanEmail,
                phone: regPhone.trim(),
                razonSocial: regRazonSocial.trim().toUpperCase(),
                rfc: regRfc.trim().toUpperCase(),
                postalCode: regPostalCode.trim(),
                taxRegime: regTaxRegime,
                cfdiUse: regCfdiUse,
              },
            });
            if (!stampRes.ok) {
              setRegError(stampRes.error || 'No se pudo timbrar tu factura CFDI 4.0.');
              return;
            }
          } else {
            emitInvoice({
              date: new Date().toISOString(),
              branch: targetSale.branch,
              customerId: created.id,
              customerName: regRazonSocial.trim().toUpperCase(),
              customerRfc: regRfc.trim().toUpperCase(),
              type: 'Individual',
              saleIds: [targetSale.id],
              cfdiUse: regCfdiUse,
              paymentMethod: targetSale.paymentMethod || 'Efectivo',
              status: 'Timbrada',
              total: targetSale.total,
            });
          }
        }

        navigate(`/portal/${created.id}`, { replace: true });
      } finally {
        setRegBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-canvas flex flex-col">
        <header className="carbon-surface text-white border-b border-white/10">
          <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-8 w-8 rounded-lg bg-emerald-500 text-carbon-950 font-display font-extrabold text-sm flex items-center justify-center overflow-hidden">
                {businessLogo ? (
                  <img src={businessLogo} alt={businessTitle} className="h-full w-full object-cover" />
                ) : (
                  businessTitle.charAt(0).toUpperCase()
                )}
              </span>
              <span className="font-display font-bold text-sm">{businessTitle}</span>
            </div>
            <span className="text-[11px] font-semibold text-emerald-400">Autofactura y Registro de Portal</span>
          </div>
        </header>

        <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-7 space-y-5">
          {/* Resumen del Ticket */}
          <div className="premium-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                Ticket #{targetSale.number}
              </span>
              <h1 className="font-display text-lg font-extrabold text-carbon-950 mt-1">
                Activa tu Portal de Cliente y Factura tu Compra
              </h1>
              <p className="text-xs text-carbon-500 mt-0.5">
                {formatShortDate(targetSale.date)} · {targetSale.items.length} artículo(s) · {targetSale.paymentMethod}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-carbon-500">Total del ticket</p>
              <p className="font-display text-2xl font-extrabold text-carbon-950 tabular-nums">
                {formatMXN(targetSale.total)}
              </p>
            </div>
          </div>

          <form onSubmit={handleSelfRegisterFromSale} className="space-y-5">
            {regError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {regError}
              </div>
            )}

            {/* 1. Datos Básicos y Contraseña */}
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-emerald-600" />
                <h2 className="font-display text-sm font-bold text-carbon-950">1. Tus Datos Básicos y Acceso Privado</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Nombre *</label>
                  <input
                    type="text"
                    required
                    value={regFirstName}
                    onChange={(e) => setRegFirstName(e.target.value)}
                    placeholder="Ej. Ana"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Apellidos</label>
                  <input
                    type="text"
                    value={regLastName}
                    onChange={(e) => setRegLastName(e.target.value)}
                    placeholder="Ej. Morales"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Correo electrónico *</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Teléfono / WhatsApp</label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="55 1234 5678"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Crea tu contraseña *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Confirmar contraseña *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPasswordConfirm}
                    onChange={(e) => setRegPasswordConfirm(e.target.value)}
                    placeholder="Repite tu contraseña"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* 2. Datos de Facturación */}
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  <h2 className="font-display text-sm font-bold text-carbon-950">2. Datos de Facturación (CFDI 4.0)</h2>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-carbon-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regWantsInvoice}
                    onChange={(e) => setRegWantsInvoice(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600 rounded"
                  />
                  Emitir factura de esta compra
                </label>
              </div>

              {regWantsInvoice && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-carbon-700 mb-1">Razón Social *</label>
                    <input
                      type="text"
                      value={regRazonSocial}
                      onChange={(e) => setRegRazonSocial(e.target.value)}
                      placeholder="Tal como aparece en tu Constancia de Situación Fiscal"
                      className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-carbon-700 mb-1">RFC *</label>
                    <input
                      type="text"
                      maxLength={13}
                      value={regRfc}
                      onChange={(e) => setRegRfc(e.target.value.toUpperCase())}
                      placeholder="XAXX010101000"
                      className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-carbon-700 mb-1">Código Postal Fiscal *</label>
                    <input
                      type="text"
                      maxLength={5}
                      value={regPostalCode}
                      onChange={(e) => setRegPostalCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                      placeholder="06600"
                      className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-carbon-700 mb-1">Régimen Fiscal *</label>
                    <select
                      value={regTaxRegime}
                      onChange={(e) => setRegTaxRegime(e.target.value)}
                      className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                    >
                      {SAT_TAX_REGIMES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-carbon-700 mb-1">Uso de CFDI *</label>
                    <select
                      value={regCfdiUse}
                      onChange={(e) => setRegCfdiUse(e.target.value)}
                      className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                    >
                      {SAT_CFDI_USES.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={regBusy}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold shadow-md cursor-pointer"
            >
              {regBusy
                ? 'Creando tu portal…'
                : regWantsInvoice
                  ? 'Crear mi Portal y Emitir Factura CFDI'
                  : 'Crear mi Portal de Cliente'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  if (loadingRemote) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3 text-carbon-600">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-xs font-semibold">Cargando tu portal de cliente…</p>
      </div>
    );
  }

  if (!customer) return null;

  // ===== MODO B: Gate de Login / Configuración de Contraseña del Portal Privado =====
  const storedCreds = loadLocalPortalCreds(customer.id);
  const existingPasswordHash = customer.portalPasswordHash || storedCreds?.passwordHash;
  const hasAnyPassword = remoteHasPassword || Boolean(existingPasswordHash);
  const expectedSetupToken = customer.portalSetupToken || storedCreds?.setupToken;
  const isSetupFlow =
    Boolean(setupTokenParam && (!expectedSetupToken || setupTokenParam === expectedSetupToken)) ||
    !hasAnyPassword;

  if (!portalAuthed) {
    const handlePortalAuthSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError(null);
      setAuthInfo(null);
      const cleanEmail = (authEmail || customer.email || '').trim().toLowerCase();
      if (!cleanEmail) {
        setAuthError('Ingresa tu correo electrónico registrado.');
        return;
      }
      if (isSetupFlow) {
        if (authPassword.length < 6) {
          setAuthError('La contraseña debe tener al menos 6 caracteres.');
          return;
        }
        if (authPassword !== authPasswordConfirm) {
          setAuthError('Las contraseñas no coinciden.');
          return;
        }
        setAuthBusy(true);
        try {
          const hash = await hashPortalPassword(authPassword, cleanEmail);
          // 1. Persistir contraseña en servidor (Postgres) si es portal remoto
          if (!localCustomer && isUuid(customer.id)) {
            const setupRes = await rpcClientPortalSetupPassword({
              portalToken: customer.id,
              email: cleanEmail,
              passwordHash: hash,
              setupToken: setupTokenParam || undefined,
            });
            if (!setupRes.ok && !setupRes.fallbackLocal) {
              setAuthError(setupRes.error || 'No se pudo configurar la contraseña en el servidor.');
              return;
            }
            const authRes = await rpcClientPortalAuthenticate({
              portalToken: customer.id,
              email: cleanEmail,
              passwordHash: hash,
            });
            if (authRes.authenticated) {
              hydrateRemotePortalFromPayload(authRes);
            }
          }
          saveLocalPortalCreds({
            customerId: customer.id,
            email: cleanEmail,
            passwordHash: hash,
            updatedAt: new Date().toISOString(),
          });
          if (localCustomer) {
            updateCustomer(customer.id, {
              email: customer.email || cleanEmail,
              portalPasswordHash: hash,
              portalSetupToken: undefined,
            });
          }
          setPortalSessionAuthenticated(customer.id, cleanEmail);
          setPortalAuthed(true);
          if (!localCustomer && isUuid(customer.id)) {
            void fetchRemotePortal(false);
          }
        } finally {
          setAuthBusy(false);
        }
        return;
      }

      // Login normal con contraseña (verificación autoritativa en servidor)
      if (!authPassword) {
        setAuthError('Ingresa tu contraseña.');
        return;
      }
      if (customer.email && customer.email.trim().toLowerCase() !== cleanEmail) {
        setAuthError('El correo electrónico no coincide con el registrado en esta cuenta.');
        return;
      }
      setAuthBusy(true);
      try {
        const hash = await hashPortalPassword(authPassword, cleanEmail);
        if (!localCustomer && isUuid(customer.id)) {
          const authRes = await rpcClientPortalAuthenticate({
            portalToken: customer.id,
            email: cleanEmail,
            passwordHash: hash,
          });
          if (!authRes.fallbackLocal) {
            if (!authRes.authenticated) {
              setAuthError(authRes.error || 'Contraseña incorrecta. Verifica tus datos.');
              return;
            }
            hydrateRemotePortalFromPayload(authRes);
            setPortalSessionAuthenticated(customer.id, cleanEmail);
            setPortalAuthed(true);
            return;
          }
        }
        if (hash !== existingPasswordHash) {
          setAuthError('Contraseña incorrecta. Verifica tus datos o solicita un enlace de recuperación.');
          return;
        }
        setPortalSessionAuthenticated(customer.id, cleanEmail);
        setPortalAuthed(true);
      } finally {
        setAuthBusy(false);
      }
    };

    const handleRequestResetEmail = () => {
      const targetEmail = (customer.email || authEmail).trim();
      if (!targetEmail) {
        setAuthError('Ingresa tu correo para enviarte el enlace de configuración.');
        return;
      }
      const newToken = generatePortalSetupToken();
      saveLocalPortalCreds({
        customerId: customer.id,
        email: targetEmail.toLowerCase(),
        passwordHash: existingPasswordHash,
        setupToken: newToken,
        inviteSentAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      const setupUrl = buildPortalSetupUrl(customer.id, newToken);
      const mailto = buildPortalInviteMailto({
        email: targetEmail,
        customerName: getCustomerFullName(customer),
        businessName: businessTitle,
        setupUrl,
      });
      window.open(mailto, '_blank');
      setAuthInfo(`Se abrió tu correo para enviar el enlace de restablecimiento a ${targetEmail}.`);
    };

    return (
      <div className="min-h-screen bg-canvas flex flex-col">
        <header className="carbon-surface text-white border-b border-white/10">
          <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-8 w-8 rounded-lg bg-emerald-500 text-carbon-950 font-display font-extrabold text-sm flex items-center justify-center overflow-hidden">
                {businessLogo ? (
                  <img src={businessLogo} alt={businessTitle} className="h-full w-full object-cover" />
                ) : (
                  businessTitle.charAt(0).toUpperCase()
                )}
              </span>
              <span className="font-display font-bold text-sm">{businessTitle}</span>
            </div>
            <Link to={storePath} className="text-xs font-semibold text-white/80 hover:text-white">
              Ir a la Tienda
            </Link>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md premium-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="text-center space-y-2">
              <span className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                {isSetupFlow ? <KeyRound className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
              </span>
              <h1 className="font-display text-xl font-extrabold text-carbon-950">
                {isSetupFlow ? 'Configura tu contraseña' : 'Acceso al Portal de Clientes'}
              </h1>
              <p className="text-xs text-carbon-500">
                {isSetupFlow
                  ? `Hola ${getCustomerFullName(customer)}, crea tu contraseña privada para que solo tú puedas consultar tus compras, pedidos y facturas en ${businessTitle}.`
                  : `Inicia sesión con tu correo y contraseña para acceder al portal privado de ${businessTitle}.`}
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}
            {authInfo && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                {authInfo}
              </div>
            )}

            <form onSubmit={handlePortalAuthSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Correo electrónico</label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">
                  {isSetupFlow ? 'Nueva contraseña' : 'Contraseña'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={isSetupFlow ? 'Mínimo 6 caracteres' : '••••••••'}
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              {isSetupFlow && (
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Confirmar contraseña</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPasswordConfirm}
                    onChange={(e) => setAuthPasswordConfirm(e.target.value)}
                    placeholder="Repite tu contraseña"
                    className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded-xl bg-carbon-950 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                {authBusy
                  ? 'Verificando…'
                  : isSetupFlow
                    ? 'Guardar contraseña y entrar al portal'
                    : 'Iniciar sesión'}
              </button>
            </form>

            {!isSetupFlow && (
              <div className="pt-2 border-t border-carbon-100 text-center">
                <button
                  type="button"
                  onClick={handleRequestResetEmail}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  ¿Olvidaste tu contraseña? Enviar enlace de configuración
                </button>
              </div>
            )}
          </div>
        </main>
      </div>
    );
  }

  const fullName = getCustomerFullName(customer);
  const mySales = remotePortal ? remotePortal.sales : sales.filter((s) => s.customerId === customer.id);
  const selectedSale = selectedSaleId ? mySales.find((s) => s.id === selectedSaleId) ?? null : null;
  const setSelectedSale = (s: SaleRecord | null) => setSelectedSaleId(s ? s.id : null);
  const myQuotes = remotePortal ? remotePortal.quotes : quotes.filter((q) => q.customerId === customer.id);
  const debtSales = mySales.filter((s) => round2(s.total - s.paidAmount) > 0);
  const totalDebt = round2(debtSales.reduce((acc, s) => acc + (s.total - s.paidAmount), 0));
  const recommended = products.filter((p) => p.showInCatalog && p.type === 'producto').slice(0, 4);

  const handleNotifyPayment = async () => {
    const totalNotified = round2(Math.min(totalDebt, Math.max(0.01, Number(payAmount) || 0)));
    setUploadingProof(true);
    try {
      let uploadedProofUrl: string | undefined;
      if (proofFile) {
        const up = await uploadPublicAsset(remotePortal?.organization?.id ?? null, 'proofs', proofFile);
        if (up.ok && up.url) {
          uploadedProofUrl = up.url;
        }
      }

      if (remotePortal && customerId && isUuid(customerId)) {
        const res = await rpcNotifyPortalPayment({
          portalToken: customerId,
          amount: totalNotified,
          proofFileName: proofName || undefined,
          proofUrl: uploadedProofUrl,
          idempotencyKey: newUuid(),
        });
        if (!res.ok) {
          setNotice(`No se pudo notificar tu pago: ${res.error || 'intenta de nuevo'}`);
          return;
        }
        setPayModalOpen(false);
        setPayAmount('');
        setProofName('');
        setProofFile(null);
        setNotice(
          `¡Comprobante enviado! Tu pago de ${formatMXN(totalNotified)} quedó en estado «Pendiente de validación». Se descontará de tu saldo en cuanto el negocio lo apruebe.`
        );
        void fetchRemotePortal(false);
        return;
      }

      // Modo local: registrar comprobante como pendiente sin descontar deuda automáticamente
      setPayModalOpen(false);
      setPayAmount('');
      setProofName('');
      setProofFile(null);
      setNotice(
        `¡Comprobante recibido! Tu notificación de pago por ${formatMXN(totalNotified)} quedó «Pendiente de validación» por el administrador.`
      );
    } finally {
      setUploadingProof(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      {/* Header oscuro estilo PuntualPOS */}
      <header className="carbon-surface text-white border-b border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="h-8 w-8 rounded-lg bg-emerald-500 text-carbon-950 font-display font-extrabold text-sm flex items-center justify-center overflow-hidden">
                {businessLogo ? (
                  <img src={businessLogo} alt={businessTitle} className="h-full w-full object-cover" />
                ) : (
                  businessTitle.charAt(0).toUpperCase()
                )}
              </span>
              <span className="font-display font-bold text-sm">{businessTitle}</span>
            </div>
            <div className="flex items-center gap-2">
              {(customer.walletBalance ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 ring-1 ring-emerald-400/40 text-emerald-200 text-xs font-bold tabular-nums">
                  Monedero: {formatMXN(customer.walletBalance ?? 0)}
                </span>
              )}
              <Link
                to={storePath}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold"
              >
                <Store className="h-3.5 w-3.5" /> Ir a la Tienda
              </Link>
              <a
                href={`https://wa.me/${contactPhone}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Contactar
              </a>
              <button
                type="button"
                onClick={() => {
                  clearPortalSession(customer.id);
                  setPortalAuthed(false);
                  setAuthPassword('');
                }}
                title="Cerrar sesión del portal"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-rose-500/30 text-white text-xs font-semibold cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-white/10 overflow-x-auto">
            <nav className="flex items-center gap-1">
              {(
                [
                  { id: 'inicio', label: 'Inicio' },
                  { id: 'compras', label: 'Mis Compras' },
                  { id: 'cotizaciones', label: 'Cotizaciones' },
                  { id: 'estado', label: 'Estado de Cuenta' },
                  { id: 'perfil', label: 'Mi Perfil' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setSelectedSale(null);
                    setSelectedQuote(null);
                  }}
                  className={`px-3 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition cursor-pointer ${
                    tab === t.id ? 'border-emerald-400 text-white' : 'border-transparent text-carbon-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-carbon-300 shrink-0">
              <User className="h-3.5 w-3.5 text-emerald-400" /> Hola, {fullName}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {notice && (
          <div className="rounded-xl bg-emerald-950 text-white px-4 py-3 text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Detalle de Compra / Pedido + Log en Tiempo Real */}
        {selectedSale ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-carbon-700 hover:text-carbon-950 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                {selectedSale.deliveryStatus === 'no_entregada' ? 'Pedido' : 'Compra'} #{selectedSale.number}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const linkedInv = selectedSale.invoiceId
                    ? invoices.find((i) => i.id === selectedSale.invoiceId)
                    : undefined;
                  if (linkedInv || selectedSale.invoiceId) {
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          openPrintableDocument(
                            `Factura CFDI 4.0 · ${linkedInv?.folio || 'Timbrada'}`,
                            `<p><span class="badge">${linkedInv?.status || 'Timbrada'}</span></p>
                             <p><strong>Folio Fiscal (UUID):</strong> ${linkedInv?.uuid || selectedSale.invoiceId}</p>
                             <p><strong>Receptor:</strong> ${linkedInv?.customerName || customer.billing?.razonSocial || fullName} (${linkedInv?.customerRfc || customer.billing?.rfc || 'XAXX010101000'})</p>
                             <p><strong>Uso de CFDI:</strong> ${linkedInv?.cfdiUse || 'G03 - Gastos en general'} · <strong>Forma de Pago:</strong> ${selectedSale.paymentMethod}</p>
                             <div class="totals"><div class="grand"><span>Total Facturado</span><span>${formatMXN(selectedSale.total)}</span></div></div>`,
                            businessTitle
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                      >
                        <FileText className="h-3.5 w-3.5" /> Factura {linkedInv?.folio || 'CFDI'}
                      </button>
                    );
                  }
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setInvError(null);
                        setInvRazonSocial(customer.billing?.razonSocial || fullName.toUpperCase());
                        setInvRfc(customer.billing?.rfc || '');
                        setInvCp(customer.billing?.postalCode || '');
                        setInvRegime(customer.billing?.taxRegime || SAT_TAX_REGIMES[5]);
                        setInvCfdiUse(SAT_CFDI_USES[2]);
                        setInvoiceModalSale(selectedSale);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" /> Facturar esta compra
                    </button>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    const html = buildConfiguredTicketHtml({
                      general: {
                        ...general,
                        businessName: businessTitle,
                        logoUrl: businessLogo,
                        showPuntualBrand: showBrandFooter,
                      },
                      tickets,
                      folio: selectedSale.folio || `#${selectedSale.number}`,
                      isOrder: selectedSale.deliveryStatus === 'no_entregada',
                      customerName: fullName,
                      customerId: customer.id,
                      methodLabel: selectedSale.paymentMethod,
                      items: selectedSale.items.map((it) => ({
                        name: it.productName,
                        quantity: it.quantity,
                        unitPrice: it.unitPrice,
                      })),
                      subtotal: selectedSale.subtotal,
                      discount: selectedSale.discount,
                      total: selectedSale.total,
                      paidAmount: selectedSale.paidAmount,
                    });
                    openThermalTicketDocument(`Ticket #${selectedSale.number}`, html, { paperWidthMm: tickets.paperWidthMm ?? 80 });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Ver Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rowsHtml = selectedSale.items
                      .map(
                        (it) =>
                          `<tr><td>${it.productName}</td><td class="num">${it.quantity}</td><td class="num">${formatMXN(it.unitPrice)}</td><td class="num">${formatMXN(it.unitPrice * it.quantity)}</td></tr>`
                      )
                      .join('');
                    openPrintableDocument(
                      `${selectedSale.deliveryStatus === 'no_entregada' ? 'Pedido' : 'Compra'} #${selectedSale.number}`,
                      `<p><strong>Cliente:</strong> ${fullName} · <strong>Fecha:</strong> ${formatShortDate(selectedSale.date)}</p>
                       <table><thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Precio</th><th class="num">Importe</th></tr></thead><tbody>${rowsHtml}</tbody></table>
                       <div class="totals">
                         <div><span>Subtotal</span><span>${formatMXN(selectedSale.subtotal)}</span></div>
                         ${selectedSale.discount > 0 ? `<div><span>Descuento</span><span>-${formatMXN(selectedSale.discount)}</span></div>` : ''}
                         <div class="grand"><span>Total</span><span>${formatMXN(selectedSale.total)}</span></div>
                         <div><span>Abonado</span><span>${formatMXN(selectedSale.paidAmount)}</span></div>
                         <div><span>Adeudado</span><span>${formatMXN(round2(selectedSale.total - selectedSale.paidAmount))}</span></div>
                       </div>`,
                      businessTitle
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-carbon-200 text-xs font-semibold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> Descargar PDF
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-4">
                <div className="premium-card rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-sm font-bold text-carbon-950">Artículos</p>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        selectedSale.deliveryStatus === 'entregada'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {selectedSale.deliveryStatus === 'entregada' ? 'Entregado' : 'Pendiente de entrega'}
                    </span>
                  </div>
                  {selectedSale.items.length === 0 ? (
                    <p className="text-xs text-carbon-400 py-2">Sin desglose de artículos disponible.</p>
                  ) : (
                    selectedSale.items.map((it, idx) => (
                      <div key={`${it.productId}-${idx}`} className="flex items-center justify-between text-xs py-2 border-b border-carbon-100">
                        <span className="font-bold text-carbon-900">
                          {it.productName} × {it.quantity}
                        </span>
                        <span className="font-bold tabular-nums">{formatMXN(it.unitPrice * it.quantity)}</span>
                      </div>
                    ))
                  )}
                  {selectedSale.discount > 0 && (
                    <div className="flex justify-between text-xs text-carbon-500">
                      <span>Descuento</span>
                      <span className="tabular-nums">-{formatMXN(selectedSale.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-extrabold pt-2">
                    <span>Total</span>
                    <span className="tabular-nums">{formatMXN(selectedSale.total)}</span>
                  </div>
                </div>

                {/* Historial / Log de Ediciones y Movimientos en Tiempo Real */}
                <div className="premium-card rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <History className="h-4 w-4 text-emerald-600" />
                      <h3 className="font-display text-sm font-bold text-carbon-950">
                        Historial de Movimientos y Ediciones
                      </h3>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      En tiempo real
                    </span>
                  </div>
                  {(selectedSale.history && selectedSale.history.length > 0
                    ? selectedSale.history
                    : [
                        {
                          id: 'init',
                          date: selectedSale.date,
                          user: selectedSale.cashier || businessTitle,
                          branch: selectedSale.branch,
                          action:
                            selectedSale.deliveryStatus === 'no_entregada'
                              ? 'Pedido registrado'
                              : 'Venta registrada',
                          kind: 'create' as const,
                        },
                      ]
                  ).map((h) => (
                    <div
                      key={h.id}
                      className="flex items-start gap-3 text-xs py-2 border-b border-carbon-100 last:border-b-0"
                    >
                      <span className="mt-0.5 h-6 w-6 rounded-full bg-carbon-100 text-carbon-600 flex items-center justify-center shrink-0">
                        <Clock className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-carbon-900">{h.action}</p>
                        <p className="text-[11px] text-carbon-400">
                          {formatShortDate(h.date)} {h.user ? `· ${h.user}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="premium-card rounded-2xl p-5 space-y-2 text-xs h-fit">
                <p className="font-bold text-carbon-900">Resumen</p>
                <div className="flex justify-between">
                  <span className="text-carbon-500">Total</span>
                  <span className="font-bold tabular-nums">{formatMXN(selectedSale.total)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-carbon-500">Abonado</span>
                  <span className="font-bold text-emerald-700 tabular-nums">{formatMXN(selectedSale.paidAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-carbon-500">Adeudado</span>
                  <span className="font-bold text-rose-600 tabular-nums">
                    {formatMXN(round2(selectedSale.total - selectedSale.paidAmount))}
                  </span>
                </div>
                {selectedSale.payments && selectedSale.payments.length > 0 && (
                  <div className="pt-3 mt-2 border-t border-carbon-100 space-y-1.5">
                    <p className="font-bold text-carbon-800">Pagos registrados</p>
                    {selectedSale.payments.map((p) => (
                      <div key={p.id} className="flex justify-between text-[11px] text-carbon-600">
                        <span>{p.method}</span>
                        <span className="font-bold text-emerald-700 tabular-nums">{formatMXN(p.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : selectedQuote ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setSelectedQuote(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-carbon-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Cotización #{selectedQuote.number}
            </button>
            <div className="premium-card rounded-2xl p-5 space-y-3">
              {selectedQuote.items.map((it) => (
                <div key={it.productId} className="flex justify-between text-xs py-2 border-b border-carbon-100">
                  <span className="font-bold text-carbon-900">
                    {it.productName} × {it.quantity}
                  </span>
                  <span className="font-bold tabular-nums">{formatMXN(it.unitPrice * it.quantity)}</span>
                </div>
              ))}
              <div className="flex justify-between text-sm font-extrabold pt-2">
                <span>Total</span>
                <span className="tabular-nums">{formatMXN(selectedQuote.total)}</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {tab === 'inicio' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 space-y-4">
                  <div className="premium-card rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-sm font-bold text-carbon-950">Últimas Compras</h2>
                      <button
                        type="button"
                        onClick={() => setTab('compras')}
                        className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        Ver Todas →
                      </button>
                    </div>
                    <div className="divide-y divide-carbon-100">
                      {mySales.slice(0, 3).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSelectedSale(s)}
                          className="w-full py-3 flex items-center justify-between text-left hover:bg-carbon-50 px-2 rounded-xl cursor-pointer"
                        >
                          <div>
                            <p className="text-xs font-bold text-carbon-950">Compra #{s.number}</p>
                            <p className="text-[11px] text-carbon-500">{formatShortDate(s.date)}</p>
                          </div>
                          <span className="text-xs font-extrabold tabular-nums">{formatMXN(s.total)}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="premium-card rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-sm font-bold text-carbon-950">Recomendaciones de la tienda</h2>
                      <Link to={storePath} className="text-xs font-bold text-emerald-700 hover:underline">
                        Ir a la Tienda →
                      </Link>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {recommended.map((p) => (
                        <Link
                          key={p.id}
                          to={storePath}
                          className="rounded-xl border border-carbon-200/70 p-3 hover:border-emerald-400 transition space-y-2 text-center"
                        >
                          <div className="flex justify-center">
                            <ProductAvatar product={p} />
                          </div>
                          <p className="text-[11px] font-bold text-carbon-900 line-clamp-2">{p.name}</p>
                          <p className="text-xs font-extrabold text-emerald-700 tabular-nums">
                            {formatMXN(getProductPublicPrice(p))}
                          </p>
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="premium-card rounded-2xl p-5 space-y-3 h-fit">
                  <p className="text-xs font-bold text-carbon-900">Tu Deuda Total</p>
                  <p className="text-2xl font-extrabold text-carbon-950 tabular-nums">{formatMXN(totalDebt)}</p>
                  {totalDebt > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmount(String(totalDebt));
                        setPayModalOpen(true);
                      }}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      Registrar Pago
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTab('estado')}
                    className="w-full text-xs font-semibold text-emerald-700 hover:underline pt-1 cursor-pointer"
                  >
                    Ver Estado de Cuenta →
                  </button>
                </div>
              </div>
            )}

            {tab === 'compras' && (
              <div className="premium-card rounded-2xl divide-y divide-carbon-100">
                {mySales.map((s) => {
                  const debt = round2(s.total - s.paidAmount);
                  return (
                    <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <button type="button" onClick={() => setSelectedSale(s)} className="text-left cursor-pointer">
                        <p className="text-xs font-bold text-carbon-950">Compra #{s.number}</p>
                        <p className="text-[11px] text-carbon-500">{formatShortDate(s.date)}</p>
                      </button>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-extrabold tabular-nums">{formatMXN(s.total)}</span>
                        {debt > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayAmount(String(debt));
                              setPayModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Registrar Pago
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === 'cotizaciones' && (
              <div className="premium-card rounded-2xl divide-y divide-carbon-100">
                {myQuotes.length === 0 ? (
                  <p className="py-10 text-center text-xs text-carbon-500">Sin cotizaciones registradas.</p>
                ) : (
                  myQuotes.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuote(q)}
                      className="w-full p-4 flex items-center justify-between hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-bold text-carbon-950">Cotización #{q.number}</p>
                        <p className="text-[11px] text-carbon-500">{formatShortDate(q.createdAt)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-extrabold tabular-nums">{formatMXN(q.total)}</p>
                        <p className="text-[10px] text-emerald-700 font-semibold capitalize">{q.status}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}

            {tab === 'estado' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 premium-card rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-sm font-bold text-carbon-950">Compras con Deuda</h2>
                  {debtSales.length === 0 ? (
                    <p className="text-xs text-carbon-500 py-6 text-center">No tienes compras con deuda pendiente.</p>
                  ) : (
                    debtSales.map((s) => (
                      <div key={s.id} className="p-3 rounded-xl border border-carbon-200/70 flex justify-between text-xs">
                        <div>
                          <p className="font-bold text-carbon-950">Compra #{s.number}</p>
                          <p className="text-[11px] text-carbon-500">{formatShortDate(s.date)}</p>
                        </div>
                        <span className="font-extrabold text-rose-600 tabular-nums">
                          {formatMXN(round2(s.total - s.paidAmount))}
                        </span>
                      </div>
                    ))
                  )}
                </div>
                <div className="premium-card rounded-2xl p-5 space-y-3 h-fit">
                  <p className="text-xs font-bold text-carbon-900">Tu Deuda Total</p>
                  <p className="text-2xl font-extrabold tabular-nums">{formatMXN(totalDebt)}</p>
                  {totalDebt > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayAmount(String(totalDebt));
                        setPayModalOpen(true);
                      }}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Registrar Pago
                    </button>
                  )}
                </div>
              </div>
            )}

            {tab === 'perfil' && (
              <div className="premium-card rounded-2xl p-5 space-y-4 text-xs">
                <div>
                  <h2 className="font-display text-sm font-bold text-carbon-950 mb-2">Datos Básicos</h2>
                  <p><strong>Nombre:</strong> {fullName}</p>
                  <p><strong>Email:</strong> {customer.email || '—'}</p>
                  <p><strong>Teléfono:</strong> {customer.phone || '—'}</p>
                </div>
                <div className="border-t border-carbon-100 pt-4">
                  <h2 className="font-display text-sm font-bold text-carbon-950 mb-2">Datos de Facturación</h2>
                  <p><strong>Razón Social:</strong> {customer.billing?.razonSocial || '—'}</p>
                  <p><strong>RFC:</strong> {customer.billing?.rfc || '—'}</p>
                  <p><strong>Régimen Fiscal:</strong> {customer.billing?.taxRegime || '—'}</p>
                  <p><strong>Código Postal:</strong> {customer.billing?.postalCode || '—'}</p>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {showBrandFooter && (
        <footer className="py-4 text-center text-[11px] text-carbon-500 border-t border-carbon-200/70 bg-white">
          Portal impulsado por <strong className="text-carbon-900">PuntualPOS</strong>
        </footer>
      )}

      {/* Modal Registrar Pago del Cliente (Página 8) */}
      <ResponsiveModal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Registrar Pago"
        maxWidth="max-w-md"
        footer={
          <button
            type="button"
            disabled={(Number(payAmount) || 0) <= 0 || uploadingProof}
            onClick={handleNotifyPayment}
            className="w-full py-2.5 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
          >
            {uploadingProof ? 'Subiendo comprobante…' : 'Enviar comprobante para validación'}
          </button>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="space-y-2">
            <p className="font-bold text-carbon-950">1. Realiza la Transferencia al Negocio</p>
            {effectiveBankInfo?.clabe ? (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
                <p><strong>Banco:</strong> {effectiveBankInfo.bank}</p>
                <p><strong>Titular:</strong> {effectiveBankInfo.holder}</p>
                <p className="font-mono"><strong>CLABE:</strong> {effectiveBankInfo.clabe}</p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-carbon-50 border border-carbon-200 space-y-2">
                <p className="text-carbon-600">El negocio todavía no cargó sus datos bancarios. Pídeselos por WhatsApp.</p>
                <a
                  href={`https://wa.me/${contactPhone}?text=${encodeURIComponent('Hola, ¿me compartes tus datos de transferencia para realizar mi pago?')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-white border border-carbon-200 font-bold text-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Pedir Datos de Transferencia
                </a>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <p className="font-bold text-carbon-950">2. Ingresa el Monto Transferido</p>
            <input
              type="number"
              min={0.01}
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm font-bold tabular-nums"
            />
            <p className="text-carbon-500">Deuda Actual: {formatMXN(totalDebt)}</p>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-carbon-950">3. Adjunta el Comprobante (Recomendado)</p>
            <label className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 cursor-pointer text-emerald-700 font-semibold">
              <Upload className="h-4 w-4" />
              <span>{proofName || 'Seleccionar archivo (JPG, PNG o PDF)'}</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setProofFile(f);
                  setProofName(f?.name || '');
                }}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </ResponsiveModal>

      {/* Modal Facturar Compra / Pedido desde el Portal del Cliente (sincronizado en los 3 frentes) */}
      <ResponsiveModal
        open={Boolean(invoiceModalSale)}
        onClose={() => setInvoiceModalSale(null)}
        title={`Facturar ${invoiceModalSale?.deliveryStatus === 'no_entregada' ? 'Pedido' : 'Compra'} #${invoiceModalSale?.number ?? ''}`}
        subtitle="Confirma o completa tus datos fiscales CFDI 4.0. La factura se sincronizará con la tienda y tu portal."
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setInvoiceModalSale(null)}
              className="px-4 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!invoiceModalSale) return;
                const cleanRfc = invRfc.trim().toUpperCase();
                if (!invRazonSocial.trim() || cleanRfc.length < 12 || cleanRfc.length > 13 || !/^\d{5}$/.test(invCp.trim())) {
                  setInvError('Completa Razón Social, RFC válido (12-13 caracteres) y Código Postal de 5 dígitos.');
                  return;
                }
                if (localCustomer) {
                  updateCustomer(customer.id, {
                    billing: {
                      ...(customer.billing ?? { razonSocial: '', rfc: '', postalCode: '', taxRegime: SAT_TAX_REGIMES[5] }),
                      razonSocial: invRazonSocial.trim().toUpperCase(),
                      rfc: cleanRfc,
                      postalCode: invCp.trim(),
                      taxRegime: invRegime,
                    },
                  });
                }
                const emitted = emitInvoice({
                  date: new Date().toISOString(),
                  branch: invoiceModalSale.branch,
                  customerId: customer.id,
                  customerName: invRazonSocial.trim().toUpperCase(),
                  customerRfc: cleanRfc,
                  type: 'Individual',
                  saleIds: [invoiceModalSale.id],
                  cfdiUse: invCfdiUse,
                  paymentMethod: invoiceModalSale.paymentMethod || 'Efectivo',
                  status: 'Timbrada',
                  total: invoiceModalSale.total,
                });
                updateSale(
                  invoiceModalSale.id,
                  { invoiceId: emitted.id },
                  `Factura CFDI ${emitted.folio} emitida desde el Portal del Cliente`
                );
                setInvoiceModalSale(null);
                setNotice(`¡Factura ${emitted.folio} emitida y vinculada correctamente a tu compra #${invoiceModalSale.number}!`);
                void fetchRemotePortal(false);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              Emitir Factura CFDI
            </button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          {invError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {invError}
            </div>
          )}
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Razón Social *</label>
            <input
              type="text"
              value={invRazonSocial}
              onChange={(e) => setInvRazonSocial(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 uppercase"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-carbon-700 mb-1">RFC *</label>
              <input
                type="text"
                maxLength={13}
                value={invRfc}
                onChange={(e) => setInvRfc(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-carbon-700 mb-1">C.P. Fiscal *</label>
              <input
                type="text"
                maxLength={5}
                value={invCp}
                onChange={(e) => setInvCp(e.target.value.replace(/\D/g, '').slice(0, 5))}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Régimen Fiscal *</label>
            <select
              value={invRegime}
              onChange={(e) => setInvRegime(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
            >
              {SAT_TAX_REGIMES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Uso de CFDI *</label>
            <select
              value={invCfdiUse}
              onChange={(e) => setInvCfdiUse(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
            >
              {SAT_CFDI_USES.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
