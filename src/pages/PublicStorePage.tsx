import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  formatMXN,
  getProductPublicPrice,
  getProductTotalStock,
  openThermalTicketDocument,
  round2,
  useInventory,
  type BranchName,
  type InventoryProduct,
} from '../data/inventoryStore';
import { getCustomerFullName, useBusiness, type OnlineCatalogConfig } from '../data/businessStore';
import { buildConfiguredTicketHtml, usePreferences } from '../data/preferencesStore';
import { useAuth } from '../data/authStore';
import { ProductAvatar } from '../components/inventory/ui';
import {
  newUuid,
  rpcCreatePublicOrder,
  rpcGetPublicCatalog,
  rpcPublicStoreLookupCustomer,
} from '../lib/supabaseSync';
import {
  clearPortalSession,
  hashPortalPassword,
  loadLocalPortalCreds,
  saveLocalPortalCreds,
  setPortalSessionAuthenticated,
} from '../lib/portalAuth';

interface StoreCartItem {
  product: InventoryProduct;
  quantity: number;
}

interface StoreCustomerSession {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address?: string;
}

interface CompletedStoreOrder {
  saleId?: string;
  orderNumber: number;
  customerId?: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  deliveryMethod: string;
  deliveryAddress?: string;
  paymentMethod: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  total: number;
}

