import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Barcode,
  Calculator,
  Lock,
  Minus,
  Percent,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  StickyNote,
  Store,
  Trash2,
  Truck,
  UserPlus,
  Wifi,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SyncStatusBadge } from '../components/app/SyncStatusBadge';
import { useAuth } from '../data/authStore';
import { loadPosDraft, savePosDraft } from '../lib/syncEngine';
import { loadLocalPinLockState, saveLocalPinLockState } from '../lib/cashSecurity';
import {
  initialPosCustomers,
  posSellers,
  type PosCustomer,
  type PosProduct,
  type PosTicketTab,
} from '../data/posData';
import { PosCheckoutModal, type PosCompletedSaleSummary } from '../components/pos/PosCheckoutModal';
import { PosQuickModals, type QuickModalKind } from '../components/pos/PosQuickModals';
import { PosPinLockOverlay, SupervisorPinModal } from '../components/pos/PosSecurityModals';
import { QuickCreateProductModal } from '../components/inventory/ProductsModule';
import {
  computeTaxBreakdown,
  getIepsRate,
  getIvaRate,
  getProductAvailableStock,
  getProductPublicPrice,
  round2,
  useInventory,
  type BranchName,
} from '../data/inventoryStore';
import { industryPosCatalog } from '../data/industryPosCatalog';
import { getCustomerFullName, useBusiness } from '../data/businessStore';
import { usePreferences } from '../data/preferencesStore';

function createEmptyTab(index: number, defaultSeller?: string): PosTicketTab {
  return {
    id: `tab-${Date.now()}-${index}`,
    label: `Venta #${index}`,
    mode: 'venta',
    items: [],
    customer: null,
    seller: defaultSeller || posSellers[0],
    discountPercent: 0,
    note: '',
  };
}

interface PosPageProps {
  contained?: boolean;
  preloadSampleTicket?: boolean;
}