export default function PublicStorePage() {
  const { slug } = useParams<{ slug?: string }>();
  const { organization } = useAuth();
  const { products: localProducts, categories: localRawCategories } = useInventory();
  const { catalogConfig: localCatalogConfig, customers, addCustomer, addSale } = useBusiness();
  const { general, tickets, productPrefs, activeBranchName } = usePreferences();

  const effectiveSlug = slug || organization?.slug || null;
  const [remoteLoading, setRemoteLoading] = useState<boolean>(Boolean(slug));
  const [remoteNotFound, setRemoteNotFound] = useState(false);
  const [remoteOrg, setRemoteOrg] = useState<{
    name: string;
    logoUrl?: string | null;
    phone?: string | null;
    catalogConfig?: Partial<OnlineCatalogConfig>;
    productPrefs?: { categoryMeta?: Record<string, { imageUrl?: string; showInCatalog?: boolean }> };
  } | null>(null);
  const [remoteProducts, setRemoteProducts] = useState<InventoryProduct[] | null>(null);
  const [remoteCategories, setRemoteCategories] = useState<string[] | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const orderIdempotencyKeyRef = useRef<string>(newUuid());

  const fetchRemoteCatalog = useCallback(
    async (showSpinner = false) => {
      if (!slug) {
        setRemoteLoading(false);
        setRemoteNotFound(false);
        setRemoteOrg(null);
        setRemoteProducts(null);
        setRemoteCategories(null);
        return;
      }
      if (showSpinner) setRemoteLoading(true);
      const res = await rpcGetPublicCatalog(slug);
      if (!res || res.networkError) {
        // Error temporal de red: NO expulsar al cliente a "Tienda no encontrada" si ya había cargado
        if (showSpinner) {
          setRemoteLoading(false);
        }
        return;
      }
      if (!res.found || !res.organization) {
        setRemoteNotFound(true);
        setRemoteLoading(false);
        return;
      }
      setRemoteNotFound(false);
      setRemoteOrg({
        name: res.organization.name,
        logoUrl: res.organization.logoUrl,
        phone: (res.organization as Record<string, any>).phone ?? null,
        catalogConfig: res.organization.catalogConfig as Partial<OnlineCatalogConfig> | undefined,
        productPrefs: (res.organization as Record<string, any>).productPrefs as
          | { categoryMeta?: Record<string, { imageUrl?: string; showInCatalog?: boolean }> }
          | undefined,
      });
      setRemoteCategories(res.categories ?? []);
      const mappedProducts: InventoryProduct[] = (res.products ?? []).map((p) => ({
        id: p.id,
        type: (p.type as InventoryProduct['type']) || 'producto',
        name: p.name,
        sku: p.sku || '',
        barcode: '',
        category: p.category || 'General',
        brand: p.brand || 'Sin marca',
        unit: p.unit || 'Unidad',
        description: p.description || undefined,
        accent: p.accent || 'bg-emerald-600',
        imageUrl: p.imageUrl || undefined,
        sellInPos: true,
        showInCatalog: true,
        requiresPrescription: Boolean(p.requiresPrescription),
        trackStock: Boolean(p.trackStock),
        trackLots: false,
        allowManufacturing: false,
        chargeTaxes: p.chargeTaxes !== false,
        iva: (p.iva as InventoryProduct['iva']) || '16',
        ieps: (p.ieps as InventoryProduct['ieps']) || 'none',
        cost: 0,
        costIncludesTax: true,
        satKey: p.satKey || undefined,
        variants: Array.isArray(p.variants) ? (p.variants as InventoryProduct['variants']) : undefined,
        priceLists: [{ id: 'pl-pub', name: 'Público', price: Number(p.price) || 0 }],
        stockByBranch: [
          {
            branch: 'Sucursal Centro',
            quantity: Number(p.availableStock) || 0,
            reserved: 0,
            minStock: 0,
          },
        ],
        createdAt: new Date().toISOString(),
      }));
      setRemoteProducts(mappedProducts);
      // Reconciliar carrito en vivo con precios y disponibilidad actuales
      setCart((prev) =>
        prev
          .map((item) => {
            const fresh = mappedProducts.find((mp) => mp.id === item.product.id);
            if (!fresh) return null;
            return { ...item, product: fresh };
          })
          .filter((x): x is { product: InventoryProduct; quantity: number } => x !== null)
      );
      setRemoteLoading(false);
    },
    [slug]
  );

  // Sincronización inicial + actualización en vivo cada 12s (solo si la pestaña está visible)
  // y refresco inmediato al volver a la pestaña o recuperar internet
  useEffect(() => {
    void fetchRemoteCatalog(true);
    if (!slug) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void fetchRemoteCatalog(false);
      }
    }, 12_000);
    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void fetchRemoteCatalog(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    window.addEventListener('online', onVisibleOrOnline);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
    };
  }, [fetchRemoteCatalog, slug]);

  const products = remoteProducts ?? localProducts;
  const rawCategories = remoteCategories && remoteCategories.length > 0 ? remoteCategories : localRawCategories;
  const effectiveCategoryMeta = remoteOrg?.productPrefs?.categoryMeta ?? productPrefs.categoryMeta;
  const catalogConfig: OnlineCatalogConfig = useMemo(
    () => ({
      ...localCatalogConfig,
      ...(remoteOrg?.catalogConfig ?? {}),
      paymentMethods: {
        ...localCatalogConfig.paymentMethods,
        ...(remoteOrg?.catalogConfig?.paymentMethods ?? {}),
      },
      deliveryMethods: {
        ...localCatalogConfig.deliveryMethods,
        ...(remoteOrg?.catalogConfig?.deliveryMethods ?? {}),
      },
    }),
    [localCatalogConfig, remoteOrg?.catalogConfig]
  );

  const businessTitle = remoteOrg?.name || general.businessName || catalogConfig.title || 'Mi Tienda Principal';
  const businessLogo = remoteOrg?.logoUrl ?? general.logoUrl;
  const sanitizedWhatsapp = (catalogConfig.whatsappPhone || remoteOrg?.phone || general.phone || '').replace(/[^\d]/g, '');
  const categories = useMemo(
    () => rawCategories.filter((c) => effectiveCategoryMeta[c]?.showInCatalog !== false),
    [rawCategories, effectiveCategoryMeta]
  );

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<InventoryProduct | null>(null);
  const [detailQty, setDetailQty] = useState(1);

  const [cart, setCart] = useState<StoreCartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState(false);

  const availableDeliveryMethods = useMemo(() => {
    const opts: string[] = [];
    if (catalogConfig.deliveryMethods.coordinate) opts.push('Coordinar por WhatsApp');
    if (catalogConfig.deliveryMethods.pickup) opts.push('Retiro en Tienda');
    if (catalogConfig.deliveryMethods.delivery) opts.push('Envío a Domicilio');
    return opts.length > 0 ? opts : ['Coordinar por WhatsApp'];
  }, [catalogConfig.deliveryMethods]);

  const availablePaymentMethods = useMemo(() => {
    const opts: string[] = [];
    if (catalogConfig.paymentMethods.cashOnDelivery) opts.push('Contra Entrega');
    if (catalogConfig.paymentMethods.coordinate) opts.push('Coordinar por WhatsApp');
    if (catalogConfig.paymentMethods.transfer) opts.push('Transferencia');
    if (catalogConfig.paymentMethods.cards) opts.push('Tarjeta de Débito / Crédito');
    if (catalogConfig.paymentMethods.credit) opts.push('A Crédito');
    return opts.length > 0 ? opts : ['Contra Entrega'];
  }, [catalogConfig.paymentMethods]);

  // Checkout fields (Página 66)
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState(availableDeliveryMethods[0]);
  const [paymentMethod, setPaymentMethod] = useState(availablePaymentMethods[0]);
  const [buyerAddress, setBuyerAddress] = useState('');
  const [orderCompletedNumber, setOrderCompletedNumber] = useState<number | null>(null);
  const [completedOrder, setCompletedOrder] = useState<CompletedStoreOrder | null>(null);

  // Sesión de Cliente en el Catálogo en Línea (vinculada con Portal del Cliente y Tenant Admin)
  const storeSessionKey = `puntual_store_customer_${effectiveSlug || 'local'}`;
  const [storeCustomer, setStoreCustomer] = useState<StoreCustomerSession | null>(() => {
    try {
      const raw = sessionStorage.getItem(storeSessionKey);
      return raw ? (JSON.parse(raw) as StoreCustomerSession) : null;
    } catch {
      return null;
    }
  });
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  // Prellenar datos del comprador si el cliente inició sesión
  useEffect(() => {
    if (storeCustomer) {
      setBuyerName(`${storeCustomer.firstName} ${storeCustomer.lastName}`.trim());
      setBuyerEmail(storeCustomer.email);
      if (storeCustomer.phone) setBuyerPhone(storeCustomer.phone.replace(/^\+52\s*/, ''));
      if (storeCustomer.address) setBuyerAddress(storeCustomer.address);
    }
  }, [storeCustomer]);

  // Detectar automáticamente si el correo capturado en checkout ya pertenece a un cliente del negocio
  const matchedCheckoutCustomer = useMemo(() => {
    if (storeCustomer) return storeCustomer;
    const clean = buyerEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return null;
    const local = customers.find((c) => c.email && c.email.trim().toLowerCase() === clean);
    if (!local) return null;
    return {
      id: local.id,
      firstName: local.firstName,
      lastName: local.lastName,
      email: local.email,
      phone: local.phone,
      address: local.address,
    };
  }, [storeCustomer, buyerEmail, customers]);

  const handleStoreLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setLoginError('Ingresa un correo electrónico válido.');
      return;
    }
    setLoginBusy(true);
    try {
      // 1. Buscar primero en clientes locales del tenant
      let found: StoreCustomerSession | null = null;
      const localMatch = customers.find((c) => c.email && c.email.trim().toLowerCase() === cleanEmail);
      if (localMatch) {
        found = {
          id: localMatch.id,
          firstName: localMatch.firstName,
          lastName: localMatch.lastName,
          email: localMatch.email,
          phone: localMatch.phone,
          address: localMatch.address,
        };
      } else if (effectiveSlug) {
        // 2. Buscar en Supabase para clientes remotos en /tienda/:slug
        const remote = await rpcPublicStoreLookupCustomer(effectiveSlug, cleanEmail);
        if (remote.found && remote.customer) {
          found = {
            id: remote.customer.id,
            firstName: remote.customer.firstName,
            lastName: remote.customer.lastName,
            email: remote.customer.email,
            phone: remote.customer.phone,
            address: remote.customer.address,
          };
        }
      }

      if (!found) {
        setLoginError(
          'No encontramos un cliente registrado con ese correo en esta tienda. Al finalizar tu compra se creará tu cuenta automáticamente.'
        );
        return;
      }

      // Verificar contraseña si el cliente ya tiene contraseña configurada en su Portal
      const creds = loadLocalPortalCreds(found.id);
      const existingHash = localMatch?.portalPasswordHash || creds?.passwordHash;
      if (existingHash) {
        if (!loginPassword) {
          setLoginError('Este cliente tiene contraseña configurada. Ingresa tu contraseña para continuar.');
          return;
        }
        const hash = await hashPortalPassword(loginPassword, cleanEmail);
        if (hash !== existingHash) {
          setLoginError('Contraseña incorrecta. Verifica tus datos e intenta nuevamente.');
          return;
        }
      } else if (loginPassword.length >= 6) {
        // Si no tenía contraseña aún y escribió una nueva, guardarla
        const hash = await hashPortalPassword(loginPassword, cleanEmail);
        saveLocalPortalCreds({
          customerId: found.id,
          email: cleanEmail,
          passwordHash: hash,
          updatedAt: new Date().toISOString(),
        });
      }

      setStoreCustomer(found);
      try {
        sessionStorage.setItem(storeSessionKey, JSON.stringify(found));
      } catch {
        // ignore
      }
      setPortalSessionAuthenticated(found.id, cleanEmail);
      setLoginModalOpen(false);
      setLoginPassword('');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleStoreLogout = () => {
    if (storeCustomer) {
      clearPortalSession(storeCustomer.id);
    }
    setStoreCustomer(null);
    try {
      sessionStorage.removeItem(storeSessionKey);
    } catch {
      // ignore
    }
  };

  const buildStoreTicketHtml = (ord: CompletedStoreOrder) =>
    buildConfiguredTicketHtml({
      general: {
        ...general,
        businessName: businessTitle,
        logoUrl: businessLogo || general.logoUrl,
      },
      tickets,
      folio: `#${ord.orderNumber}`,
      saleId: ord.saleId,
      isOrder: true,
      branchName: effectiveBranch,
      customerName: ord.buyerName,
      customerId: ord.customerId,
      methodLabel: ord.paymentMethod,
      deliveryText: ord.deliveryAddress
        ? `${ord.deliveryMethod} — ${ord.deliveryAddress}`
        : ord.deliveryMethod,
      items: ord.items,
      subtotal: ord.total,
      discount: 0,
      total: ord.total,
      paidAmount: 0,
    });

  const buildTicketEmailMailto = (ord: CompletedStoreOrder) => {
    const portalLink = ord.customerId
      ? `${window.location.origin}/portal/${ord.customerId}`
      : ord.saleId
        ? `${window.location.origin}/portal/venta/${ord.saleId}`
        : `${window.location.origin}/tienda`;
    const itemsList = ord.items
      .map((i) => `- ${i.quantity}x ${i.name}: ${formatMXN(i.unitPrice * i.quantity)}`)
      .join('\n');
    const subject = encodeURIComponent(`Tu Ticket #${ord.orderNumber} de ${businessTitle} — Facturación y Seguimiento`);
    const body = encodeURIComponent(
      `Hola ${ord.buyerName},\n\n` +
        `Gracias por tu compra en ${businessTitle}.\n\n` +
        `Resumen del Ticket #${ord.orderNumber}:\n${itemsList}\n\n` +
        `Total: ${formatMXN(ord.total)}\n` +
        `Entrega: ${ord.deliveryMethod}${ord.deliveryAddress ? ` (${ord.deliveryAddress})` : ''}\n` +
        `Forma de pago: ${ord.paymentMethod}\n\n` +
        `Para ver el seguimiento en tiempo real y emitir tu factura CFDI 4.0 entra a tu Portal de Cliente:\n${portalLink}\n\n` +
        `¡Gracias por tu preferencia!\n${businessTitle}`
    );
    return `mailto:${encodeURIComponent(ord.buyerEmail || '')}?subject=${subject}&body=${body}`;
  };

  const effectiveDeliveryMethod = availableDeliveryMethods.includes(deliveryMethod)
    ? deliveryMethod
    : availableDeliveryMethods[0];
  const effectivePaymentMethod = availablePaymentMethods.includes(paymentMethod)
    ? paymentMethod
    : availablePaymentMethods[0];

  const effectiveBranch = (activeBranchName || 'Sucursal Centro') as BranchName;
  const getStoreStock = (p: InventoryProduct) => {
    if (!p.trackStock || p.type === 'servicio') return 999;
    if (remoteProducts) return p.stockByBranch[0]?.quantity ?? 0;
    return getProductTotalStock(p, effectiveBranch);
  };

  if (remoteLoading) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3 text-carbon-600">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-xs font-semibold">Cargando catálogo en línea…</p>
      </div>
    );
  }

  if (remoteNotFound) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md premium-card rounded-3xl p-8 space-y-3">
          <h1 className="font-display text-xl font-extrabold text-carbon-950">Tienda no encontrada</h1>
          <p className="text-xs text-carbon-600">
            Verifica el enlace compartido por el negocio e intenta nuevamente.
          </p>
        </div>
      </div>
    );
  }

  if (!catalogConfig.enabled) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md premium-card rounded-3xl p-8 space-y-4">
          <span className="h-14 w-14 rounded-2xl bg-carbon-950 text-emerald-400 font-display font-extrabold text-xl flex items-center justify-center mx-auto">
            {businessTitle.charAt(0).toUpperCase()}
          </span>
          <h1 className="font-display text-xl font-extrabold text-carbon-950">{businessTitle}</h1>
          <p className="text-xs text-carbon-600 leading-relaxed">
            Nuestro catálogo en línea está pausado temporalmente. Contáctanos por WhatsApp para realizar tu pedido directamente.
          </p>
          {sanitizedWhatsapp && (
            <a
              href={`https://wa.me/${sanitizedWhatsapp}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" /> Contactar por WhatsApp
            </a>
          )}
        </div>
      </div>
    );
  }

  const visibleProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.showInCatalog) return false;
      if (effectiveCategoryMeta[p.category]?.showInCatalog === false) return false;
      if (selectedCategory && p.category !== selectedCategory) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, query, selectedCategory, effectiveCategoryMeta]);

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const cartTotal = round2(cart.reduce((s, c) => s + getProductPublicPrice(c.product) * c.quantity, 0));

  const addToCart = (product: InventoryProduct, qty: number) => {
    const maxStock = getStoreStock(product);
    if (product.trackStock && product.type !== 'servicio' && !catalogConfig.allowOutOfStockOrders && maxStock <= 0) {
      return;
    }
    setCart((prev) => {
      const ex = prev.find((c) => c.product.id === product.id);
      const nextQty = (ex?.quantity ?? 0) + qty;
      const cappedQty =
        product.trackStock && product.type !== 'servicio' && !catalogConfig.allowOutOfStockOrders
          ? Math.min(maxStock, nextQty)
          : nextQty;
      if (ex) return prev.map((c) => (c.product.id === product.id ? { ...c, quantity: cappedQty } : c));
      return [...prev, { product, quantity: cappedQty }];
    });
    setCartOpen(true);
  };

  const handlePlaceOrder = async () => {
    if (!buyerName.trim() || !buyerPhone.trim() || cart.length === 0 || submittingOrder) return;
    setOrderError(null);

    if (effectiveSlug) {
      setSubmittingOrder(true);
      const res = await rpcCreatePublicOrder({
        orgSlug: effectiveSlug,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        buyerEmail: buyerEmail.trim(),
        deliveryMethod: effectiveDeliveryMethod,
        deliveryAddress: buyerAddress.trim() || undefined,
        paymentMethod: effectivePaymentMethod,
        items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        idempotencyKey: orderIdempotencyKeyRef.current,
      });
      setSubmittingOrder(false);
      if (!res.ok) {
        const msg = res.error?.includes('STOCK_INSUFFICIENT')
          ? 'Uno o más productos acaban de quedarse sin stock suficiente. Revisa tu carrito e intenta de nuevo.'
          : res.error?.includes('PRODUCT_UNAVAILABLE')
            ? 'Uno de los productos de tu carrito ya no está disponible en el catálogo. Actualizamos tu carrito.'
            : res.error?.includes('STORE_DISABLED')
              ? 'Esta tienda en línea se encuentra pausada temporalmente.'
              : res.error || 'No se pudo enviar tu pedido. Revisa tu conexión e intenta nuevamente.';
        setOrderError(msg);
        void fetchRemoteCatalog(false);
        return;
      }
      orderIdempotencyKeyRef.current = newUuid();
      const orderNum = res.orderNumber ?? 1;
      const resolvedCustId = res.customerId || matchedCheckoutCustomer?.id;
      const snap: CompletedStoreOrder = {
        saleId: res.saleId,
        orderNumber: orderNum,
        customerId: resolvedCustId,
        buyerName: buyerName.trim(),
        buyerEmail: buyerEmail.trim(),
        buyerPhone: buyerPhone.trim(),
        deliveryMethod: effectiveDeliveryMethod,
        deliveryAddress: buyerAddress.trim() || undefined,
        paymentMethod: effectivePaymentMethod,
        items:
          res.items && res.items.length > 0
            ? res.items.map((it) => ({
                name: it.productName,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
              }))
            : cart.map((c) => ({
                name: c.product.name,
                quantity: c.quantity,
                unitPrice: getProductPublicPrice(c.product),
              })),
        total: res.total ?? cartTotal,
      };
      setCompletedOrder(snap);
      setOrderCompletedNumber(orderNum);
      setCart([]);
      void fetchRemoteCatalog(false);
      return;
    }

    // Modo local/tenant autenticado: asociar al cliente existente por correo o crear cliente nuevo
    let linkedCustomerId = matchedCheckoutCustomer?.id;
    let linkedCustomerName = buyerName.trim();
    if (!linkedCustomerId && buyerEmail.trim()) {
      const parts = buyerName.trim().split(' ');
      const createdCust = addCustomer({
        firstName: parts[0] || 'Cliente',
        lastName: parts.slice(1).join(' '),
        phone: buyerPhone.trim().startsWith('+') ? buyerPhone.trim() : `+52 ${buyerPhone.trim()}`,
        email: buyerEmail.trim().toLowerCase(),
        address: buyerAddress.trim() || undefined,
      });
      linkedCustomerId = createdCust.id;
      linkedCustomerName = getCustomerFullName(createdCust);
    }

    const sale = addSale({
      branch: effectiveBranch,
      date: new Date().toISOString(),
      customerId: linkedCustomerId,
      customerName: linkedCustomerName,
      paymentStatus: 'impaga',
      deliveryStatus: 'no_entregada',
      deliveryMethod: effectiveDeliveryMethod === 'Retiro en Tienda' ? 'retiro' : 'envio',
      deliveryAddress: buyerAddress.trim() || undefined,
      channel: 'Catálogo en Línea',
      cashier: 'Catálogo en Línea',
      paymentMethod: effectivePaymentMethod,
      items: cart.map((c) => ({
        productId: c.product.id,
        productName: c.product.name,
        quantity: c.quantity,
        unitPrice: getProductPublicPrice(c.product),
        unitCost: c.product.cost,
      })),
      subtotal: cartTotal,
      discount: 0,
      total: cartTotal,
      paidAmount: 0,
      payments: [],
      notes: `Entrega: ${effectiveDeliveryMethod}${buyerAddress.trim() ? ` (${buyerAddress.trim()})` : ''} · Tel: +52 ${buyerPhone}${buyerEmail ? ` · ${buyerEmail}` : ''}`,
    });

    const snap: CompletedStoreOrder = {
      saleId: sale.id,
      orderNumber: sale.number,
      customerId: linkedCustomerId,
      buyerName: linkedCustomerName,
      buyerEmail: buyerEmail.trim(),
      buyerPhone: buyerPhone.trim(),
      deliveryMethod: effectiveDeliveryMethod,
      deliveryAddress: buyerAddress.trim() || undefined,
      paymentMethod: effectivePaymentMethod,
      items: cart.map((c) => ({
        name: c.product.name,
        quantity: c.quantity,
        unitPrice: getProductPublicPrice(c.product),
      })),
      total: cartTotal,
    };
    setCompletedOrder(snap);
    setOrderCompletedNumber(sale.number);
    setCart([]);
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      {/* Navbar pública */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-carbon-950/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedProduct(null);
              setCheckoutMode(false);
              setOrderCompletedNumber(null);
            }}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <span className="h-9 w-9 rounded-xl bg-carbon-950 text-emerald-400 font-display font-extrabold text-sm flex items-center justify-center overflow-hidden">
              {businessLogo ? (
                <img src={businessLogo} alt={businessTitle} className="h-full w-full object-cover" />
              ) : (
                businessTitle.charAt(0).toUpperCase()
              )}
            </span>
            <span className="font-display font-bold text-sm text-carbon-950 hidden sm:inline">{businessTitle}</span>
          </button>

          {!checkoutMode && (
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar productos…"
                className="w-full rounded-full border border-carbon-200 bg-carbon-50/70 pl-9 pr-4 py-2 text-xs focus:outline-none focus:bg-white focus:border-emerald-500"
              />
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {storeCustomer ? (
              <>
                <Link
                  to={`/portal/${storeCustomer.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-bold transition-colors"
                  title="Ver mis compras, pedidos y facturar en mi Portal de Cliente"
                >
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="hidden md:inline">{storeCustomer.firstName} ·</span>
                  <span>Mi Portal</span>
                </Link>
                <button
                  type="button"
                  onClick={handleStoreLogout}
                  title="Cerrar sesión de cliente"
                  className="p-2 rounded-full border border-carbon-200 text-carbon-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setLoginError(null);
                  setLoginModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-carbon-200 bg-white hover:bg-carbon-50 text-carbon-800 text-xs font-bold transition-colors cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Iniciar sesión</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 transition-colors cursor-pointer"
            >
              <ShoppingCart className="h-4 w-4" />
              <span className="tabular-nums">{cartCount}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        {/* 1. Confirmación de Pedido + Ticket Automático + Enlace a Portal / Facturación */}
        {orderCompletedNumber && completedOrder ? (
          <div className="max-w-lg mx-auto premium-card rounded-3xl p-7 text-center space-y-4 my-6">
            <span className="h-14 w-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-8 w-8" />
            </span>
            <div>
              <h1 className="font-display text-xl font-extrabold text-carbon-950">
                ¡Pedido #{orderCompletedNumber} registrado!
              </h1>
              <p className="text-xs text-carbon-600 mt-1">
                Tu pedido quedó sincronizado en <strong>{businessTitle}</strong> y tu ticket ya está listo para imprimir,
                enviar por correo o facturar.
              </p>
            </div>

            {completedOrder.customerId && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-800 inline-flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-emerald-600" />
                Asociado a la cuenta de {completedOrder.buyerName}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  openThermalTicketDocument(
                    `Ticket Pedido #${completedOrder.orderNumber}`,
                    buildStoreTicketHtml(completedOrder),
                    { paperWidthMm: tickets.paperWidthMm ?? 80 }
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-carbon-800 cursor-pointer"
              >
                <Printer className="h-4 w-4 text-emerald-400" /> Ver / Imprimir Ticket
              </button>
              <a
                href={buildTicketEmailMailto(completedOrder)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-carbon-800 text-xs font-bold"
              >
                <Mail className="h-4 w-4 text-sky-600" /> Enviar Ticket por Correo
              </a>
            </div>

            <div className="flex flex-col gap-2">
              <Link
                to={
                  completedOrder.customerId
                    ? `/portal/${completedOrder.customerId}${completedOrder.saleId ? `?invoiceSale=${completedOrder.saleId}` : ''}`
                    : completedOrder.saleId
                      ? `/portal/venta/${completedOrder.saleId}`
                      : effectiveSlug
                        ? `/tienda/${effectiveSlug}`
                        : '/tienda'
                }
                className="inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold"
              >
                <FileText className="h-4 w-4" />
                {completedOrder.customerId
                  ? 'Ir a mi Portal de Cliente y Facturar'
                  : 'Registrar mis datos y Facturar este Pedido'}
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>

              {sanitizedWhatsapp && (
                <a
                  href={`https://wa.me/${sanitizedWhatsapp}?text=${encodeURIComponent(`Hola! Acabo de realizar el Pedido #${orderCompletedNumber} a nombre de ${completedOrder.buyerName} por ${formatMXN(completedOrder.total)}.`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" /> Coordinar por WhatsApp
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  setOrderCompletedNumber(null);
                  setCompletedOrder(null);
                  setCheckoutMode(false);
                }}
                className="py-2.5 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Seguir comprando
              </button>
            </div>
          </div>
        ) : checkoutMode ? (
          /* 2. Finalizar Pedido (Página 66) */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 premium-card rounded-2xl p-6 space-y-5">
              <button
                type="button"
                onClick={() => setCheckoutMode(false)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-carbon-600 hover:text-carbon-950 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Volver al catálogo
              </button>

              <div className="space-y-3">
                <h2 className="font-display text-base font-bold text-carbon-950">Contacto</h2>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Nombre *</label>
                  <input
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Ingresa tu nombre"
                    className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Teléfono celular *</label>
                  <div className="flex rounded-xl border border-carbon-200 overflow-hidden">
                    <span className="px-3 py-2.5 bg-carbon-50 text-xs font-semibold border-r border-carbon-200">🇲🇽 +52</span>
                    <input
                      type="tel"
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      placeholder="Ingresa tu teléfono celular"
                      className="flex-1 px-3 py-2.5 text-sm focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">
                    Correo electrónico (para recibir tu ticket y facturar)
                  </label>
                  <input
                    type="email"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="ejemplo@ejemplo.com"
                    className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm"
                  />
                  {matchedCheckoutCustomer && (
                    <p className="mt-1.5 text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5" />
                      Cliente detectado: {matchedCheckoutCustomer.firstName} {matchedCheckoutCustomer.lastName} · Esta compra se vinculará automáticamente a tu Portal de Cliente.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-base font-bold text-carbon-950">Entrega</h2>
                {availableDeliveryMethods.map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-3 p-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      effectiveDeliveryMethod === opt ? 'border-emerald-500 bg-emerald-50/30' : 'border-carbon-200'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={effectiveDeliveryMethod === opt}
                      onChange={() => setDeliveryMethod(opt)}
                      className="accent-emerald-600"
                    />
                    {opt}
                  </label>
                ))}
                {effectiveDeliveryMethod === 'Envío a Domicilio' && (
                  <input
                    type="text"
                    value={buyerAddress}
                    onChange={(e) => setBuyerAddress(e.target.value)}
                    placeholder="Dirección de entrega (calle, número, colonia, referencias)…"
                    className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs"
                  />
                )}
              </div>

              <div className="space-y-2">
                <h2 className="font-display text-base font-bold text-carbon-950">Pago</h2>
                {availablePaymentMethods.map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-3 p-3.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      effectivePaymentMethod === opt ? 'border-emerald-500 bg-emerald-50/30' : 'border-carbon-200'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={effectivePaymentMethod === opt}
                      onChange={() => setPaymentMethod(opt)}
                      className="accent-emerald-600"
                    />
                    {opt}
                  </label>
                ))}
              </div>

              {orderError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {orderError}
                </div>
              )}

              <button
                type="button"
                disabled={
                  !buyerName.trim() ||
                  !buyerPhone.trim() ||
                  (effectiveDeliveryMethod === 'Envío a Domicilio' && !buyerAddress.trim()) ||
                  cart.length === 0 ||
                  submittingOrder
                }
                onClick={() => void handlePlaceOrder()}
                className="w-full py-3 rounded-xl bg-carbon-950 text-white text-sm font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submittingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
                {submittingOrder ? 'Enviando pedido…' : `Realizar Pedido · ${formatMXN(cartTotal)}`}
              </button>
            </div>

            <div className="premium-card rounded-2xl p-5 space-y-4 h-fit">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-carbon-950">Tu Pedido</h3>
                <button
                  type="button"
                  onClick={() => setCartOpen(true)}
                  className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Editar
                </button>
              </div>
              <div className="divide-y divide-carbon-100">
                {cart.map((c) => (
                  <div key={c.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProductAvatar product={c.product} size="sm" />
                      <div className="min-w-0">
                        <p className="font-bold text-carbon-950 truncate">{c.product.name}</p>
                        <p className="text-[11px] text-carbon-500">{c.quantity} unidad(es)</p>
                      </div>
                    </div>
                    <span className="font-bold tabular-nums">
                      {formatMXN(getProductPublicPrice(c.product) * c.quantity)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-sm font-extrabold pt-3 border-t border-carbon-100">
                <span>Total</span>
                <span className="tabular-nums">{formatMXN(cartTotal)}</span>
              </div>
            </div>
          </div>
        ) : selectedProduct ? (
          /* 3. Detalle de Producto (Página 64) */
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setSelectedProduct(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Volver al listado
            </button>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 premium-card rounded-3xl p-6 sm:p-8 items-center">
              <div className="aspect-square rounded-2xl bg-carbon-50 flex items-center justify-center overflow-hidden">
                {selectedProduct.imageUrl ? (
                  <img
                    src={selectedProduct.imageUrl}
                    alt={selectedProduct.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ProductAvatar product={selectedProduct} size="lg" />
                )}
              </div>
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                    {selectedProduct.category}
                  </span>
                  {selectedProduct.requiresPrescription && (
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold">
                      Requiere receta médica al entregar
                    </span>
                  )}
                </div>
                <h1 className="font-display text-2xl font-extrabold text-carbon-950">{selectedProduct.name}</h1>
                <p className="text-2xl font-extrabold text-carbon-950 tabular-nums">
                  {formatMXN(getProductPublicPrice(selectedProduct))}
                </p>
                {selectedProduct.description && (
                  <p className="text-xs text-carbon-600 leading-relaxed">{selectedProduct.description}</p>
                )}
                {(() => {
                  const detailStock = getStoreStock(selectedProduct);
                  const detailOutOfStock =
                    selectedProduct.trackStock &&
                    selectedProduct.type !== 'servicio' &&
                    detailStock <= 0 &&
                    !catalogConfig.allowOutOfStockOrders;
                  return (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-carbon-700 mb-1">
                          Cantidad{' '}
                          {catalogConfig.showStock && selectedProduct.trackStock && selectedProduct.type !== 'servicio' && (
                            <span className="text-carbon-400 font-normal">({detailStock} disponibles)</span>
                          )}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={!catalogConfig.allowOutOfStockOrders && selectedProduct.trackStock ? Math.max(1, detailStock) : undefined}
                          value={detailQty}
                          onChange={(e) => {
                            const raw = Math.max(1, Number(e.target.value) || 1);
                            const capped =
                              !catalogConfig.allowOutOfStockOrders && selectedProduct.trackStock && selectedProduct.type !== 'servicio'
                                ? Math.min(Math.max(1, detailStock), raw)
                                : raw;
                            setDetailQty(capped);
                          }}
                          className="w-28 rounded-xl border border-carbon-200 px-3 py-2 text-sm font-bold text-center tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={detailOutOfStock}
                        onClick={() => addToCart(selectedProduct, detailQty)}
                        className="w-full py-3 rounded-xl bg-carbon-950 text-white text-sm font-bold hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        {detailOutOfStock ? 'Producto sin stock' : 'Agregar al carrito'}
                      </button>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        ) : (
          /* 4. Portada del Catálogo Público (Página 63) */
          <div className="space-y-8">
            <div className={`rounded-3xl bg-gradient-to-br ${catalogConfig.bannerColor} text-white p-8 sm:p-14 text-center space-y-3 shadow-xl`}>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight">
                {catalogConfig.title}
              </h1>
              <p className="text-xs sm:text-sm text-white/75 max-w-lg mx-auto">{catalogConfig.subtitle}</p>
            </div>

            {/* Categorías Destacadas */}
            <div className="space-y-3">
              <h2 className="font-display text-base font-extrabold text-carbon-950 text-center">
                Categorías Destacadas
              </h2>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('')}
                  className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer ${
                    selectedCategory === '' ? 'bg-carbon-950 text-white' : 'bg-white border border-carbon-200 text-carbon-700'
                  }`}
                >
                  Todas
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer ${
                      selectedCategory === cat ? 'bg-carbon-950 text-white' : 'bg-white border border-carbon-200 text-carbon-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Productos */}
            <div className="space-y-4">
              <h2 className="font-display text-base font-extrabold text-carbon-950 text-center">
                Productos más Vendidos
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {visibleProducts.map((p) => {
                  const availStock = getStoreStock(p);
                  const outOfStock = p.trackStock && p.type !== 'servicio' && availStock <= 0 && !catalogConfig.allowOutOfStockOrders;
                  return (
                    <div
                      key={p.id}
                      className="premium-card rounded-2xl p-4 flex flex-col justify-between gap-3 hover:ring-2 hover:ring-emerald-500/30 transition"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProduct(p);
                          setDetailQty(1);
                        }}
                        className="text-left space-y-3 cursor-pointer"
                      >
                        <div className="aspect-square rounded-xl bg-carbon-50 flex items-center justify-center overflow-hidden">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                          ) : (
                            <ProductAvatar product={p} size="lg" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-carbon-950 line-clamp-2">{p.name}</p>
                          <div className="flex items-center justify-between gap-2 mt-1">
                            <p className="text-sm font-extrabold text-emerald-700 tabular-nums">
                              {formatMXN(getProductPublicPrice(p))}
                            </p>
                            {catalogConfig.showStock && p.trackStock && p.type !== 'servicio' && (
                              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${availStock > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>
                                {availStock > 0 ? `${availStock} disp.` : 'Agotado'}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(p, 1)}
                        className="w-full py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        {outOfStock ? 'Sin stock' : 'Agregar'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {general.showPuntualBrand && (
        <footer className="py-5 text-center text-xs text-carbon-500 border-t border-carbon-200/70 bg-white">
          Catálogo en línea impulsado por <Link to="/" className="font-bold text-carbon-950 hover:text-emerald-600">PuntualPOS</Link>
        </footer>
      )}

      {/* Drawer Mi Carrito (Página 65) */}
      <AnimatePresence>
        {cartOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCartOpen(false)}
              className="fixed inset-0 bg-carbon-950/50 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: 400 }}
              animate={{ x: 0 }}
              exit={{ x: 400 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl flex flex-col"
            >
              <div className="px-5 py-4 border-b border-carbon-100 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-carbon-950">Mi Carrito ({cartCount})</h2>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 divide-y divide-carbon-100">
                {cart.length === 0 ? (
                  <p className="text-xs text-carbon-400 text-center py-12">Tu carrito está vacío.</p>
                ) : (
                  cart.map((c) => (
                    <div key={c.product.id} className="py-3.5 flex items-center gap-3">
                      <ProductAvatar product={c.product} />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-carbon-950 truncate">{c.product.name}</p>
                        <p className="text-xs text-carbon-500 tabular-nums">
                          {formatMXN(getProductPublicPrice(c.product))}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={
                              !catalogConfig.allowOutOfStockOrders &&
                              c.product.trackStock &&
                              c.product.type !== 'servicio'
                                ? Math.max(1, getStoreStock(c.product))
                                : undefined
                            }
                            value={c.quantity}
                            onChange={(e) => {
                              const raw = Math.max(1, Number(e.target.value) || 1);
                              const maxAvail = getStoreStock(c.product);
                              const q =
                                !catalogConfig.allowOutOfStockOrders &&
                                c.product.trackStock &&
                                c.product.type !== 'servicio'
                                  ? Math.min(raw, Math.max(1, maxAvail))
                                  : raw;
                              setCart((prev) =>
                                prev.map((x) => (x.product.id === c.product.id ? { ...x, quantity: q } : x))
                              );
                            }}
                            className="w-16 rounded-lg border border-carbon-200 px-2 py-1 text-xs font-bold text-center tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => setCart((prev) => prev.filter((x) => x.product.id !== c.product.id))}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold tabular-nums">
                        {formatMXN(getProductPublicPrice(c.product) * c.quantity)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="p-5 border-t border-carbon-100 space-y-3 bg-carbon-50/70">
                <div className="flex justify-between text-sm font-extrabold text-carbon-950">
                  <span>Total</span>
                  <span className="tabular-nums">{formatMXN(cartTotal)}</span>
                </div>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => {
                    setCartOpen(false);
                    setCheckoutMode(true);
                  }}
                  className="w-full py-3 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
                >
                  Ir a Finalizar el Pedido
                </button>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="w-full py-2.5 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Seguir Comprando
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Inicio de Sesión para Clientes en Catálogo en Línea */}
      {loginModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/55 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-carbon-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LogIn className="h-4 w-4 text-emerald-600" />
                <h3 className="font-display text-sm font-bold text-carbon-950">Iniciar Sesión de Cliente</h3>
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleStoreLogin} className="p-5 space-y-3.5">
              <p className="text-xs text-carbon-500">
                Ingresa tu correo registrado en <strong>{businessTitle}</strong> para vincular tus compras, pedidos y
                facturación con tu Portal de Cliente.
              </p>
              {loginError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {loginError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Correo electrónico</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">
                  Contraseña <span className="text-carbon-400 font-normal">(si ya configuraste tu portal)</span>
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <button
                type="submit"
                disabled={loginBusy}
                className="w-full py-2.5 rounded-xl bg-carbon-950 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                {loginBusy ? 'Verificando…' : 'Entrar a mi cuenta'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