export default function PosPage({ contained = false, preloadSampleTicket = false }: PosPageProps = {}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [lastCompletedSaleId, setLastCompletedSaleId] = useState<string | null>(null);
  const { organizationId } = useAuth();
  const { activeIndustry, products: inventoryProducts, applySaleStockMovement } = useInventory();
  const {
    customers: businessCustomers,
    sales: businessSales,
    promotions,
    moneyMovements,
    completePosSaleAtomic,
    addCustomer,
    emitInvoice,
    getActiveShift,
    getUserOpenShift,
    openCashShift,
    heartbeatShift,
    logSecurityEvent,
  } = useBusiness();
  const {
    general,
    activeUser,
    branches,
    activeBranchName,
    registers,
    resolvedActiveRegisterName,
    setActiveRegisterName,
    canAccessRegister,
    hasPermission,
    cashSecurity,
    hasActiveUserPinConfigured,
    hasAnyMasterPinConfigured,
    salesConfig,
    customerPrefs,
    priceListsPrefs,
    productPrefs,
    devices,
    clip,
    allSellers,
  } = usePreferences();
  const activeBranchObj = branches.find((b) => b.name === activeBranchName) ?? branches[0];
  const effectiveBranch = (activeBranchObj?.name ?? activeBranchName ?? 'Sucursal Centro') as BranchName;
  const activeCashierName = activeUser
    ? `${activeUser.firstName} ${activeUser.lastName}`.trim()
    : 'Daniel Duarte';
  const branchAccessibleRegisters = useMemo(
    () => registers.filter((r) => r.branchName === effectiveBranch && canAccessRegister(r.id)),
    [registers, effectiveBranch, canAccessRegister]
  );
  const activeRegisterName =
    resolvedActiveRegisterName ||
    branchAccessibleRegisters.find((r) => r.isDefault)?.name ||
    branchAccessibleRegisters[0]?.name ||
    'Caja Principal';
  const canAssignSeller = hasPermission('ventas.pos.asignar_vendedores');
  const dynamicSellers = useMemo(() => {
    const branchSellers = allSellers.filter(
      (s) => s.assignedBranches.length === 0 || s.assignedBranches.includes(activeBranchName)
    );
    if (!canAssignSeller) {
      return [activeCashierName];
    }
    return branchSellers.length > 0
      ? branchSellers.map((s) => s.name)
      : contained
        ? posSellers
        : [activeCashierName];
  }, [allSellers, activeBranchName, canAssignSeller, contained, activeCashierName]);
  const activePreset = industryPosCatalog[activeIndustry] ?? industryPosCatalog.abarrotes;
  const products = useMemo<PosProduct[]>(() => {
    return inventoryProducts
      .filter((p) => p.sellInPos)
      .map((p) => ({
        id: p.id,
        sku: p.sku || 'SIN-SKU',
        barcode: p.barcode || p.sku || '',
        name: p.name,
        category: p.category || 'General',
        meta: p.description || p.location,
        unit: p.unit || 'uds',
        image: p.imageUrl,
        price: getProductPublicPrice(p),
        stock: getProductAvailableStock(p, effectiveBranch, inventoryProducts),
        accent: p.accent || 'bg-emerald-600',
      }));
  }, [inventoryProducts, effectiveBranch]);
  const categories = useMemo(
    () => ['Todos', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean)))],
    [products]
  );
  const customers = useMemo<PosCustomer[]>(() => {
    const mapped: PosCustomer[] = businessCustomers.map((c) => {
      const debt = round2(
        businessSales
          .filter((s) => s.customerId === c.id)
          .reduce((acc, s) => acc + Math.max(0, s.total - s.paidAmount), 0)
      );
      return {
        id: c.id,
        name: getCustomerFullName(c),
        phone: c.phone,
        email: c.email,
        address: c.address,
        rfc: c.billing?.rfc,
        creditLimit:
          c.creditLimit ??
          (customerPrefs.creditMode === 'fixed' ? customerPrefs.defaultCreditLimit : 999999),
        balance: debt,
      };
    });
    return mapped.length > 0 ? mapped : contained ? initialPosCustomers : [];
  }, [businessCustomers, businessSales, customerPrefs.creditMode, customerPrefs.defaultCreditLimit, contained]);
  const [returnToCheckout, setReturnToCheckout] = useState(false);

  const [tabs, setTabs] = useState<PosTicketTab[]>(() => {
    const initialMode = !contained && searchParams.get('mode') === 'pedido' ? 'pedido' : 'venta';
    const preCustomerId = !contained ? searchParams.get('customerId') : null;
    const preCustomer = preCustomerId
      ? customers.find((c) => c.id === preCustomerId) ?? null
      : null;
    const base = createEmptyTab(1, dynamicSellers[0]);
    const sampleItems = preloadSampleTicket
      ? products.slice(0, 2).map((p, idx) => ({
          id: `sample-${p.id}`,
          productId: p.id,
          name: p.name,
          sku: p.sku,
          image: p.image,
          unitPrice: p.price,
          quantity: idx === 0 ? 2 : 1,
        }))
      : [];
    return [
      {
        ...base,
        mode: initialMode,
        label: initialMode === 'pedido' ? 'Pedido #1' : 'Venta #1',
        customer: preCustomer,
        items: sampleItems,
      },
    ];
  });
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const draftLoadedRef = useRef(false);

  // Recuperar tickets abiertos del POS desde IndexedDB tras corte de luz o reinicio
  useEffect(() => {
    if (contained || preloadSampleTicket) return;
    // Si el usuario abrió explícitamente /pos?mode=pedido, no sobreescribir el modo pedido con un borrador previo
    if (searchParams.get('mode') === 'pedido') {
      draftLoadedRef.current = true;
      return;
    }
    const draftKey = `pos_tabs_${organizationId || 'demo'}`;
    let alive = true;
    void loadPosDraft<PosTicketTab[]>(draftKey).then((saved) => {
      if (!alive) return;
      draftLoadedRef.current = true;
      if (Array.isArray(saved) && saved.length > 0 && saved.some((t) => t.items && t.items.length > 0)) {
        setTabs(saved);
        setActiveTabId(saved[0].id);
        const totalRecoveredItems = saved.reduce((sum, t) => sum + (t.items?.length ?? 0), 0);
        setRecoveryNotice(`Ticket recuperado automáticamente (${totalRecoveredItems} artículos en curso).`);
      }
    });
    return () => {
      alive = false;
    };
  }, [contained, preloadSampleTicket, organizationId, searchParams]);

  useEffect(() => {
    if (contained || preloadSampleTicket || !draftLoadedRef.current) return;
    const draftKey = `pos_tabs_${organizationId || 'demo'}`;
    void savePosDraft(draftKey, tabs);
  }, [tabs, contained, preloadSampleTicket, organizationId]);

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  useEffect(() => {
    setSelectedCategory('Todos');
    setQuery('');
    if (preloadSampleTicket && products.length > 0) {
      const sampleItems = products.slice(0, 2).map((p, idx) => ({
        id: `sample-${p.id}`,
        productId: p.id,
        name: p.name,
        sku: p.sku,
        image: p.image,
        unitPrice: p.price,
        quantity: idx === 0 ? 2 : 1,
      }));
      setTabs((prev) =>
        prev.map((tab, i) => (i === 0 ? { ...tab, items: sampleItems, discountPercent: 0 } : tab))
      );
    }
  }, [activeIndustry, preloadSampleTicket]);
  const [scannerMode, setScannerMode] = useState(false);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [quickModal, setQuickModal] = useState<QuickModalKind>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [openShiftModal, setOpenShiftModal] = useState(false);
  const [shiftOpeningCash, setShiftOpeningCash] = useState('500');
  const [shiftOpeningNotes, setShiftOpeningNotes] = useState('');
  const [openingShiftLoading, setOpeningShiftLoading] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  // Estado de Bloqueo por PIN Inteligente (persistente ante F5 y cortes de luz)
  const pinUserId = activeUser?.id || 'default';
  const [pinLocked, setPinLocked] = useState<boolean>(() => {
    if (contained) return false;
    return loadLocalPinLockState(organizationId, pinUserId).isLocked;
  });
  const [pinLockoutUntil, setPinLockoutUntil] = useState<number | undefined>(() => {
    if (contained) return undefined;
    return loadLocalPinLockState(organizationId, pinUserId).lockoutUntil;
  });
  const [pinRemainingAttempts, setPinRemainingAttempts] = useState<number | undefined>(() => {
    if (contained) return undefined;
    const st = loadLocalPinLockState(organizationId, pinUserId);
    return st.failedAttempts > 0 ? Math.max(0, cashSecurity.pinMaxAttempts - st.failedAttempts) : undefined;
  });

  // Modal de autorización rápida con PIN Master
  const [supervisorReq, setSupervisorReq] = useState<{
    title: string;
    description?: string;
    requireReason?: boolean;
    reasonPlaceholder?: string;
    actionKey: string;
    severity?: 'info' | 'warning' | 'critical';
    details?: Record<string, unknown>;
    onApprove: (info: { authorizedByName: string; reason?: string }) => void;
  } | null>(null);

  const activeShift = getActiveShift(effectiveBranch, activeRegisterName);
  const userOtherOpenShift = useMemo(() => {
    const mine = getUserOpenShift(activeCashierName);
    if (!mine) return null;
    if (mine.branch === effectiveBranch && mine.registerName === activeRegisterName) return null;
    return mine;
  }, [getUserOpenShift, activeCashierName, effectiveBranch, activeRegisterName]);

  // Efectivo actual en cajón para alerta de sangría / efectivo máximo
  const currentDrawerCash = useMemo(() => {
    return round2(
      moneyMovements
        .filter(
          (m) =>
            !m.cutId &&
            m.branch === effectiveBranch &&
            m.register === activeRegisterName &&
            m.method === 'Efectivo'
        )
        .reduce((acc, m) => acc + m.amount, 0)
    );
  }, [moneyMovements, effectiveBranch, activeRegisterName]);

  const overMaxCashAlert =
    !contained &&
    cashSecurity.maxCashInDrawerAlert > 0 &&
    currentDrawerCash >= cashSecurity.maxCashInDrawerAlert;

  // Heartbeat cada 2 min para detectar terminales activas tras cortes de luz
  useEffect(() => {
    if (contained || !activeShift?.id) return;
    heartbeatShift(activeShift.id);
    const id = setInterval(() => heartbeatShift(activeShift.id), 120_000);
    return () => clearInterval(id);
  }, [contained, activeShift?.id, heartbeatShift]);

  const lockRegisterWithPin = () => {
    if (contained) return;
    const prev = loadLocalPinLockState(organizationId, pinUserId);
    saveLocalPinLockState(organizationId, pinUserId, {
      ...prev,
      isLocked: true,
      lockedAt: Date.now(),
    });
    setPinLocked(true);
    logSecurityEvent({
      branchName: effectiveBranch,
      registerName: activeRegisterName,
      shiftId: activeShift?.id,
      action: 'pin_lock',
      severity: 'info',
      actorName: activeCashierName,
    });
  };

  // Bloqueo automático por inactividad
  useEffect(() => {
    if (contained || !cashSecurity.pinLockEnabled || cashSecurity.autoLockMinutes <= 0 || pinLocked) return;
    if (!hasActiveUserPinConfigured && !hasAnyMasterPinConfigured) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const ms = cashSecurity.autoLockMinutes * 60_000;
    const reset = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        lockRegisterWithPin();
      }, ms);
    };
    reset();
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'mousemove'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [
    contained,
    cashSecurity.pinLockEnabled,
    cashSecurity.autoLockMinutes,
    pinLocked,
    hasActiveUserPinConfigured,
    hasAnyMasterPinConfigured,
  ]);

  const requestMasterAuthorization = (req: NonNullable<typeof supervisorReq>) => {
    setSupervisorReq(req);
  };

  const handleExitPos = () => {
    if (contained) return;
    const canExitDirect = !cashSecurity.kioskLockExitWithoutPermission || hasPermission('cajas.salir_pos');
    if (canExitDirect) {
      navigate('/app');
      return;
    }
    requestMasterAuthorization({
      title: 'Autorización para Salir de Caja',
      description: 'Tu usuario está en Modo Kiosco. Un supervisor debe ingresar su PIN Master para acceder al panel.',
      actionKey: 'exit_pos_kiosk',
      severity: 'warning',
      onApprove: () => {
        sessionStorage.setItem('puntual_kiosk_exit_until', String(Date.now() + 15 * 60_000));
        navigate('/app');
      },
    });
  };

  const executeOpenShift = async (masterOverrideBy?: string, masterReason?: string) => {
    if (openingShiftLoading) return;
    const cashVal = Math.max(0, Number(shiftOpeningCash) || 0);
    setOpeningShiftLoading(true);
    const res = await openCashShift({
      branch: effectiveBranch,
      registerName: activeRegisterName,
      openingCash: cashVal,
      notes: [shiftOpeningNotes.trim(), masterReason ? `Motivo $0: ${masterReason}` : '']
        .filter(Boolean)
        .join(' · '),
      userName: activeCashierName,
      requireOnline: cashSecurity.requireOnlineToOpenShift,
      oneShiftPerUser: cashSecurity.oneOpenShiftPerUser,
      masterOverrideBy,
    });
    setOpeningShiftLoading(false);
    if (!res.ok) {
      setToast(res.error || 'No se pudo abrir el turno.');
      return;
    }
    setOpenShiftModal(false);
    setShiftOpeningNotes('');
    setToast(`Turno abierto en ${activeRegisterName} con fondo inicial de $${cashVal.toFixed(2)} MXN.`);
  };

  const handleOpenShiftSubmit = async () => {
    const cashVal = Math.max(0, Number(shiftOpeningCash) || 0);
    if (!hasPermission('cajas.abrir_turno')) {
      requestMasterAuthorization({
        title: 'Autorizar Apertura de Turno',
        description: 'Tu perfil no tiene permiso para aperturar caja. Solicita PIN Master.',
        actionKey: 'open_shift_override',
        severity: 'warning',
        details: { openingCash: cashVal },
        onApprove: ({ authorizedByName, reason }) => void executeOpenShift(authorizedByName, reason),
      });
      return;
    }
    if (!cashSecurity.allowZeroOpeningCash && cashVal <= 0) {
      requestMasterAuthorization({
        title: 'Apertura sin Fondo Inicial ($0.00)',
        description: 'Tu negocio exige fondo inicial mayor a $0.00. Un supervisor debe autorizar con PIN Master.',
        requireReason: true,
        reasonPlaceholder: 'Ej. Caja solo para cobros con tarjeta / fondo pendiente',
        actionKey: 'open_shift_zero_cash',
        severity: 'warning',
        details: { openingCash: 0 },
        onApprove: ({ authorizedByName, reason }) => void executeOpenShift(authorizedByName, reason),
      });
      return;
    }
    await executeOpenShift();
  };

  const [variantPickerProduct, setVariantPickerProduct] = useState<PosProduct | null>(null);
  const [variantSelections, setVariantSelections] = useState<Record<string, string>>({});
  const [prescriptionModalOpen, setPrescriptionModalOpen] = useState(false);
  const [prescriptionData, setPrescriptionData] = useState<{
    doctorName: string;
    licenseNumber: string;
    folio: string;
  } | null>(null);
  const [rxDoctor, setRxDoctor] = useState('');
  const [rxLicense, setRxLicense] = useState('');
  const [rxFolio, setRxFolio] = useState('');

  // Escuchar alertas de sobreventa offline al reconectar el Outbox
  useEffect(() => {
    const onStockWarning = (e: Event) => {
      const detail = (e as CustomEvent<{ warnings?: { product: string; available: number; requested: number }[] }>).detail;
      const list = detail?.warnings ?? [];
      if (list.length > 0) {
        const msg = list.map((w) => `${w.product} (disp: ${w.available}, vendido: ${w.requested})`).join(', ');
        setToast(`⚠️ Sobreventa detectada al sincronizar: ${msg}`);
      }
    };
    window.addEventListener('puntualpos:stock-warning', onStockWarning);
    return () => window.removeEventListener('puntualpos:stock-warning', onStockWarning);
  }, []);

  const openCheckoutSafely = () => {
    if (activeTab.items.length === 0) return;
    if (!contained && cashSecurity.requireOpenShiftToSell && !activeShift) {
      setToast(`Debes aperturar el turno de ${activeRegisterName} antes de cobrar.`);
      setOpenShiftModal(true);
      return;
    }
    // Revalidar stock del carrito contra la sucursal activa (protege tras cambio de sucursal)
    const canSellWithoutStock = salesConfig.allowOutOfStockSales || productPrefs.allowNegativeStock;
    if (!canSellWithoutStock) {
      const qtyByProduct = new Map<string, number>();
      for (const it of activeTab.items) {
        if (!it.productId) continue;
        qtyByProduct.set(it.productId, (qtyByProduct.get(it.productId) ?? 0) + it.quantity);
      }
      for (const [pid, reqQty] of qtyByProduct.entries()) {
        const prod = products.find((p) => p.id === pid);
        if (prod && prod.stock < reqQty) {
          setToast(`Stock insuficiente en ${effectiveBranch} para "${prod.name}" (disponible: ${prod.stock}, en ticket: ${reqQty}).`);
          return;
        }
      }
    }
    // Validar Receta Médica obligatoria si algún producto del carrito la requiere
    const needsRx = activeTab.items.some((it) => {
      if (!it.productId) return false;
      return inventoryProducts.find((p) => p.id === it.productId)?.requiresPrescription === true;
    });
    if (needsRx && !prescriptionData) {
      setPrescriptionModalOpen(true);
      return;
    }
    setToast(null);
    setCheckoutOpen(true);
  };

  const searchRef = useRef<HTMLInputElement>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const updateActiveTab = (updater: (tab: PosTicketTab) => PosTicketTab) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? updater(t) : t)));
  };

  const subtotal = activeTab.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  // Evaluar promociones automáticas activas de businessStore (incluye fechas, días, listas, 2x1/3x2 y avanzadas)
  const { autoPromoDiscount, appliedPromoTitles } = useMemo(() => {
    if (!hasPermission('ventas.pos.promociones')) {
      return { autoPromoDiscount: 0, appliedPromoTitles: [] as string[] };
    }
    let promoDisc = 0;
    const titles: string[] = [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const weekdayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const todayWeekday = weekdayNames[new Date().getDay()];
    const activeCust = activeTab.customer
      ? businessCustomers.find((c) => c.id === activeTab.customer!.id)
      : undefined;
    const activePriceList = activeCust?.priceList || activeBranchObj?.defaultPriceList || 'Público';

    const activeAutoPromos = promotions.filter((pr) => {
      if (pr.status !== 'activa' || pr.applyMode !== 'automatico') return false;
      if (pr.limitDates) {
        if (pr.startDate && todayIso < pr.startDate) return false;
        if (pr.endDate && todayIso > pr.endDate) return false;
      }
      if (pr.limitWeekdays && pr.weekdays?.length && !pr.weekdays.includes(todayWeekday)) return false;
      if (pr.limitPriceLists && pr.priceLists?.length && !pr.priceLists.includes(activePriceList)) return false;
      if (pr.limitBranches && pr.branches?.length && !pr.branches.includes(effectiveBranch)) return false;
      if (pr.limitClients) {
        if (pr.clientScope === 'registered' && !activeTab.customer) return false;
        if (pr.clientScope === 'specific' && (!activeTab.customer || !pr.clientIds?.includes(activeTab.customer.id))) {
          return false;
        }
      }
      return true;
    });

    const matchesTarget = (pr: (typeof activeAutoPromos)[number], it: (typeof activeTab.items)[number]) => {
      const invP = inventoryProducts.find((p) => p.id === it.productId);
      const targets = pr.targetIds ?? [];
      return (
        targets.length === 0 ||
        (pr.appliesTo === 'products' && Boolean(it.productId && targets.includes(it.productId))) ||
        (pr.appliesTo === 'categories' && Boolean(invP && targets.includes(invP.category))) ||
        (pr.appliesTo === 'brands' && Boolean(invP && targets.includes(invP.brand)))
      );
    };

    for (const pr of activeAutoPromos) {
      if (pr.type === 'product_discount' && pr.discountValue) {
        let matched = 0;
        for (const it of activeTab.items) {
          if (matchesTarget(pr, it)) {
            const lineTotal = it.unitPrice * it.quantity;
            matched +=
              pr.discountKind === 'amount'
                ? Math.min(lineTotal, pr.discountValue * it.quantity)
                : lineTotal * (pr.discountValue / 100);
          }
        }
        if (matched > 0) {
          promoDisc += matched;
          titles.push(pr.title);
        }
      } else if (pr.type === 'order_discount' && pr.discountValue) {
        if (!pr.minOrderAmount || subtotal >= pr.minOrderAmount) {
          const d =
            pr.discountKind === 'amount'
              ? Math.min(subtotal, pr.discountValue)
              : subtotal * (pr.discountValue / 100);
          if (d > 0) {
            promoDisc += d;
            titles.push(pr.title);
          }
        }
      } else if (pr.type === 'bxgy_simple') {
        const ruleMap: Record<string, { group: number; free: number }> = {
          '2x1': { group: 2, free: 1 },
          '3x2': { group: 3, free: 1 },
          '4x3': { group: 4, free: 1 },
        };
        const rule = ruleMap[pr.bundleRule || '2x1'] ?? { group: 2, free: 1 };
        let matched = 0;
        for (const it of activeTab.items) {
          if (matchesTarget(pr, it) && it.quantity >= rule.group) {
            const freeUnits = Math.floor(it.quantity / rule.group) * rule.free;
            matched += freeUnits * it.unitPrice;
          }
        }
        if (matched > 0) {
          promoDisc += matched;
          titles.push(pr.title);
        }
      } else if (pr.type === 'advanced' && pr.buyQty && pr.getQty) {
        const totalMatchingQty = activeTab.items
          .filter((it) => matchesTarget(pr, it))
          .reduce((s, it) => s + it.quantity, 0);
        const triggers = Math.floor(totalMatchingQty / Math.max(1, pr.buyQty));
        if (triggers > 0) {
          const eligibleUnits = triggers * pr.getQty;
          const matchingItems = activeTab.items
            .filter((it) => matchesTarget(pr, it))
            .sort((a, b) => a.unitPrice - b.unitPrice);
          let rem = eligibleUnits;
          let matched = 0;
          for (const it of matchingItems) {
            if (rem <= 0) break;
            const take = Math.min(rem, it.quantity);
            const pct = pr.discountValue ? pr.discountValue : 100;
            matched +=
              pr.discountKind === 'amount'
                ? Math.min(take * it.unitPrice, take * pct)
                : take * it.unitPrice * (pct / 100);
            rem -= take;
          }
          if (matched > 0) {
            promoDisc += matched;
            titles.push(pr.title);
          }
        }
      }
    }
    return { autoPromoDiscount: round2(Math.min(subtotal, promoDisc)), appliedPromoTitles: titles };
  }, [promotions, activeTab.items, activeTab.customer, effectiveBranch, inventoryProducts, subtotal, businessCustomers, activeBranchObj, hasPermission]);

  const manualDiscountAmount = subtotal * (activeTab.discountPercent / 100);
  const discountAmount = round2(Math.min(subtotal, manualDiscountAmount + autoPromoDiscount));
  const total = Math.max(0, round2(subtotal - discountAmount));
  const totalQty = activeTab.items.reduce((sum, item) => sum + item.quantity, 0);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch = selectedCategory === 'Todos' || p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.includes(q)
      );
    });
  }, [products, query, selectedCategory]);

  const resolveUnitPrice = (prod: PosProduct, qty: number, customerOverride?: PosCustomer | null): number => {
    const targetCust = customerOverride !== undefined ? customerOverride : activeTab.customer;
    const cust = targetCust
      ? businessCustomers.find((c) => c.id === targetCust.id)
      : undefined;
    const listName = cust?.priceList || activeBranchObj?.defaultPriceList || 'Público';
    const invProd = inventoryProducts.find((p) => p.id === prod.id || p.sku === prod.sku);
    const listDef = priceListsPrefs.lists.find((l) => l.name === listName);
    if (invProd && listDef) {
      const tiers = listDef.quantityTiers[invProd.id];
      if (tiers && tiers.length > 0) {
        const matchedTier = [...tiers]
          .filter((t) => qty >= t.minQty && t.unitPrice > 0)
          .sort((a, b) => b.minQty - a.minQty)[0];
        if (matchedTier) return matchedTier.unitPrice;
      }
      const plEntry = invProd.priceLists.find((pl) => pl.name === listName);
      if (plEntry && plEntry.price > 0) return plEntry.price;
    }
    return prod.price;
  };

  const commitAddProductToCart = (prod: PosProduct, variantLabel?: string) => {
    const itemDisplayName = variantLabel ? `${prod.name} (${variantLabel})` : prod.name;
    const totalProductQty = activeTab.items
      .filter((i) => i.productId === prod.id)
      .reduce((acc, i) => acc + i.quantity, 0);
    const canSellWithoutStock = salesConfig.allowOutOfStockSales || productPrefs.allowNegativeStock;
    if (!canSellWithoutStock && prod.stock <= totalProductQty) {
      setToast(`Sin stock suficiente de "${prod.name}". Activa "Ventas sin Stock" o "Stock Negativo" en Preferencias si deseas permitirlo.`);
      return;
    }
    const existingLine = activeTab.items.find((i) => i.productId === prod.id && i.name === itemDisplayName);
    const nextLineQty = (existingLine?.quantity ?? 0) + 1;
    if (productPrefs.alertNegativeStock && prod.stock - (totalProductQty + 1) < 0) {
      setToast(`Aviso: "${prod.name}" quedará con stock negativo (${prod.stock - (totalProductQty + 1)}).`);
    }
    const resolvedPrice = resolveUnitPrice(prod, nextLineQty);
    updateActiveTab((tab) => {
      const existing = tab.items.find((i) => i.productId === prod.id && i.name === itemDisplayName);
      if (existing) {
        return {
          ...tab,
          items: tab.items.map((i) =>
            i.id === existing.id ? { ...i, quantity: nextLineQty, unitPrice: resolvedPrice } : i
          ),
        };
      }
      return {
        ...tab,
        items: [
          ...tab.items,
          {
            id: `item-${Date.now()}-${Math.random()}`,
            productId: prod.id,
            name: itemDisplayName,
            sku: prod.sku,
            image: prod.image,
            unitPrice: resolvedPrice,
            quantity: 1,
          },
        ],
      };
    });
  };

  const addProductToCart = (prod: PosProduct) => {
    const invProd = inventoryProducts.find((p) => p.id === prod.id);
    if (invProd?.variants && invProd.variants.length > 0 && invProd.variants.some((v) => v.values.length > 0)) {
      const defaults: Record<string, string> = {};
      invProd.variants.forEach((v) => {
        if (v.values[0]) defaults[v.attribute] = v.values[0];
      });
      setVariantSelections(defaults);
      setVariantPickerProduct(prod);
      return;
    }
    commitAddProductToCart(prod);
  };

  const updateItemQty = (itemId: string, delta: number) => {
    const targetItem = activeTab.items.find((i) => i.id === itemId);
    if (!targetItem) return;
    const nextQty = targetItem.quantity + delta;
    if (delta > 0 && targetItem.productId) {
      const prod = products.find((p) => p.id === targetItem.productId);
      const canSellWithoutStock = salesConfig.allowOutOfStockSales || productPrefs.allowNegativeStock;
      if (prod && !canSellWithoutStock && prod.stock < nextQty) {
        setToast(`Sin stock suficiente de "${prod.name}" (disponible: ${prod.stock}).`);
        return;
      }
      if (prod && productPrefs.alertNegativeStock && prod.stock - nextQty < 0) {
        setToast(`Aviso: "${prod.name}" quedará con stock negativo (${prod.stock - nextQty}).`);
      }
    }
    updateActiveTab((tab) => ({
      ...tab,
      items: tab.items
        .map((i) => {
          if (i.id !== itemId) return i;
          const q = i.quantity + delta;
          if (q <= 0) return { ...i, quantity: 0 };
          const prod = i.productId ? products.find((p) => p.id === i.productId) : undefined;
          const unitPrice = prod ? resolveUnitPrice(prod, q) : i.unitPrice;
          return { ...i, quantity: q, unitPrice };
        })
        .filter((i) => i.quantity > 0),
    }));
  };

  const removeItem = (itemId: string) => {
    const target = activeTab.items.find((i) => i.id === itemId);
    if (!target) return;
    const executeRemove = (authorizedByName?: string) => {
      updateActiveTab((tab) => ({
        ...tab,
        items: tab.items.filter((i) => i.id !== itemId),
      }));
      if (!contained && cashSecurity.logCartClearsAndVoids) {
        logSecurityEvent({
          branchName: effectiveBranch,
          registerName: activeRegisterName,
          shiftId: activeShift?.id,
          action: 'void_cart_item',
          severity: 'warning',
          actorName: activeCashierName,
          authorizedByName,
          details: { productName: target.name, qty: target.quantity, amount: round2(target.unitPrice * target.quantity) },
        });
      }
    };

    const needsMaster =
      !contained &&
      activeUser?.role === 'limitado' &&
      (cashSecurity.requireMasterPinForVoidItem || !hasPermission('ventas.pos.quitar_items'));

    if (needsMaster) {
      requestMasterAuthorization({
        title: 'Autorizar Eliminar Producto del Ticket',
        description: `Quitar "${target.name}" ($${(target.unitPrice * target.quantity).toFixed(2)}) requiere PIN Master.`,
        actionKey: 'void_cart_item',
        severity: 'warning',
        details: { productName: target.name, amount: round2(target.unitPrice * target.quantity) },
        onApprove: ({ authorizedByName }) => executeRemove(authorizedByName),
      });
      return;
    }
    executeRemove();
  };

  const clearCartSafely = () => {
    const hasAnything =
      activeTab.items.length > 0 ||
      Boolean(activeTab.customer) ||
      activeTab.discountPercent > 0 ||
      Boolean(activeTab.note);
    if (!hasAnything) return;
    const cartSummary = {
      itemCount: activeTab.items.length,
      total: round2(total),
      customer: activeTab.customer?.name ?? null,
    };
    const executeClear = (authorizedByName?: string, reason?: string) => {
      updateActiveTab((t) => ({
        ...t,
        items: [],
        customer: null,
        discountPercent: 0,
        note: '',
      }));
      setPrescriptionData(null);
      setRxDoctor('');
      setRxLicense('');
      setRxFolio('');
      if (!contained && cashSecurity.logCartClearsAndVoids && activeTab.items.length > 0) {
        logSecurityEvent({
          branchName: effectiveBranch,
          registerName: activeRegisterName,
          shiftId: activeShift?.id,
          action: 'clear_cart',
          severity: 'warning',
          actorName: activeCashierName,
          authorizedByName,
          reason,
          details: cartSummary,
        });
      }
    };

    const needsMaster =
      !contained &&
      activeUser?.role === 'limitado' &&
      (cashSecurity.requireMasterPinForClearCart || !hasPermission('ventas.pos.quitar_items'));

    if (needsMaster) {
      requestMasterAuthorization({
        title: 'Autorizar Vaciar Carrito',
        description: `Se borrarán ${cartSummary.itemCount} artículos ($${cartSummary.total.toFixed(2)} MXN).`,
        requireReason: true,
        reasonPlaceholder: 'Ej. Cliente desistió de la compra',
        actionKey: 'clear_cart',
        severity: 'warning',
        details: cartSummary,
        onApprove: ({ authorizedByName, reason }) => executeClear(authorizedByName, reason),
      });
      return;
    }
    executeClear();
  };

  const openQuickToolSafely = (kind: QuickModalKind) => {
    if (!kind) return;
    if (kind === 'manual' && !priceListsPrefs.allowCustomPrices) {
      setToast('Precios personalizados desactivados en Preferencias → Listas de Precios.');
      return;
    }
    if (!contained && activeUser?.role === 'limitado') {
      if (kind === 'manual' && (cashSecurity.requireMasterPinForManualPrice || !hasPermission('ventas.pos.entrada_manual'))) {
        requestMasterAuthorization({
          title: 'Autorizar Importe Manual',
          description: 'Agregar artículos manuales sin catálogo requiere PIN Master.',
          actionKey: 'manual_price_entry',
          severity: 'warning',
          onApprove: () => setQuickModal('manual'),
        });
        return;
      }
      if (kind === 'product' && (cashSecurity.requireMasterPinForQuickCreateProduct || !hasPermission('productos.crear'))) {
        requestMasterAuthorization({
          title: 'Autorizar Crear Producto en Caja',
          description: 'Tu usuario no tiene permiso para dar de alta productos nuevos.',
          actionKey: 'quick_create_product',
          severity: 'info',
          onApprove: () => setQuickModal('product'),
        });
        return;
      }
    }
    setQuickModal(kind);
  };

  const applyDiscountSafely = (pct: number) => {
    const cleanPct = Math.max(0, Math.min(100, pct));
    const userLimit =
      activeUser?.maxDiscountPercent != null
        ? activeUser.maxDiscountPercent
        : cashSecurity.maxCashierDiscountPercent;

    // Verificar margen mínimo si está habilitado en Preferencias -> Ventas (incluyendo autoPromoDiscount acumulado)
    const promoPctEquiv = subtotal > 0 ? (autoPromoDiscount / subtotal) * 100 : 0;
    const effectiveDiscountPct = Math.min(100, cleanPct + promoPctEquiv);
    const violatesMargin =
      !contained &&
      salesConfig.enforceMinMargin &&
      effectiveDiscountPct > 0 &&
      activeTab.items.some((it) => {
        const inv = it.productId ? inventoryProducts.find((p) => p.id === it.productId) : undefined;
        if (!inv || inv.cost <= 0) return false;
        const discountedPrice = it.unitPrice * (1 - effectiveDiscountPct / 100);
        const minAllowed = inv.cost * (1 + salesConfig.minMarginPercent / 100);
        return discountedPrice < minAllowed;
      });

    const exceedsCashierLimit =
      !contained &&
      activeUser?.role === 'limitado' &&
      cleanPct > 0 &&
      ((cashSecurity.requireMasterPinForDiscountOver && cleanPct > userLimit) ||
        !hasPermission('ventas.pos.descuentos_personalizados'));

    if (violatesMargin || exceedsCashierLimit) {
      requestMasterAuthorization({
        title: violatesMargin ? 'Descuento por Debajo del Margen Mínimo' : `Autorizar Descuento del ${cleanPct}%`,
        description: violatesMargin
          ? `Este descuento (${cleanPct}%) reduce el margen por debajo del mínimo configurado (${salesConfig.minMarginPercent}%).`
          : `Tu tope sin autorización es ${userLimit}%. Ingresa PIN Master para aplicar ${cleanPct}%.`,
        actionKey: 'discount_override',
        severity: 'warning',
        details: { discountPercent: cleanPct, subtotal: round2(subtotal) },
        onApprove: () => {
          updateActiveTab((t) => ({ ...t, discountPercent: cleanPct }));
          setToast(`Descuento del ${cleanPct}% autorizado por supervisor.`);
        },
      });
      return;
    }

    updateActiveTab((t) => ({ ...t, discountPercent: cleanPct }));
  };

  const addNewTab = () => {
    const next = createEmptyTab(tabs.length + 1, dynamicSellers[0]);
    setTabs((prev) => [...prev, next]);
    setActiveTabId(next.id);
  };

  const closeTab = (id: string) => {
    if (tabs.length === 1) {
      updateActiveTab((t) => ({ ...t, items: [], discountPercent: 0, note: '', customer: null }));
      return;
    }
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[0].id);
    }
  };

  // Real keyboard shortcuts: Ctrl+K (search), Ctrl+Enter (checkout), Ctrl+L (PIN lock), F2 (new tab), Esc (close modals)
  useEffect(() => {
    if (contained || pinLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        if (cashSecurity.pinLockEnabled) {
          e.preventDefault();
          lockRegisterWithPin();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (activeTab.items.length > 0 && !checkoutOpen) {
          e.preventDefault();
          openCheckoutSafely();
        }
      } else if (e.key === 'F2') {
        e.preventDefault();
        addNewTab();
      } else if (e.key === 'Escape') {
        setCheckoutOpen(false);
        setQuickModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleCompleteSale = (summary: PosCompletedSaleSummary) => {
    const nowIso = new Date().toISOString();
    const saleItems = activeTab.items.map((it) => {
      const invProd = it.productId ? inventoryProducts.find((p) => p.id === it.productId) : undefined;
      const lineTotal = round2(it.unitPrice * it.quantity);
      const taxInfo =
        invProd && invProd.chargeTaxes
          ? computeTaxBreakdown(lineTotal, true, invProd.iva, invProd.ieps)
          : null;
      const variantMatch = it.name.match(/\(([^)]+)\)$/);
      return {
        productId: it.productId || it.id,
        productName: it.name,
        variantLabel: variantMatch ? variantMatch[1] : undefined,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        unitCost: invProd ? invProd.cost : round2(it.unitPrice * 0.58),
        taxAmount: taxInfo ? round2(taxInfo.ivaAmount + taxInfo.iepsAmount) : 0,
        ivaRate: invProd && invProd.chargeTaxes ? getIvaRate(invProd.iva) : 0,
        iepsRate: invProd && invProd.chargeTaxes ? getIepsRate(invProd.ieps) : 0,
        satKey: invProd?.satKey,
      };
    });

    const paidAmount = summary.paymentStatus === 'pagada' ? round2(total) : 0;
    const salePayments =
      paidAmount > 0
        ? summary.splitPayments && summary.splitPayments.length > 0
          ? summary.splitPayments.map((sp, idx) => ({
              id: `pay-${Date.now()}-${idx}`,
              date: nowIso,
              amount: round2(sp.amount),
              method: sp.method,
              register: activeRegisterName,
            }))
          : [
              {
                id: `pay-${Date.now()}`,
                date: nowIso,
                amount: paidAmount,
                method: summary.methodLabel,
                register: activeRegisterName,
              },
            ]
        : [];
    let saleNumber: number | undefined;
    let saleId: string | undefined;

    if (!contained) {
      const created = completePosSaleAtomic(
        {
          folio: summary.folio,
          branch: effectiveBranch,
          date: nowIso,
          dueDate: summary.dueDate,
          customerId: activeTab.customer?.id,
          customerName: activeTab.customer?.name || 'Público en General',
          paymentStatus: summary.paymentStatus,
          deliveryStatus: summary.deliveryStatus,
          deliveryMethod: summary.deliveryMethod ?? 'retiro',
          deliveryAddress: summary.deliveryAddress,
          channel: 'Punto de Venta',
          cashier: activeCashierName,
          seller: activeTab.seller,
          paymentMethod: summary.methodLabel,
          items: saleItems,
          subtotal: round2(subtotal),
          discount: round2(discountAmount),
          total: round2(total),
          paidAmount,
          payments: salePayments,
          prescriptionData: prescriptionData ?? undefined,
          notes: [
            activeTab.note,
            prescriptionData
              ? `Receta: Dr. ${prescriptionData.doctorName} · Céd. ${prescriptionData.licenseNumber} · Folio ${prescriptionData.folio}`
              : '',
            appliedPromoTitles.length > 0 ? `Promos: ${appliedPromoTitles.join(', ')}` : '',
            summary.isOrder
              ? `Pedido (${summary.deliveryMethod === 'retiro' ? 'Retiro en Tienda' : 'Envío a Domicilio'}${
                  summary.deliveryAddress ? `: ${summary.deliveryAddress}` : ''
                })`
              : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        },
        { wantsInvoice: summary.wantsInvoice, registerName: activeRegisterName }
      );
      saleNumber = created.number;
      saleId = created.id;
      setLastCompletedSaleId(created.id);
      setPrescriptionData(null);
      setRxDoctor('');
      setRxLicense('');
      setRxFolio('');

      // Actualización optimista local del stock (en nube el RPC atómico ya descuenta con FOR UPDATE y Kits)
      if (summary.deliveryStatus === 'entregada') {
        applySaleStockMovement(
          saleItems.map((si) => ({ productId: si.productId, quantity: si.quantity })),
          effectiveBranch,
          `Entrega de Venta #${created.number}`,
          'deduct',
          activeCashierName,
          Boolean(organizationId),
          productPrefs.allowNegativeStock
        );
      }

      // En modo demo/offline sin Supabase, emitir factura local; en nube el RPC atómico ya la timbra
      if (summary.wantsInvoice && !organizationId) {
        const custObj = activeTab.customer
          ? businessCustomers.find((c) => c.id === activeTab.customer?.id)
          : undefined;
        emitInvoice({
          date: nowIso,
          branch: effectiveBranch,
          customerId: custObj?.id,
          customerName: custObj ? getCustomerFullName(custObj) : 'Público en General',
          customerRfc: custObj?.billing?.rfc || 'XAXX010101000',
          type: 'Individual',
          saleIds: [created.id],
          cfdiUse: custObj ? 'G03 - Gastos en general' : 'S01 - Sin efectos fiscales',
          paymentMethod: summary.methodLabel,
          status: 'Timbrada',
          total: round2(total),
        });
      }
    }

    const labelPrefix = summary.isOrder ? 'Pedido' : 'Venta';
    const refLabel = saleNumber ? `#${saleNumber}` : summary.folio;
    setToast(
      `${labelPrefix} ${refLabel} registrado (${summary.methodLabel}) · Total $${total.toFixed(2)} MXN${
        summary.wantsInvoice ? ' · CFDI 4.0 timbrado' : ''
      }`
    );

    return { saleId, saleNumber };
  };

  const handleCheckoutClose = () => {
    setCheckoutOpen(false);
    if (lastCompletedSaleId) {
      const targetId = lastCompletedSaleId;
      setLastCompletedSaleId(null);
      updateActiveTab((t) => ({
        ...t,
        items: [],
        discountPercent: 0,
        note: '',
        customer: null,
      }));
      if (!contained) {
        // En modo caja segura / stayInPosAfterSale, no expulsar al cajero del POS
        const canLeave = !cashSecurity.stayInPosAfterSale && (!cashSecurity.kioskLockExitWithoutPermission || hasPermission('cajas.salir_pos'));
        if (canLeave) {
          navigate(`/app?section=pedidos&saleId=${targetId}`);
        }
      }
    }
  };

  return (
    <div className={`${contained ? 'h-full' : 'h-screen'} flex flex-col bg-canvas overflow-hidden`}>
      {/* Slim Executive POS Topbar */}
      <header className="relative h-14 carbon-surface text-white px-4 flex items-center justify-between gap-4 shrink-0 border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          {!contained && (
            <button
              type="button"
              onClick={handleExitPos}
              title={
                cashSecurity.kioskLockExitWithoutPermission && !hasPermission('cajas.salir_pos')
                  ? 'Requiere PIN Master para salir de caja'
                  : 'Volver al panel administrativo'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] ring-1 ring-white/10 text-xs font-semibold text-carbon-100 transition-colors cursor-pointer"
            >
              {cashSecurity.kioskLockExitWithoutPermission && !hasPermission('cajas.salir_pos') ? (
                <Lock className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <ArrowLeft className="h-3.5 w-3.5" />
              )}
              Inicio
            </button>
          )}
          <div className="hidden sm:block">
            <BrandLogo variant="light" size="sm" />
          </div>
          <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-carbon-400 border-l border-white/10 pl-3">
            <Store className="h-3.5 w-3.5 text-emerald-400" />
            {general.businessName} · {activeBranchName} ·{' '}
            {branchAccessibleRegisters.length > 1 && !activeShift ? (
              <select
                value={activeRegisterName}
                onChange={(e) => setActiveRegisterName(e.target.value)}
                aria-label="Seleccionar caja"
                className="bg-white/10 text-white font-bold rounded-md px-1.5 py-0.5 text-xs focus:outline-none cursor-pointer"
              >
                {branchAccessibleRegisters.map((r) => (
                  <option key={r.id} value={r.name} className="text-carbon-950">
                    {r.name}
                  </option>
                ))}
              </select>
            ) : (
              <strong className="text-carbon-200">{activeRegisterName}</strong>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {overMaxCashAlert && (
            <button
              type="button"
              onClick={() => navigate('/app?section=cortes')}
              title={`Efectivo en cajón: $${currentDrawerCash.toFixed(2)} MXN (límite $${cashSecurity.maxCashInDrawerAlert.toFixed(2)})`}
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-bold hover:bg-rose-500/30 cursor-pointer"
            >
              <AlertTriangle className="h-3 w-3 text-rose-300" />
              Retirar efectivo (${currentDrawerCash.toFixed(0)})
            </button>
          )}
          {!contained && cashSecurity.pinLockEnabled && (
            <button
              type="button"
              onClick={lockRegisterWithPin}
              title="Pausar y bloquear caja con PIN de 4 dígitos (Ctrl + L)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-carbon-100 text-[11px] font-bold cursor-pointer transition-colors"
            >
              <Lock className="h-3 w-3 text-emerald-400" />
              <span className="hidden sm:inline">Bloquear</span>
            </button>
          )}
          {!contained && (
            activeShift ? (
              <button
                type="button"
                onClick={() => {
                  if (!cashSecurity.kioskLockExitWithoutPermission || hasPermission('cajas.salir_pos') || hasPermission('cajas.cortes')) {
                    navigate('/app?section=cortes');
                  } else {
                    handleExitPos();
                  }
                }}
                title={`Turno abierto por ${activeShift.openedByName} · Fondo inicial $${activeShift.openingCash.toFixed(2)}`}
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 cursor-pointer"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Turno: {activeShift.openedByName.split(' ')[0]}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setOpenShiftModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold hover:bg-amber-500/30 cursor-pointer"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Abrir turno
              </button>
            )
          )}
          {!contained && <SyncStatusBadge variant="dark" />}
          {toast && (
            <div className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
              <span>{toast}</span>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {devices.printerConnected && (
            <span
              title={devices.printerName || 'Impresora térmica conectada'}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-sky-500/15 text-sky-300 text-[11px] font-semibold"
            >
              Impresora OK
            </span>
          )}
          {devices.scaleConnected && (
            <span
              title={devices.scaleModel || 'Báscula conectada'}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-violet-500/15 text-violet-300 text-[11px] font-semibold"
            >
              Báscula OK
            </span>
          )}
          {clip.connected && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full bg-orange-500/20 text-orange-300 text-[11px] font-semibold">
              Clip OK
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold">
            <Wifi className="h-3 w-3" />
            Offline Ready
          </span>
        </div>
      </header>

      {/* Banners de Seguridad: Turno obligatorio / Turno abierto en otra sucursal / Recuperación tras apagón */}
      {!contained && recoveryNotice && (
        <div className="px-4 py-2 bg-sky-50 border-b border-sky-200 text-sky-900 text-xs flex items-center justify-between gap-2 shrink-0">
          <span className="font-semibold">
            {recoveryNotice} {activeShift ? `· Turno activo desde ${new Date(activeShift.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''}
          </span>
          <button type="button" onClick={() => setRecoveryNotice(null)} className="text-sky-600 hover:text-sky-900 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {!contained && !activeShift && cashSecurity.requireOpenShiftToSell && (
        <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              <strong>Turno cerrado en {activeRegisterName}.</strong>{' '}
              {userOtherOpenShift && cashSecurity.oneOpenShiftPerUser
                ? `Ya tienes un turno abierto en ${userOtherOpenShift.registerName} (${userOtherOpenShift.branch}). Ciérralo antes de abrir otra caja.`
                : 'Apertura tu turno con fondo inicial para poder cobrar.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOpenShiftModal(true)}
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
          >
            Abrir turno ahora
          </button>
        </div>
      )}

      {/* Main 2-Column POS Workspace */}
      <div className={`flex-1 grid ${contained ? 'grid-cols-12' : 'grid-cols-1 lg:grid-cols-12'} min-h-0`}>
        {/* LEFT COLUMN: Omnibar + Quick Tools + Live Visual Catalog */}
        <section className={`${contained ? 'col-span-8' : 'lg:col-span-7 xl:col-span-8'} flex flex-col min-h-0 bg-canvas border-r border-carbon-950/[0.06]`}>
          {/* Search Omnibar + Scanner Toggle */}
          <div className="p-4 bg-white/70 backdrop-blur border-b border-carbon-950/[0.06] space-y-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-carbon-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim()) {
                      const qExact = query.trim().toLowerCase();
                      const exactMatch = products.find(
                        (p) =>
                          (p.barcode && p.barcode.trim().toLowerCase() === qExact) ||
                          (p.sku && p.sku.trim().toLowerCase() === qExact)
                      );
                      const chosen = exactMatch ?? filteredProducts[0];
                      if (chosen) {
                        addProductToCart(chosen);
                        setQuery('');
                      }
                    }
                  }}
                  placeholder={
                    scannerMode
                      ? 'Escanea el código de barras y presiona Enter...'
                      : activePreset.searchPlaceholder
                  }
                  className="w-full pl-10 pr-20 py-2.5 rounded-xl bg-carbon-50 border border-carbon-200 text-sm text-carbon-950 placeholder:text-carbon-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                />
                <span className="hidden sm:inline-block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono bg-white border border-carbon-200 px-1.5 py-0.5 rounded text-carbon-400">
                  Ctrl K
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setScannerMode((s) => !s);
                  searchRef.current?.focus();
                }}
                title="Modo lector de código de barras"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  scannerMode
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-500'
                }`}
              >
                <Barcode className="h-4 w-4" />
                <span className="hidden sm:inline">Escáner</span>
              </button>
            </div>

            {/* Category Pills + Quick Tool Triggers */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-carbon-950 text-white'
                        : 'bg-carbon-100 text-carbon-600 hover:bg-carbon-200/80'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {[
                  { kind: 'manual' as const, label: 'Manual', icon: Calculator, title: 'Agregar importe manual' },
                  { kind: 'product' as const, label: 'Nuevo', icon: Plus, title: 'Crear producto rápido' },
                  { kind: 'discount' as const, label: 'Desc.', icon: Percent, title: 'Aplicar descuento' },
                  { kind: 'customer' as const, label: 'Cliente', icon: UserPlus, title: 'Asignar cliente' },
                  { kind: 'note' as const, label: 'Nota', icon: StickyNote, title: 'Nota y vendedor' },
                ].map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.kind}
                      type="button"
                      title={tool.title}
                      onClick={() => openQuickToolSafely(tool.kind)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-carbon-200 bg-white hover:border-emerald-500 hover:text-emerald-700 text-xs font-semibold text-carbon-700 transition-colors cursor-pointer"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="hidden xl:inline">{tool.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Visual Product Grid */}
          <div className="flex-1 overflow-y-auto p-4">
            {filteredProducts.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12">
                <p className="text-sm font-bold text-carbon-800">No se encontraron productos</p>
                <p className="text-xs text-carbon-500 mt-1">
                  Prueba otro término o crea un producto nuevo al instante.
                </p>
                <button
                  type="button"
                  onClick={() => openQuickToolSafely('product')}
                  className="mt-4 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                >
                  + Crear producto
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3 pb-24 lg:pb-3">
                {filteredProducts.map((prod) => {
                  const inCartQty = activeTab.items.find((i) => i.productId === prod.id)?.quantity ?? 0;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductToCart(prod)}
                      className={`group text-left bg-white rounded-2xl border p-2.5 shadow-[0_1px_2px_rgba(11,11,12,0.04)] transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden ${
                        inCartQty > 0
                          ? 'border-emerald-500 ring-1 ring-emerald-500/30 shadow-sm'
                          : 'border-carbon-200/90 hover:border-emerald-400 hover:shadow-md'
                      }`}
                    >
                      <div>
                        {prod.image ? (
                          <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-carbon-100 mb-2.5">
                            <img
                              src={prod.image}
                              alt={prod.name}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            {inCartQty > 0 && (
                              <span className="absolute top-1.5 right-1.5 h-5 min-w-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                                {inCartQty}
                              </span>
                            )}
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-carbon-950/75 text-white text-[9px] font-mono backdrop-blur-xs">
                              {prod.sku}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <span className={`h-2.5 w-8 rounded-full ${prod.accent}`} />
                            {inCartQty > 0 ? (
                              <span className="h-5 min-w-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                                {inCartQty}
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono text-carbon-400">{prod.sku}</span>
                            )}
                          </div>
                        )}

                        <p className="text-xs sm:text-[13px] font-bold text-carbon-950 leading-snug group-hover:text-emerald-700 transition-colors line-clamp-2">
                          {prod.name}
                        </p>
                        {prod.meta && (
                          <p className="text-[10px] text-carbon-400 mt-0.5 truncate">{prod.meta}</p>
                        )}
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-carbon-100 flex items-baseline justify-between">
                        <span className="font-display text-sm sm:text-base font-extrabold text-carbon-950 tabular-nums">
                          ${prod.price.toFixed(2)}
                        </span>
                        <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded tabular-nums">
                          {prod.category === 'Servicios' ? 'Digital' : `${prod.stock} ${prod.unit || 'uds'}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Multi-Tab Ticket & Checkout Trigger */}
        <aside
          className={`${
            contained
              ? 'col-span-4 flex'
              : `${mobileCartOpen ? 'fixed inset-0 z-40 flex' : 'hidden lg:flex'} lg:static lg:z-auto lg:col-span-5 xl:col-span-4`
          } bg-white flex-col min-h-0`}
        >
          {/* Cabecera móvil del carrito deslizable */}
          {!contained && (
            <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-carbon-950 text-white shrink-0">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-emerald-400" />
                <span className="font-display text-sm font-bold">
                  Carrito ({activeTab.items.reduce((s, it) => s + it.quantity, 0)} art.)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 text-xs font-semibold text-white cursor-pointer"
              >
                Seguir vendiendo <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {/* Multi-tab bar */}
          <div className="px-3 pt-2.5 bg-carbon-100 border-b border-carbon-200 flex items-center gap-1 overflow-x-auto overflow-y-hidden shrink-0">
            {tabs.map((t) => {
              const isCurrent = t.id === activeTab.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setActiveTabId(t.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-t-xl text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                    isCurrent
                      ? 'bg-white text-carbon-950 border-t border-x border-carbon-200 -mb-px'
                      : 'text-carbon-500 hover:text-carbon-900'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {t.mode === 'pedido' ? (
                      <Truck className="h-3 w-3 text-sky-600" />
                    ) : (
                      <ShoppingCart className="h-3 w-3 text-emerald-600" />
                    )}
                    {t.label}
                  </span>
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(t.id);
                      }}
                      className="text-carbon-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={addNewTab}
              title="Nueva pestaña de venta (F2)"
              className="p-1.5 mb-1 rounded-lg text-carbon-500 hover:bg-carbon-200 hover:text-carbon-950 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Mode Toggle + Clear */}
          <div className="px-4 py-3 border-b border-carbon-100 flex items-center justify-between shrink-0">
            <div className="inline-flex p-0.5 rounded-lg bg-carbon-100 border border-carbon-200/80 text-xs">
              <button
                type="button"
                onClick={() =>
                  updateActiveTab((t) => ({
                    ...t,
                    mode: 'venta',
                    label: t.label.replace(/^Pedido\b/, 'Venta'),
                  }))
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  activeTab.mode === 'venta' ? 'bg-white text-carbon-950 shadow-2xs' : 'text-carbon-500 hover:text-carbon-800'
                }`}
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Venta
              </button>
              <button
                type="button"
                onClick={() =>
                  updateActiveTab((t) => ({
                    ...t,
                    mode: 'pedido',
                    label: t.label.replace(/^Venta\b/, 'Pedido'),
                  }))
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  activeTab.mode === 'pedido' ? 'bg-sky-600 text-white shadow-2xs' : 'text-carbon-500 hover:text-carbon-800'
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                Pedido
              </button>
            </div>

            {(activeTab.items.length > 0 || activeTab.customer || activeTab.discountPercent > 0 || activeTab.note) && (
              <button
                type="button"
                onClick={clearCartSafely}
                title="Vaciar venta/pedido (productos y cliente)"
                className="p-1.5 rounded-lg text-carbon-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Pedido mode context bar */}
          {activeTab.mode === 'pedido' && (
            <div className="px-4 py-2 bg-sky-50 border-b border-sky-200/80 flex items-center justify-between gap-2 text-[11px] text-sky-900 shrink-0">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Truck className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                Modo Pedido · Reserva inventario para entrega o recolección
              </span>
              {!activeTab.customer && (
                <button
                  type="button"
                  onClick={() => setQuickModal('customer')}
                  className="font-bold text-sky-700 hover:underline shrink-0 cursor-pointer"
                >
                  + Asignar cliente
                </button>
              )}
            </div>
          )}

          {/* Active Chips (Customer / Discount / Note) */}
          {(activeTab.customer || activeTab.discountPercent > 0 || activeTab.note) && (
            <div className="px-4 py-2 bg-carbon-50 border-b border-carbon-100 flex flex-wrap gap-1.5 shrink-0">
              {activeTab.customer && (
                <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setQuickModal('customer')}
                    title="Cambiar o editar cliente"
                    className="hover:underline cursor-pointer"
                  >
                    {activeTab.customer.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickModal('customer')}
                    title="Cambiar cliente"
                    className="px-1 py-0.5 rounded text-[10px] text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                  >
                    Cambiar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveTab((t) => ({
                        ...t,
                        customer: null,
                        items: t.items.map((it) => {
                          if (!it.productId || it.isManual) return it;
                          const prod = products.find((p) => p.id === it.productId);
                          if (!prod) return it;
                          return { ...it, unitPrice: resolveUnitPrice(prod, it.quantity, null) };
                        }),
                      }))
                    }
                    title="Quitar cliente"
                    aria-label="Quitar cliente"
                    className="p-0.5 rounded text-emerald-700 hover:bg-rose-100 hover:text-rose-700 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {activeTab.discountPercent > 0 && (
                <span className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                  -{activeTab.discountPercent}% desc.
                  <button
                    type="button"
                    onClick={() => updateActiveTab((t) => ({ ...t, discountPercent: 0 }))}
                    title="Quitar descuento"
                    className="p-0.5 rounded hover:bg-amber-200/70 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {activeTab.note && (
                <span className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-md bg-carbon-200/70 text-carbon-700 text-[11px] font-medium max-w-[210px]">
                  <span className="truncate">Nota: {activeTab.note}</span>
                  <button
                    type="button"
                    onClick={() => updateActiveTab((t) => ({ ...t, note: '' }))}
                    title="Quitar nota"
                    className="p-0.5 rounded hover:bg-carbon-300/70 cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          )}

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-4">
            {activeTab.items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6">
                <div className="h-12 w-12 rounded-2xl bg-carbon-100 text-carbon-400 flex items-center justify-center mb-3">
                  <ShoppingCart className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-carbon-900">Tu ticket está listo</p>
                <p className="text-xs text-carbon-500 mt-1 leading-relaxed">
                  Haz clic en cualquier producto del catálogo o escanea un código de barras para empezar a cobrar.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeTab.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-carbon-50/80 border border-carbon-200/80 flex items-center justify-between gap-2.5"
                  >
                    {item.image && (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-9 w-9 rounded-lg object-cover ring-1 ring-carbon-950/10 shrink-0 bg-white"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs sm:text-sm font-bold text-carbon-950 truncate">{item.name}</p>
                      <p className="text-[11px] text-carbon-500 tabular-nums">
                        ${item.unitPrice.toFixed(2)} c/u
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateItemQty(item.id, -1)}
                        className="h-7 w-7 rounded-lg bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-100 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-7 text-center text-xs font-bold text-carbon-950 tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateItemQty(item.id, 1)}
                        className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center hover:bg-emerald-100 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="text-right w-20 shrink-0">
                      <p className="text-xs sm:text-sm font-display font-extrabold text-carbon-950 tabular-nums">
                        ${(item.unitPrice * item.quantity).toFixed(2)}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="text-[10px] text-carbon-400 hover:text-rose-600 cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sticky Totals & Massive Cobrar Button */}
          <div className="p-4 carbon-surface border-t border-white/[0.06] space-y-3 shrink-0">
            <div className="space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-carbon-400">
                <span>Subtotal ({totalQty} pzas)</span>
                <span className="font-semibold text-carbon-100">${subtotal.toFixed(2)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-400 font-medium">
                  <span>
                    Descuento
                    {activeTab.discountPercent > 0 ? ` (${activeTab.discountPercent}%)` : ''}
                    {appliedPromoTitles.length > 0 ? ` · ${appliedPromoTitles.join(', ')}` : ''}
                  </span>
                  <span>-${discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-white/[0.08]">
                <span className="text-sm font-bold text-carbon-200">Total</span>
                <span className="font-display text-3xl font-extrabold text-white tabular-nums">
                  ${total.toFixed(2)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={activeTab.items.length === 0}
              onClick={openCheckoutSafely}
              title={activeTab.mode === 'pedido' ? 'Registrar pedido (Ctrl + Enter)' : 'Abrir cobro (Ctrl + Enter)'}
              className={`w-full py-3.5 px-5 rounded-xl disabled:from-white/[0.06] disabled:to-white/[0.06] disabled:text-carbon-500 disabled:shadow-none font-display font-bold text-base shadow-sm transition-colors flex items-center justify-between cursor-pointer ${
                activeTab.mode === 'pedido'
                  ? 'bg-gradient-to-b from-sky-400 to-sky-600 hover:from-sky-300 hover:to-sky-500 text-white shadow-lg shadow-sky-500/20'
                  : 'bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 text-carbon-950 shadow-lg shadow-emerald-500/20'
              }`}
            >
              <span>
                {activeTab.mode === 'pedido'
                  ? `Registrar Pedido $${total.toFixed(2)}`
                  : `Cobrar $${total.toFixed(2)}`}
              </span>
              <span className="text-[11px] font-mono bg-black/15 px-2 py-0.5 rounded-md">
                Ctrl ↵
              </span>
            </button>
          </div>
        </aside>
      </div>

      {/* Barra fija inferior móvil en Caja (Ver carrito + Cobrar al instante) */}
      {!contained && !mobileCartOpen && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-carbon-950/95 backdrop-blur-xl border-t border-white/10 px-4 py-3 safe-bottom flex items-center justify-between gap-3 shadow-[0_-10px_28px_-10px_rgba(0,0,0,0.45)]">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <span className="relative h-10 w-10 rounded-xl bg-white/10 text-emerald-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="h-5 w-5" />
              {activeTab.items.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-emerald-500 text-carbon-950 text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                  {activeTab.items.reduce((s, it) => s + it.quantity, 0)}
                </span>
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] text-carbon-400 font-medium leading-tight">
                {activeTab.items.length === 0 ? 'Carrito vacío' : 'Ver carrito'}
              </p>
              <p className="font-display text-lg font-extrabold text-white tabular-nums leading-tight">
                ${total.toFixed(2)}
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={activeTab.items.length === 0}
            onClick={() => {
              setMobileCartOpen(false);
              openCheckoutSafely();
            }}
            className="px-5 py-3 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 disabled:from-white/10 disabled:to-white/10 disabled:text-carbon-500 text-carbon-950 font-display font-extrabold text-sm shadow-lg shadow-emerald-500/20 cursor-pointer active:scale-95 transition-all shrink-0"
          >
            {activeTab.mode === 'pedido' ? 'Registrar Pedido' : 'Cobrar →'}
          </button>
        </div>
      )}

      {/* Checkout Command Modal */}
      <AnimatePresence>
        {checkoutOpen && (
          <PosCheckoutModal
            tab={activeTab}
            subtotal={subtotal}
            discountAmount={discountAmount}
            total={total}
            onClose={handleCheckoutClose}
            onCompleteSale={handleCompleteSale}
            onOpenSaleDetail={
              !contained
                ? (saleId) => {
                    setCheckoutOpen(false);
                    navigate(saleId ? `/app?section=pedidos&saleId=${saleId}` : '/app?section=pedidos');
                  }
                : undefined
            }
            onRequestSelectCustomer={() => {
              setReturnToCheckout(true);
              setCheckoutOpen(false);
              setQuickModal('customer');
            }}
          />
        )}
      </AnimatePresence>

      {/* Quick Tools Modals */}
      <AnimatePresence>
        {quickModal && quickModal !== 'product' && (
          <PosQuickModals
            kind={quickModal}
            customers={customers}
            selectedCustomer={activeTab.customer}
            currentDiscount={activeTab.discountPercent}
            currentNote={activeTab.note}
            currentSeller={activeTab.seller}
            sellers={dynamicSellers}
            onClose={() => {
              setQuickModal(null);
              if (returnToCheckout) {
                setReturnToCheckout(false);
                setCheckoutOpen(true);
              }
            }}
            onAddManual={(name, price) =>
              updateActiveTab((tab) => ({
                ...tab,
                items: [
                  ...tab.items,
                  {
                    id: `manual-${Date.now()}`,
                    name,
                    unitPrice: price,
                    quantity: 1,
                    isManual: true,
                  },
                ],
              }))
            }
            onSelectCustomer={(customer) =>
              updateActiveTab((t) => ({
                ...t,
                customer,
                items: t.items.map((it) => {
                  if (!it.productId || it.isManual) return it;
                  const prod = products.find((p) => p.id === it.productId);
                  if (!prod) return it;
                  return { ...it, unitPrice: resolveUnitPrice(prod, it.quantity, customer) };
                }),
              }))
            }
            onCreateCustomer={(payload) => {
              const parts = payload.name.trim().split(/\s+/);
              const firstName = parts[0] || payload.name.trim();
              const lastName = parts.slice(1).join(' ');
              const created = addCustomer({
                firstName,
                lastName,
                phone: payload.phone,
                email: payload.email || '',
                address: payload.address,
                creditLimit:
                  customerPrefs.creditMode === 'fixed' ? customerPrefs.defaultCreditLimit : undefined,
              });
              setToast(`Cliente "${getCustomerFullName(created)}" registrado y vinculado.`);
              return {
                id: created.id,
                name: getCustomerFullName(created),
                phone: created.phone,
                email: created.email,
                address: created.address,
                creditLimit: created.creditLimit ?? 5000,
                balance: 0,
              };
            }}
            onApplyDiscount={applyDiscountSafely}
            onSaveNoteAndSeller={(note, seller) => updateActiveTab((t) => ({ ...t, note, seller }))}
          />
        )}
      </AnimatePresence>

      {/* Formulario único y completo de Crear Producto (el mismo de Catálogo) */}
      <QuickCreateProductModal
        open={quickModal === 'product'}
        onClose={() => setQuickModal(null)}
        onCreated={(invProd) => {
          const created: PosProduct = {
            id: invProd.id,
            name: invProd.name,
            sku: invProd.sku || 'SIN-SKU',
            barcode: invProd.barcode || invProd.sku || '',
            category: invProd.category || 'General',
            meta: invProd.description || invProd.location,
            unit: invProd.unit || 'uds',
            image: invProd.imageUrl,
            price: getProductPublicPrice(invProd),
            stock: getProductAvailableStock(invProd, effectiveBranch, inventoryProducts),
            accent: invProd.accent || 'bg-emerald-600',
          };
          addProductToCart(created);
          setToast(`"${created.name}" guardado en catálogo y añadido al ticket.`);
        }}
      />
      {/* Modal de Apertura Formal de Turno */}
      {openShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-carbon-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white border border-carbon-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-extrabold text-carbon-950">Abrir Turno de Caja</h2>
                <p className="text-xs text-carbon-500">
                  {effectiveBranch} · {activeRegisterName} · Cajero: {activeCashierName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenShiftModal(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-carbon-700">Fondo inicial en efectivo (MXN)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={shiftOpeningCash}
                onChange={(e) => setShiftOpeningCash(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-base font-extrabold tabular-nums focus:outline-none focus:border-emerald-500"
                placeholder="0.00"
                autoFocus
              />
              <div className="flex flex-wrap gap-1.5">
                {['0', '200', '500', '1000', '2000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setShiftOpeningCash(amt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                      shiftOpeningCash === amt
                        ? 'bg-carbon-950 text-white border-carbon-950'
                        : 'bg-carbon-50 text-carbon-700 border-carbon-200 hover:bg-carbon-100'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-700 mb-1">Notas de apertura (opcional)</label>
              <input
                type="text"
                value={shiftOpeningNotes}
                onChange={(e) => setShiftOpeningNotes(e.target.value)}
                placeholder="Ej. Turno matutino, cambio en monedas completo"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOpenShiftModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-carbon-200 text-xs font-bold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={openingShiftLoading}
                onClick={() => void handleOpenShiftSubmit()}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {openingShiftLoading ? 'Abriendo turno…' : 'Confirmar Apertura'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Overlay de Bloqueo Rápido por PIN Inteligente (4 dígitos, 10 intentos / 10 min) */}
      {!contained && (
        <PosPinLockOverlay
          open={pinLocked}
          branchName={effectiveBranch}
          registerName={activeRegisterName}
          cashierName={activeCashierName}
          lockoutUntil={pinLockoutUntil}
          remainingAttempts={pinRemainingAttempts}
          onUnlocked={({ authorizedByName, isMasterOverride }) => {
            setPinLocked(false);
            setPinLockoutUntil(undefined);
            setPinRemainingAttempts(undefined);
            if (isMasterOverride) {
              logSecurityEvent({
                branchName: effectiveBranch,
                registerName: activeRegisterName,
                shiftId: activeShift?.id,
                action: 'pin_emergency_unlock',
                severity: 'warning',
                actorName: activeCashierName,
                authorizedByName,
              });
              setToast(`Caja desbloqueada con PIN Master (${authorizedByName || 'Supervisor'}).`);
            }
          }}
          onLockoutUpdated={({ lockoutUntil, remainingAttempts }) => {
            setPinLockoutUntil(lockoutUntil);
            setPinRemainingAttempts(remainingAttempts);
            if (lockoutUntil) {
              logSecurityEvent({
                branchName: effectiveBranch,
                registerName: activeRegisterName,
                shiftId: activeShift?.id,
                action: 'pin_lockout_10_attempts',
                severity: 'critical',
                actorName: activeCashierName,
                reason: `Bloqueo temporal de ${cashSecurity.pinLockoutMinutes} min por exceso de intentos fallidos.`,
              });
            }
          }}
        />
      )}

      {/* Modal de Autorización Rápida con PIN Master */}
      <SupervisorPinModal
        open={Boolean(supervisorReq)}
        title={supervisorReq?.title || 'Autorización de Supervisor'}
        description={supervisorReq?.description}
        requireReason={supervisorReq?.requireReason}
        reasonPlaceholder={supervisorReq?.reasonPlaceholder}
        onCancel={() => setSupervisorReq(null)}
        onAuthorized={(info) => {
          const req = supervisorReq;
          setSupervisorReq(null);
          if (!req) return;
          logSecurityEvent({
            branchName: effectiveBranch,
            registerName: activeRegisterName,
            shiftId: activeShift?.id,
            action: req.actionKey,
            severity: req.severity || 'warning',
            actorName: activeCashierName,
            authorizedByName: info.authorizedByName,
            reason: info.reason,
            details: req.details,
          });
          req.onApprove(info);
        }}
      />

      {/* Modal Selector de Variantes en POS */}
      {variantPickerProduct && (() => {
        const invProd = inventoryProducts.find((p) => p.id === variantPickerProduct.id);
        const prodVariants = (invProd?.variants ?? []).filter((v) => v.values.length > 0);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-carbon-950">Selecciona variante</h3>
                  <p className="text-xs text-carbon-500">{variantPickerProduct.name}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setVariantPickerProduct(null)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-700 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-3">
                {prodVariants.map((v) => (
                  <div key={v.id} className="space-y-1.5">
                    <label className="block text-xs font-semibold text-carbon-700">{v.attribute}</label>
                    <div className="flex flex-wrap gap-2">
                      {v.values.map((val) => {
                        const selected = variantSelections[v.attribute] === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setVariantSelections((prev) => ({ ...prev, [v.attribute]: val }))}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                              selected
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-400'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVariantPickerProduct(null)}
                  className="px-4 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const label = prodVariants
                      .map((v) => variantSelections[v.attribute] || v.values[0])
                      .filter(Boolean)
                      .join(' / ');
                    commitAddProductToCart(variantPickerProduct, label);
                    setVariantPickerProduct(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Agregar al ticket
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Captura Obligatoria de Receta Médica */}
      {prescriptionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-carbon-950">Receta Médica Requerida</h3>
                <p className="text-xs text-carbon-500">
                  Este ticket contiene productos controlados que requieren receta médica.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPrescriptionModalOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Nombre del médico *</label>
                <input
                  type="text"
                  value={rxDoctor}
                  onChange={(e) => setRxDoctor(e.target.value)}
                  placeholder="Ej. Dra. Laura Martínez"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Cédula profesional *</label>
                  <input
                    type="text"
                    value={rxLicense}
                    onChange={(e) => setRxLicense(e.target.value)}
                    placeholder="Ej. 8492014"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Folio de receta *</label>
                  <input
                    type="text"
                    value={rxFolio}
                    onChange={(e) => setRxFolio(e.target.value)}
                    placeholder="Ej. RX-00412"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPrescriptionModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!rxDoctor.trim() || !rxLicense.trim() || !rxFolio.trim()}
                onClick={() => {
                  setPrescriptionData({
                    doctorName: rxDoctor.trim(),
                    licenseNumber: rxLicense.trim(),
                    folio: rxFolio.trim(),
                  });
                  setPrescriptionModalOpen(false);
                  setCheckoutOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                Validar y continuar al cobro
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
