import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { BrandLogo } from '../BrandLogo';
import { SyncStatusBadge } from './SyncStatusBadge';
import { useAuth } from '../../data/authStore';
import { usePreferences } from '../../data/preferencesStore';
import { useBusiness } from '../../data/businessStore';
import { formatMXN, getProductMinStock, getProductTotalStock, round2, useInventory, type BranchName } from '../../data/inventoryStore';
import {
  Activity,
  ArrowRight,
  Banknote,
  Bell,
  Boxes,
  Calculator,
  Check,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  CornerDownLeft,
  CreditCard,
  FileText,
  Globe,
  HelpCircle,
  Home,
  LineChart,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  PiggyBank,
  Plus,
  Radar,
  Receipt,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Truck,
  Users,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/* ------------------------------------------------------------------ */
/* Arquitectura de navegación por FLUJO DE TRABAJO (no por módulo)     */
/* ------------------------------------------------------------------ */

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
  badgeTone?: 'emerald' | 'amber' | 'rose' | 'zinc';
  shortcut?: string;
  children?: string[];
}

interface NavSection {
  id: string;
  label?: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    id: 'top',
    items: [{ id: 'inicio', label: 'Hoy', icon: Activity }],
  },
  {
    id: 'vender',
    label: 'Vender',
    items: [
      { id: 'pos', label: 'Caja', icon: Calculator, shortcut: 'F2' },
      { id: 'pedidos', label: 'Ventas y pedidos', icon: Truck, badge: '2', badgeTone: 'amber' },
      { id: 'cotizaciones', label: 'Cotizaciones', icon: ClipboardList },
      { id: 'promociones', label: 'Promociones', icon: Sparkles },
      { id: 'canales', label: 'Catálogo en línea', icon: Globe },
    ],
  },
  {
    id: 'inventario',
    label: 'Inventario',
    items: [
      { id: 'productos', label: 'Productos', icon: Package, children: ['Catálogo', 'Kits y paquetes', 'Etiquetas', 'Entradas y salidas'] },
      { id: 'existencias', label: 'Existencias', icon: Boxes, badge: '3', badgeTone: 'rose', children: ['Stock por sucursal', 'Traspasos', 'Ajustes y conteos', 'Fabricación'] },
      { id: 'compras', label: 'Compras', icon: Tag, children: ['Compras y gastos', 'Importar factura XML', 'Proveedores'] },
    ],
  },
  {
    id: 'clientes',
    label: 'Clientes',
    items: [
      { id: 'clientes', label: 'Clientes', icon: Users, children: ['Directorio', 'Portal de clientes', 'Monedero y lealtad'] },
      { id: 'cobranza', label: 'Cobranza', icon: Wallet, badge: '1', badgeTone: 'rose' },
    ],
  },
  {
    id: 'dinero',
    label: 'Dinero',
    items: [
      { id: 'cortes', label: 'Caja y cortes', icon: Banknote, children: ['Caja actual', 'Cortes históricos', 'Movimientos de dinero'] },
      { id: 'terminal', label: 'Bancos y métodos', icon: CreditCard, badge: 'Nuevo', badgeTone: 'emerald', children: ['Conciliación bancaria', 'Métodos de pago'] },
      { id: 'gastos', label: 'Gastos', icon: PiggyBank },
      { id: 'finanzas', label: 'Finanzas y reportes', icon: LineChart },
    ],
  },
  {
    id: 'fiscal',
    label: 'Fiscal',
    items: [
      { id: 'facturas', label: 'Facturación CFDI', icon: FileText, children: ['Facturas emitidas', 'Factura global', 'Sellos CSD'] },
    ],
  },
];

const badgeToneClass: Record<NonNullable<NavItem['badgeTone']>, string> = {
  emerald: 'bg-emerald-400 text-carbon-950',
  amber: 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/25',
  rose: 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25',
  zinc: 'bg-white/10 text-carbon-200',
};

/* ------------------------------------------------------------------ */
/* Paleta de comandos: todo el sistema a un Ctrl+K de distancia        */
/* ------------------------------------------------------------------ */

interface Command {
  id: string;
  label: string;
  hint: string;
  group: 'Acciones' | 'Ir a' | 'Preguntar';
  icon: LucideIcon;
  shortcut?: string;
}

const commands: Command[] = [
  { id: 'action:venta', label: 'Nueva venta', hint: 'Abrir la caja', group: 'Acciones', icon: Calculator, shortcut: 'F2' },
  { id: 'action:producto', label: 'Crear producto', hint: 'Agregar al catálogo', group: 'Acciones', icon: Package },
  { id: 'action:compra', label: 'Registrar compra', hint: 'Entrada de mercancía', group: 'Acciones', icon: Tag },
  { id: 'action:factura', label: 'Timbrar factura CFDI 4.0', hint: 'Desde una venta o manual', group: 'Acciones', icon: FileText },
  { id: 'action:corte', label: 'Hacer corte de caja', hint: 'Cuadre del turno actual', group: 'Acciones', icon: Banknote },
  { id: 'action:cliente', label: 'Agregar cliente', hint: 'Con crédito o monedero', group: 'Acciones', icon: Users },
  { id: 'nav:pedidos', label: 'Pedidos y apartados', hint: '2 por entregar', group: 'Ir a', icon: Truck },
  { id: 'nav:existencias', label: 'Existencias', hint: '3 productos por agotarse', group: 'Ir a', icon: Boxes },
  { id: 'nav:cobranza', label: 'Cobranza', hint: '$124.90 vencidos', group: 'Ir a', icon: Wallet },
  { id: 'nav:finanzas', label: 'Finanzas y reportes', hint: 'Ganancia, márgenes y flujo', group: 'Ir a', icon: LineChart },
  { id: 'nav:preferencias', label: 'Preferencias', hint: 'Mi tienda, usuarios, sucursales, tickets y pagos', group: 'Ir a', icon: Settings },
  { id: 'ask:ganancia', label: '¿Cuánto gané hoy?', hint: 'Respuesta inmediata', group: 'Preguntar', icon: Sparkles },
  { id: 'ask:agotar', label: '¿Qué se me va a acabar esta semana?', hint: 'Predicción de inventario', group: 'Preguntar', icon: Sparkles },
];

/* ------------------------------------------------------------------ */

interface AppShellProps {
  activeSection: string;
  onSelectSection: (section: string) => void;
  pendingTasksCount: number;
  onOpenNewSale: () => void;
  contained?: boolean;
  children: ReactNode;
}

export function AppShell({
  activeSection,
  onSelectSection,
  pendingTasksCount,
  onOpenNewSale,
  contained = false,
  children,
}: AppShellProps) {
  const navigate = useNavigate();
  const { isAuthenticated, isSuperAdmin, superAdminChecked, profile, organization, subscription, syncStatus, signOut } = useAuth();
  const showSystemAdminButton = isAuthenticated && superAdminChecked && isSuperAdmin;
  const {
    general,
    users,
    activeUser,
    setActiveUserId,
    hasPermission,
    canAccessBranch,
    branches,
    activeBranchName,
    setActiveBranchName,
    resolvedActiveRegisterName,
    cashSecurity,
    registers,
    productPrefs,
    bankingPrefs,
  } = usePreferences();
  const { sales, customers, invoices, moneyMovements, getUserOpenShift, getActiveShift } = useBusiness();
  const { products } = useInventory();
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);
  const branch = activeBranchName || branches[0]?.name || 'Sucursal Centro';
  const activeRegister =
    resolvedActiveRegisterName ||
    registers.find((r) => r.branchName === branch && r.isDefault)?.name ||
    registers.find((r) => r.branchName === branch)?.name ||
    'Caja Principal';
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInput, setAssistantInput] = useState('');
  const [messages, setMessages] = useState<{ from: 'bot' | 'user'; text: string }[]>([
    {
      from: 'bot',
      text: `Hola${profile?.first_name ? ` ${profile.first_name}` : ''}. Pregúntame lo que quieras de tu negocio: ganancia, inventario, clientes o facturas. También puedo ejecutar acciones por ti.`,
    },
  ]);
  const paletteInputRef = useRef<HTMLInputElement>(null);

  const userEmail =
    profile?.email || activeUser?.email || sessionStorage.getItem('puntual_user_email') || general.email || '';
  const userName =
    (profile ? `${profile.first_name} ${profile.last_name}`.trim() : '') ||
    (activeUser ? `${activeUser.firstName} ${activeUser.lastName}`.trim() : '') ||
    sessionStorage.getItem('puntual_user_name') ||
    'Usuario';
  const userRoleLabel = activeUser?.role === 'propietario' ? 'Propietario' : activeUser?.role === 'limitado' ? 'Permisos limitados' : 'Administrador';
  const businessName = general.businessName || sessionStorage.getItem('puntual_business_name') || 'Mi Negocio';
  const accessibleBranches = branches.filter((b) => canAccessBranch(b.name));
  const initials = userName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const undeliveredCount = useMemo(
    () => sales.filter((s) => s.deliveryStatus === 'no_entregada').length,
    [sales]
  );
  const lowStockProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.trackStock &&
          p.type === 'producto' &&
          getProductTotalStock(p, branch as BranchName) <= getProductMinStock(p, branch as BranchName)
      ),
    [products, branch]
  );
  const debtSalesCount = useMemo(
    () => sales.filter((s) => round2(s.total - s.paidAmount) > 0).length,
    [sales]
  );
  const totalDebtAmount = useMemo(
    () => round2(sales.reduce((acc, s) => acc + Math.max(0, s.total - s.paidAmount), 0)),
    [sales]
  );

  const visibleNavSections = useMemo(
    () =>
      navSections
        .map((sec) => ({
          ...sec,
          items: sec.items
            .filter((item) => {
              if (item.id === 'pos') return hasPermission('ventas.pos.vender');
              if (item.id === 'pedidos') return hasPermission('ventas.pasadas.ver');
              if (item.id === 'cotizaciones') return hasPermission('cotizaciones.ver');
              if (item.id === 'promociones') return hasPermission('promociones.gestionar');
              if (item.id === 'canales') return hasPermission('catalogo.ver');
              if (item.id === 'productos') return hasPermission('productos.ver');
              if (item.id === 'compras' || item.id === 'gastos') return hasPermission('compras.ver');
              if (item.id === 'clientes' || item.id === 'cobranza') return hasPermission('clientes.ver');
              if (item.id === 'cortes') return hasPermission('cajas.ver_actual') || hasPermission('cajas.ver_historicos');
              if (item.id === 'finanzas') return hasPermission('reportes.finanzas') || hasPermission('reportes.ventas');
              if (item.id === 'facturas') return hasPermission('facturas.ver');
              return true;
            })
            .map((item) => {
              let nextItem = item;
              if (item.id === 'pedidos') {
                nextItem = { ...item, badge: undeliveredCount > 0 ? String(undeliveredCount) : undefined };
              } else if (item.id === 'existencias') {
                nextItem = {
                  ...item,
                  badge: lowStockProducts.length > 0 ? String(lowStockProducts.length) : undefined,
                  children: item.children?.filter((c) => {
                    if (c === 'Fabricación') return productPrefs.showManufacturingSection && hasPermission('fabricacion.ver');
                    if (c === 'Traspasos') return hasPermission('traspasos.ver');
                    if (c === 'Ajustes y conteos') return hasPermission('ajustes.ver');
                    return true;
                  }),
                };
              } else if (item.id === 'cobranza') {
                nextItem = { ...item, badge: debtSalesCount > 0 ? String(debtSalesCount) : undefined };
              } else if (item.id === 'terminal' && item.children) {
                nextItem = {
                  ...item,
                  children: item.children.filter((c) => {
                    if (c === 'Conciliación bancaria') return bankingPrefs.showBankReconciliation && hasPermission('conciliacion.gestionar');
                    return true;
                  }),
                };
              }
              return nextItem;
            }),
        }))
        .filter((sec) => sec.items.length > 0),
    [
      productPrefs.showManufacturingSection,
      bankingPrefs.showBankReconciliation,
      activeUser,
      undeliveredCount,
      lowStockProducts.length,
      debtSalesCount,
    ]
  );

  /* ---------------- Atajos de teclado globales ---------------- */
  useEffect(() => {
    if (contained) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        if (hasPermission('ventas.crear')) {
          onOpenNewSale();
        }
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setAssistantOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onOpenNewSale, contained, hasPermission]);

  useEffect(() => {
    if (paletteOpen) {
      setPaletteQuery('');
      setPaletteIndex(0);
      setTimeout(() => paletteInputRef.current?.focus(), 30);
    }
  }, [paletteOpen]);

  const activeShift = useMemo(
    () => getActiveShift(branch as BranchName, activeRegister),
    [getActiveShift, branch, activeRegister]
  );
  const activeShiftOpenedTime = useMemo(() => {
    if (!activeShift?.openedAt) return null;
    const d = new Date(activeShift.openedAt);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
  }, [activeShift?.openedAt]);

  const liveRadarCount = useMemo(() => {
    let count = 0;
    if (products.length === 0) count++;
    if (lowStockProducts.length > 0) count++;
    if (totalDebtAmount > 0) count++;
    if (undeliveredCount > 0) count++;
    const uninvoicedPaid = sales.filter((s) => s.paymentStatus === 'pagada' && !s.invoiceId).length;
    if (uninvoicedPaid > 0) count++;
    return count;
  }, [products.length, lowStockProducts.length, totalDebtAmount, undeliveredCount, sales]);

  const planBadgeInfo = useMemo(() => {
    const planRaw = subscription?.plan || organization?.plan || 'trial';
    const statusRaw = subscription?.status || (planRaw === 'trial' ? 'trialing' : 'active');
    const endRaw = subscription?.current_period_end || organization?.trial_ends_at;
    let daysLeft = 14;
    if (endRaw) {
      const diff = Math.ceil((new Date(endRaw).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      daysLeft = Math.max(0, diff);
    }
    const labelMap: Record<string, string> = {
      trial: 'Prueba gratuita',
      emprendedor: 'Plan Emprendedor',
      crecimiento: 'Plan Crecimiento',
      empresarial: 'Plan Empresarial',
      personalizado: 'Plan Personalizado',
    };
    const label = statusRaw === 'trialing' ? 'Prueba gratuita' : labelMap[planRaw] || `Plan ${planRaw}`;
    const pct = statusRaw === 'trialing' ? Math.min(100, Math.max(8, Math.round(((14 - Math.min(14, daysLeft)) / 14) * 100))) : 100;
    return { label, daysLeft, isTrial: statusRaw === 'trialing', pct };
  }, [subscription, organization]);

  const dynamicCommands = useMemo<Command[]>(() => {
    const permCheck = (id: string): boolean => {
      if (id === 'action:venta') return hasPermission('ventas.pos.vender');
      if (id === 'action:producto') return hasPermission('productos.crear');
      if (id === 'action:compra') return hasPermission('compras.ver');
      if (id === 'action:factura') return hasPermission('facturas.facturar') || hasPermission('facturas.ver');
      if (id === 'action:corte') return hasPermission('cajas.ver_actual') || hasPermission('cajas.cortes');
      if (id === 'action:cliente') return hasPermission('clientes.ver');
      if (id === 'nav:pedidos') return hasPermission('ventas.pasadas.ver');
      if (id === 'nav:existencias') return hasPermission('productos.ver');
      if (id === 'nav:cobranza') return hasPermission('clientes.ver');
      if (id === 'nav:finanzas') return hasPermission('reportes.finanzas') || hasPermission('reportes.ventas');
      if (id === 'nav:preferencias') return activeUser?.role !== 'limitado';
      return true;
    };
    return commands
      .filter((c) => permCheck(c.id))
      .map((c) => {
        if (c.id === 'nav:pedidos') {
          return { ...c, hint: undeliveredCount > 0 ? `${undeliveredCount} por entregar` : 'Todo entregado' };
        }
        if (c.id === 'nav:existencias') {
          return { ...c, hint: lowStockProducts.length > 0 ? `${lowStockProducts.length} por agotarse` : 'Stock saludable' };
        }
        if (c.id === 'nav:cobranza') {
          return { ...c, hint: totalDebtAmount > 0 ? `${formatMXN(totalDebtAmount)} por cobrar` : 'Sin saldos pendientes' };
        }
        return c;
      });
  }, [hasPermission, activeUser?.role, undeliveredCount, lowStockProducts.length, totalDebtAmount]);

  const filteredCommands = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return dynamicCommands;
    return dynamicCommands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
    );
  }, [paletteQuery, dynamicCommands]);

  const answerFor = (prompt: string) => {
    const p = prompt.toLowerCase();
    const todayIso = new Date().toISOString().slice(0, 10);
    const wantsToday = p.includes('hoy') || p.includes('día') || p.includes('dia');
    const scopedSales = wantsToday ? sales.filter((s) => (s.date || '').startsWith(todayIso)) : sales;
    const totalSalesAmt = round2(scopedSales.reduce((s, x) => s + x.total, 0));
    const totalCostAmt = round2(
      scopedSales.reduce((s, x) => s + x.items.reduce((a, it) => a + it.unitCost * it.quantity, 0), 0)
    );
    const totalProfit = round2(totalSalesAmt - totalCostAmt);
    const marginPct = totalSalesAmt > 0 ? ((totalProfit / totalSalesAmt) * 100).toFixed(1) : '0.0';
    const openCash = round2(
      moneyMovements
        .filter((m) => !m.cutId && m.method === 'Efectivo' && m.branch === branch && m.register === activeRegister)
        .reduce((s, m) => s + m.amount, 0)
    );

    if (p.includes('gan')) {
      const scopeLabel = wantsToday ? 'Hoy llevas' : 'Llevas';
      return `${scopeLabel} ${formatMXN(totalSalesAmt)} en ${scopedSales.length} venta(s) y ${formatMXN(totalProfit)} de ganancia estimada (${marginPct}% de margen bruto).`;
    }
    if (p.includes('acab') || p.includes('agot') || p.includes('stock')) {
      if (lowStockProducts.length === 0) {
        return `Todo tu inventario en ${branch} está por encima del stock mínimo (${products.length} productos activos).`;
      }
      const names = lowStockProducts.slice(0, 3).map((x) => `${x.name} (${getProductTotalStock(x, branch as BranchName)} uds)`).join(', ');
      return `En ${branch} tienes ${lowStockProducts.length} producto(s) en mínimo o por agotarse: ${names}. Puedes ir a Compras para resurtir.`;
    }
    if (p.includes('vencid') || p.includes('deuda') || p.includes('cobr')) {
      return debtSalesCount > 0
        ? `Tienes ${debtSalesCount} venta(s) con saldo pendiente por un total de ${formatMXN(totalDebtAmount)} entre ${customers.length} clientes registrados.`
        : '¡Al corriente! No tienes cuentas por cobrar pendientes en este momento.';
    }
    if (p.includes('venta') || p.includes('caja')) {
      return `Registras ${sales.length} ventas (${formatMXN(totalSalesAmt)}), ${undeliveredCount} pedido(s) por entregar y ${formatMXN(openCash)} esperados en efectivo en ${activeRegister}.`;
    }
    return `Resumen en vivo (${branch}): ${formatMXN(openCash)} en ${activeRegister}, ${undeliveredCount} pedido(s) por entregar, ${invoices.length} factura(s) CFDI y ${lowStockProducts.length} alerta(s) de stock.`;
  };

  const sendAssistantPrompt = (prompt: string) => {
    const clean = prompt.trim();
    if (!clean) return;
    setMessages((prev) => [...prev, { from: 'user', text: clean }, { from: 'bot', text: answerFor(clean) }]);
    setAssistantInput('');
  };

  const runCommand = (cmd: Command | undefined, rawQuery?: string) => {
    setPaletteOpen(false);
    if (!cmd) {
      if (rawQuery?.trim()) {
        setAssistantOpen(true);
        sendAssistantPrompt(rawQuery);
      }
      return;
    }
    if (cmd.id === 'action:venta') return onOpenNewSale();
    if (cmd.group === 'Preguntar') {
      setAssistantOpen(true);
      sendAssistantPrompt(cmd.label);
      return;
    }
    onSelectSection(cmd.id.replace('nav:', '').replace('action:', 'accion:'));
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const selectItem = (item: NavItem) => {
    if (item.id === 'pos') {
      setMobileMenuOpen(false);
      onOpenNewSale();
      return;
    }
    if (item.children?.length) {
      if (collapsed) setCollapsed(false);
      setExpanded(expanded === item.id ? null : item.id);
      return;
    }
    onSelectSection(item.id);
    setMobileMenuOpen(false);
  };

  /* ---------------- Sidebar ---------------- */
  const renderSidebar = (isCollapsed: boolean, isMobile = false) => (
    <div className="carbon-surface relative flex flex-col h-full text-carbon-300 select-none border-r border-white/[0.06]">
      {/* Línea de luz superior */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/40 to-transparent" />

      {/* Marca PuntualPOS */}
      <div
        className={`flex items-center border-b border-white/[0.06] px-3.5 h-14 shrink-0 ${
          isCollapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        <Link to="/" className="inline-flex items-center focus:outline-none">
          <BrandLogo variant="light" size="sm" showText={!isCollapsed} />
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 rounded-lg text-carbon-400 hover:text-white cursor-pointer"
            aria-label="Cerrar menú"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Selector de negocio / sucursal */}
      <div className="relative px-3 pt-3 pb-3">
        <button
          type="button"
          onClick={() => setBranchOpen((o) => !o)}
          className={`w-full flex items-center gap-2.5 rounded-xl p-1.5 hover:bg-white/[0.04] transition-colors cursor-pointer ${
            isCollapsed ? 'justify-center' : ''
          }`}
        >
          <span className="relative h-9 w-9 shrink-0 rounded-[10px] bg-gradient-to-br from-emerald-400 via-emerald-600 to-emerald-900 text-white font-display font-extrabold text-sm flex items-center justify-center shadow-lg shadow-emerald-950/60 ring-1 ring-white/15 overflow-hidden">
            {general.logoUrl ? (
              <img src={general.logoUrl} alt={businessName} className="h-full w-full object-cover" />
            ) : (
              businessName.charAt(0).toUpperCase()
            )}
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-carbon-900" />
          </span>
          {!isCollapsed && (
            <>
              <span className="flex-1 min-w-0 text-left">
                <span className="block text-[13px] font-bold text-white truncate leading-tight">{businessName}</span>
                <span className="block text-[11px] text-carbon-400 truncate leading-tight">{branch}</span>
              </span>
              <ChevronDown className={`h-3.5 w-3.5 text-carbon-400 transition-transform ${branchOpen ? 'rotate-180' : ''}`} />
            </>
          )}
        </button>

        {branchOpen && !isCollapsed && (
          <div className="absolute left-3 right-3 mt-1.5 z-40 rounded-xl bg-carbon-850 border border-white/10 shadow-2xl shadow-black/60 p-1.5">
            <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-carbon-500">Sucursales</p>
            {accessibleBranches.map((b) => {
              const myOpenShift = getUserOpenShift(userName);
              const blockedByShift =
                cashSecurity.oneOpenShiftPerUser &&
                activeUser?.role === 'limitado' &&
                myOpenShift &&
                myOpenShift.branch !== b.name;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={Boolean(blockedByShift)}
                  title={
                    blockedByShift
                      ? `Tienes un turno abierto en ${myOpenShift.registerName} (${myOpenShift.branch}). Ciérralo antes de cambiar de sucursal.`
                      : undefined
                  }
                  onClick={() => {
                    setActiveBranchName(b.name);
                    setBranchOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                    blockedByShift
                      ? 'text-carbon-500 opacity-50 cursor-not-allowed'
                      : 'text-carbon-200 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="truncate">{b.name}</span>
                  {branch === b.name && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setBranchOpen(false);
                onSelectSection('sucursales');
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 mt-1 rounded-lg text-xs font-semibold text-emerald-400 hover:bg-emerald-400/10 border-t border-white/[0.06] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar sucursal
            </button>
          </div>
        )}
      </div>

      {/* Estado en vivo de la operación */}
      {!isCollapsed && (
        <div className="mx-3 mb-3 rounded-xl bg-white/[0.03] ring-1 ring-white/[0.06] px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-carbon-100 truncate">
              <span className="relative flex h-2 w-2 shrink-0">
                {activeShift && (
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 animate-ping" />
                )}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${activeShift ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              </span>
              <span className="truncate">
                {activeShift ? `${activeRegister} abierta` : `${activeRegister} sin turno`}
              </span>
            </span>
            <span className="font-mono text-carbon-400 tabular-nums">
              {activeShiftOpenedTime || '--:--'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-carbon-400">
            <span className="flex items-center gap-1.5">
              <Wifi className={`h-3 w-3 ${syncStatus === 'synced' ? 'text-emerald-400' : syncStatus === 'connecting' ? 'text-amber-400' : 'text-carbon-500'}`} />
              {syncStatus === 'synced'
                ? 'Supabase en vivo'
                : syncStatus === 'connecting'
                  ? 'Sincronizando…'
                  : 'Modo local'}
            </span>
            <span className="tabular-nums">
              {isAuthenticated ? (showSystemAdminButton ? 'Admin' : 'Nube') : 'Demo'}
            </span>
          </div>
          {pendingTasksCount > 0 && (
            <button
              type="button"
              onClick={() => onSelectSection('inicio')}
              className="w-full flex items-center justify-between pt-1.5 mt-0.5 border-t border-white/[0.06] text-[11px] text-carbon-300 hover:text-emerald-300 cursor-pointer"
            >
              <span>Configuración inicial</span>
              <span className="font-semibold text-white tabular-nums">{pendingTasksCount} pendientes</span>
            </button>
          )}
        </div>
      )}

      {/* Buscador / ejecutor */}
      <div className="px-3 mb-2">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className={`w-full flex items-center gap-2 rounded-xl bg-white/[0.04] ring-1 ring-white/[0.07] hover:bg-white/[0.07] hover:ring-white/[0.12] px-2.5 py-2 text-xs text-carbon-400 transition cursor-pointer ${
            isCollapsed ? 'justify-center' : ''
          }`}
          title="Buscar o ejecutar (Ctrl K)"
        >
          <Search className="h-3.5 w-3.5 text-carbon-400 shrink-0" />
          {!isCollapsed && (
            <>
              <span className="flex-1 text-left">Buscar o ejecutar…</span>
              <kbd className="text-[10px] font-mono bg-white/[0.06] ring-1 ring-white/10 px-1.5 py-0.5 rounded text-carbon-300">Ctrl K</kbd>
            </>
          )}
        </button>
      </div>

      {/* Navegación principal */}
      <nav className="carbon-scroll flex-1 overflow-y-auto px-3 pb-4">
        {visibleNavSections.map((section) => (
          <div key={section.id} className={section.label ? 'mt-5' : 'mt-1'}>
            {section.label &&
              (isCollapsed ? (
                <div className="mx-auto mb-2 h-px w-6 bg-white/10" />
              ) : (
                <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-carbon-500">
                  {section.label}
                </p>
              ))}
            <div className="space-y-px">
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id || activeSection.startsWith(`${item.id}:`);
                const isExpanded = expanded === item.id && !isCollapsed;
                const hasChildren = Boolean(item.children?.length);
                const isHome = item.id === 'inicio';

                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectItem(item)}
                      title={isCollapsed ? item.label : undefined}
                      className={`group relative w-full flex items-center gap-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                        isCollapsed ? 'justify-center h-9' : 'px-2.5 py-[7px]'
                      } ${
                        isActive
                          ? 'bg-gradient-to-r from-white/[0.09] to-white/[0.03] text-white ring-1 ring-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                          : 'text-carbon-300 hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      {isActive && !isCollapsed && (
                        <span className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
                      )}
                      <Icon
                        className={`h-[17px] w-[17px] shrink-0 ${
                          isActive ? 'text-emerald-400' : 'text-carbon-400 group-hover:text-carbon-100'
                        }`}
                      />
                      {!isCollapsed && <span className="flex-1 text-left truncate">{item.label}</span>}

                      {!isCollapsed && isHome && liveRadarCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-400/15 ring-1 ring-emerald-400/30 text-emerald-300 text-[10px] font-bold">
                          <Radar className="h-2.5 w-2.5" />{liveRadarCount}
                        </span>
                      )}
                      {!isCollapsed && item.shortcut && (
                        <kbd className="text-[10px] font-mono text-carbon-400 ring-1 ring-white/10 rounded px-1">{item.shortcut}</kbd>
                      )}
                      {!isCollapsed && item.badge && (
                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${badgeToneClass[item.badgeTone ?? 'zinc']}`}>
                          {item.badge}
                        </span>
                      )}
                      {!isCollapsed && hasChildren && (
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-carbon-500 transition-transform ${isExpanded ? 'rotate-180 text-carbon-200' : ''}`}
                        />
                      )}
                      {isCollapsed && (item.badge || isHome) && (
                        <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      )}
                    </button>

                    <AnimatePresence initial={false}>
                      {hasChildren && isExpanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden"
                        >
                          <div className="relative py-1 pl-[34px] space-y-px">
                            <span aria-hidden className="absolute left-[19px] top-1 bottom-1 w-px bg-white/[0.07]" />
                            {item.children!.map((sub) => {
                              const subActive = activeSection === `${item.id}:${sub}`;
                              return (
                                <button
                                  key={sub}
                                  type="button"
                                  onClick={() => {
                                    onSelectSection(`${item.id}:${sub}`);
                                    setMobileMenuOpen(false);
                                  }}
                                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-[12.5px] transition-colors cursor-pointer ${
                                    subActive
                                      ? 'text-emerald-300 font-semibold bg-emerald-400/[0.07]'
                                      : 'text-carbon-400 hover:text-white hover:bg-white/[0.04]'
                                  }`}
                                >
                                  {sub}
                                </button>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Pie: plan + admin + usuario */}
      <div className="border-t border-white/[0.06] p-3 space-y-2">
        {showSystemAdminButton && (
          <Link
            to="/admin"
            data-testid="super-admin-nav-btn"
            title={isCollapsed ? 'Administración del sistema' : undefined}
            className={`w-full flex items-center gap-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 ring-1 ring-emerald-400/35 text-emerald-300 hover:text-emerald-200 text-xs font-bold transition-colors ${
              isCollapsed ? 'justify-center p-2' : 'px-3 py-2.5'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span className="truncate">Administración del sistema</span>}
          </Link>
        )}

        {!isCollapsed && (
          <Link
            to="/precios"
            className="group relative block overflow-hidden rounded-xl bg-gradient-to-br from-emerald-500/[0.14] via-white/[0.03] to-transparent ring-1 ring-emerald-400/20 p-3 hover:ring-emerald-400/40 transition"
          >
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-white truncate">{planBadgeInfo.label}</span>
              <span className="font-mono text-emerald-300 tabular-nums shrink-0">
                {planBadgeInfo.isTrial ? `${planBadgeInfo.daysLeft} días` : 'Activo'}
              </span>
            </div>
            <div className="mt-2 h-1 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300"
                style={{ width: `${planBadgeInfo.pct}%` }}
              />
            </div>
            <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 group-hover:text-emerald-200">
              Elegir mi plan <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
        )}

        <div className={`flex items-center ${isCollapsed ? 'flex-col gap-1' : 'gap-1'}`}>
          <button
            type="button"
            onClick={() => setProfileOpen((p) => !p)}
            className={`flex items-center gap-2 rounded-lg p-1.5 hover:bg-white/[0.04] transition-colors cursor-pointer ${
              isCollapsed ? '' : 'flex-1 min-w-0'
            }`}
          >
            <span className="h-7 w-7 shrink-0 rounded-full bg-gradient-to-br from-carbon-600 to-carbon-800 ring-1 ring-white/15 text-emerald-300 text-[10px] font-bold flex items-center justify-center">
              {initials}
            </span>
            {!isCollapsed && (
              <span className="min-w-0 text-left">
                <span className="block text-xs font-semibold text-white truncate leading-tight">{userName}</span>
                <span className="block text-[10px] text-carbon-400 truncate leading-tight">{userRoleLabel}</span>
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('sugerencias')}
            className="p-2 rounded-lg text-carbon-400 hover:text-white hover:bg-white/[0.05] cursor-pointer"
            title="Ayuda y soporte (Tickets)"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          {activeUser?.role !== 'limitado' && (
            <button
              type="button"
              onClick={() => onSelectSection('preferencias')}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${
                activeSection === 'preferencias' || activeSection.startsWith('preferencias:') || activeSection === 'sucursales'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                  : 'text-carbon-400 hover:text-white hover:bg-white/[0.05]'
              }`}
              title="Preferencias"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}
        </div>

        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] text-carbon-500 hover:text-carbon-200 hover:bg-white/[0.04] cursor-pointer"
          >
            {isCollapsed ? <ChevronsRight className="h-3.5 w-3.5" /> : <><ChevronsLeft className="h-3.5 w-3.5" /> Contraer menú</>}
          </button>
        )}
      </div>
    </div>
  );

  /* ---------------- Render ---------------- */
  return (
    <div className={`${contained ? 'h-full overflow-hidden' : 'min-h-screen'} bg-canvas flex`}>
      {/* Sidebar escritorio */}
      <aside
        className={`${contained ? 'block h-full' : 'hidden lg:block sticky top-0 h-screen'} shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[260px]'
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Sidebar móvil */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-carbon-950/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2 }}
              className="relative w-[272px] max-w-[85vw] h-full z-10"
            >
              {renderSidebar(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Contenido */}
      <div className={`flex-1 flex flex-col min-w-0 ${contained ? 'h-full overflow-hidden' : ''}`}>
        <header className={`${contained ? 'relative shrink-0' : 'sticky top-0 z-30'} h-14 bg-canvas/80 backdrop-blur-xl border-b border-carbon-950/[0.06] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`${contained ? 'hidden' : 'lg:hidden'} p-2 -ml-2 rounded-lg text-carbon-600 hover:bg-carbon-950/5`}
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-xs text-carbon-400 hidden sm:inline">{branch}</span>
            <span className="text-xs text-carbon-300 hidden sm:inline">/</span>
            <span className="text-sm font-semibold text-carbon-950 truncate">
              {activeSection === 'inicio' ? 'Hoy' : activeSection.split(':').pop()}
            </span>
          </div>

          {/* Barra para preguntar al negocio */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!assistantInput.trim()) return setAssistantOpen(true);
              setAssistantOpen(true);
              sendAssistantPrompt(assistantInput);
            }}
            className="hidden md:flex flex-1 max-w-md items-center gap-2 rounded-full bg-white ring-1 ring-carbon-950/[0.08] pl-3 pr-1 py-1 shadow-[0_1px_2px_rgba(11,11,12,0.04)] focus-within:ring-2 focus-within:ring-emerald-500/40 transition"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <input
              type="text"
              value={assistantInput}
              onChange={(e) => setAssistantInput(e.target.value)}
              placeholder="Pregúntale a tu negocio… ¿cuánto gané hoy?"
              className="flex-1 bg-transparent text-xs text-carbon-900 placeholder:text-carbon-400 focus:outline-none"
            />
            <button
              type="submit"
              className="h-6 w-6 rounded-full bg-carbon-950 text-white flex items-center justify-center cursor-pointer hover:bg-emerald-600 transition-colors"
              aria-label="Preguntar"
            >
              <ArrowRight className="h-3 w-3" />
            </button>
          </form>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <SyncStatusBadge variant="light" />

            <button
              type="button"
              onClick={() => {
                setAssistantOpen(true);
                sendAssistantPrompt('Resumen del negocio');
              }}
              className="relative p-2 rounded-lg text-carbon-500 hover:text-carbon-950 hover:bg-carbon-950/5 cursor-pointer"
              aria-label="Resumen y alertas"
              title="Ver resumen y alertas en vivo"
            >
              <Bell className="h-4 w-4" />
              {(undeliveredCount > 0 || lowStockProducts.length > 0 || debtSalesCount > 0) && (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 ring-2 ring-canvas" />
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((p) => !p)}
                className="lg:hidden h-8 w-8 rounded-full bg-carbon-900 text-emerald-300 text-[10px] font-bold flex items-center justify-center cursor-pointer"
              >
                {initials}
              </button>
              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-carbon-900 ring-1 ring-white/10 shadow-2xl shadow-black/40 py-2 z-50 text-carbon-200">
                  <div className="px-4 py-2.5 border-b border-white/[0.06]">
                    <p className="text-xs font-bold text-white">{userName}</p>
                    <p className="text-[11px] text-carbon-400 truncate">{userEmail}</p>
                  </div>
                  {import.meta.env.DEV && users.length > 1 && (
                    <div className="px-3 py-2 border-b border-white/[0.06] space-y-1">
                      <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-carbon-500">
                        Cambiar usuario (solo DEV)
                      </p>
                      {users.map((u) => {
                        const isCurr = activeUser?.id === u.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setActiveUserId(u.id);
                              setProfileOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                              isCurr ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'text-carbon-300 hover:bg-white/[0.05]'
                            }`}
                          >
                            <span className="truncate">
                              {u.firstName} {u.lastName}
                            </span>
                            <span className="text-[10px] capitalize opacity-75">{u.role}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {showSystemAdminButton && (
                    <Link
                      to="/admin"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/10"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Administración del sistema
                    </Link>
                  )}
                  <Link to="/" className="flex items-center gap-2 px-4 py-2 text-xs font-medium hover:bg-white/[0.05] hover:text-white">
                    <Store className="h-3.5 w-3.5 text-carbon-400" /> Ver sitio público
                  </Link>
                  <Link to="/precios" className="flex items-center gap-2 px-4 py-2 text-xs font-medium hover:bg-white/[0.05] hover:text-white">
                    <CreditCard className="h-3.5 w-3.5 text-carbon-400" /> Administrar plan
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onSelectSection('sugerencias');
                    }}
                    className="w-full flex items-center gap-2 px-4 py-2 text-xs font-medium hover:bg-white/[0.05] hover:text-white cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-carbon-400" /> Enviar sugerencia
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 cursor-pointer border-t border-white/[0.06] mt-1 pt-2.5"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
                  </button>
                </div>
              )}
            </div>

            {hasPermission('ventas.crear') && (
              <button
                type="button"
                onClick={onOpenNewSale}
                className="group inline-flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full bg-carbon-950 hover:bg-carbon-800 text-white text-xs font-bold ring-1 ring-white/10 shadow-[0_6px_16px_-6px_rgba(11,11,12,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5 text-emerald-400 group-hover:text-emerald-300" />
                Cobrar
                <kbd className="text-[10px] font-mono bg-white/10 px-1.5 py-0.5 rounded-full text-carbon-200">F2</kbd>
              </button>
            )}
          </div>
        </header>

        <main className={`flex-1 ${contained ? 'p-6 overflow-hidden' : 'p-3.5 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8'} max-w-[1320px] w-full mx-auto`}>
          {children}
        </main>
      </div>

      {/* Barra de navegación inferior móvil (estilo app nativa) */}
      {!contained && (
        <nav
          aria-label="Navegación móvil"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl border-t border-carbon-200/80 shadow-[0_-8px_24px_-12px_rgba(11,11,12,0.18)] safe-bottom"
        >
          <div className="grid grid-cols-5 items-center h-16 px-1">
            <button
              type="button"
              onClick={() => onSelectSection('inicio')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer transition-colors ${
                activeSection === 'inicio' ? 'text-emerald-700 font-bold' : 'text-carbon-500'
              }`}
            >
              <Home className="h-5 w-5" />
              <span className="text-[10px] leading-none">Inicio</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSection('ventas')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer transition-colors ${
                activeSection === 'ventas' || activeSection === 'cotizaciones' ? 'text-emerald-700 font-bold' : 'text-carbon-500'
              }`}
            >
              <Receipt className="h-5 w-5" />
              <span className="text-[10px] leading-none">Ventas</span>
            </button>

            <div className="flex items-center justify-center">
              {hasPermission('ventas.crear') ? (
                <button
                  type="button"
                  onClick={onOpenNewSale}
                  className="-mt-5 h-13 w-13 rounded-2xl bg-carbon-950 hover:bg-emerald-600 text-white shadow-lg shadow-carbon-950/30 ring-4 ring-white flex flex-col items-center justify-center gap-0.5 cursor-pointer active:scale-95 transition-all"
                  aria-label="Abrir Caja POS"
                >
                  <Zap className="h-5 w-5 text-emerald-400" />
                  <span className="text-[9px] font-extrabold leading-none">Cobrar</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectSection('cajas')}
                  className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer ${
                    activeSection === 'cajas' ? 'text-emerald-700 font-bold' : 'text-carbon-500'
                  }`}
                >
                  <Wallet className="h-5 w-5" />
                  <span className="text-[10px] leading-none">Caja</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onSelectSection('catalogo')}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer transition-colors ${
                activeSection === 'catalogo' || activeSection === 'stock' ? 'text-emerald-700 font-bold' : 'text-carbon-500'
              }`}
            >
              <Package className="h-5 w-5" />
              <span className="text-[10px] leading-none">Catálogo</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl cursor-pointer transition-colors ${
                mobileMenuOpen ? 'text-emerald-700 font-bold' : 'text-carbon-500'
              }`}
            >
              <Menu className="h-5 w-5" />
              <span className="text-[10px] leading-none">Menú</span>
            </button>
          </div>
        </nav>
      )}

      {/* Paleta de comandos (carbón) */}
      <AnimatePresence>
        {paletteOpen && (
          <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPaletteOpen(false)}
              className="fixed inset-0 bg-carbon-950/50 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              className="carbon-surface relative w-full max-w-xl rounded-2xl ring-1 ring-white/10 shadow-2xl shadow-black/60 overflow-hidden"
            >
              <div className="flex items-center gap-2.5 px-4 border-b border-white/[0.06]">
                <Search className="h-4 w-4 text-carbon-400" />
                <input
                  ref={paletteInputRef}
                  value={paletteQuery}
                  onChange={(e) => {
                    setPaletteQuery(e.target.value);
                    setPaletteIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setPaletteIndex((i) => Math.min(i + 1, filteredCommands.length - 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setPaletteIndex((i) => Math.max(i - 1, 0));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      runCommand(filteredCommands[paletteIndex], paletteQuery);
                    }
                  }}
                  placeholder="Escribe una acción, una sección o una pregunta…"
                  className="flex-1 py-3.5 bg-transparent text-sm text-white placeholder:text-carbon-500 focus:outline-none"
                />
                <kbd className="text-[10px] font-mono text-carbon-400 ring-1 ring-white/10 rounded px-1.5 py-0.5">Esc</kbd>
              </div>

              <div className="carbon-scroll max-h-[52vh] overflow-y-auto p-2">
                {filteredCommands.length === 0 && (
                  <button
                    type="button"
                    onClick={() => runCommand(undefined, paletteQuery)}
                    className="w-full flex items-center gap-3 px-3 py-3 rounded-xl bg-emerald-400/10 ring-1 ring-emerald-400/20 text-left cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <span className="text-sm text-carbon-100">
                      Preguntar a Puntual: <strong className="text-white">“{paletteQuery}”</strong>
                    </span>
                  </button>
                )}
                {(['Acciones', 'Ir a', 'Preguntar'] as const).map((group) => {
                  const items = filteredCommands.filter((c) => c.group === group);
                  if (!items.length) return null;
                  return (
                    <div key={group} className="mb-1">
                      <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-carbon-500">{group}</p>
                      {items.map((cmd) => {
                        const idx = filteredCommands.indexOf(cmd);
                        const active = idx === paletteIndex;
                        const Icon = cmd.icon;
                        return (
                          <button
                            key={cmd.id}
                            type="button"
                            onMouseEnter={() => setPaletteIndex(idx)}
                            onClick={() => runCommand(cmd)}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer transition-colors ${
                              active ? 'bg-white/[0.06] ring-1 ring-white/[0.08]' : ''
                            }`}
                          >
                            <span
                              className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ring-1 ${
                                group === 'Preguntar'
                                  ? 'bg-emerald-400/10 text-emerald-400 ring-emerald-400/20'
                                  : 'bg-white/[0.04] text-carbon-300 ring-white/[0.08]'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className="block text-sm font-medium text-white truncate">{cmd.label}</span>
                              <span className="block text-[11px] text-carbon-400 truncate">{cmd.hint}</span>
                            </span>
                            {cmd.shortcut && (
                              <kbd className="text-[10px] font-mono text-carbon-400 ring-1 ring-white/10 rounded px-1.5 py-0.5">{cmd.shortcut}</kbd>
                            )}
                            {active && <CornerDownLeft className="h-3.5 w-3.5 text-emerald-400" />}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
              <div className="px-4 py-2 border-t border-white/[0.06] bg-black/20 flex items-center gap-4 text-[10px] text-carbon-500">
                <span>↑↓ navegar</span>
                <span>↵ ejecutar</span>
                <span className="ml-auto">Todo PuntualPOS sin soltar el teclado</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Asistente (carbón) */}
      <AnimatePresence>
        {assistantOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAssistantOpen(false)}
              className="fixed inset-0 bg-carbon-950/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ x: 400 }}
              animate={{ x: 0 }}
              exit={{ x: 400 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="carbon-surface relative w-full max-w-sm h-full shadow-2xl shadow-black/60 border-l border-white/[0.06] flex flex-col z-10"
            >
              <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-700 text-white flex items-center justify-center ring-1 ring-white/15 shadow-lg shadow-emerald-950/50">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Puntual IA</p>
                    <p className="text-[11px] text-carbon-400">Responde y ejecuta sobre tus datos reales</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAssistantOpen(false)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="carbon-scroll flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.from === 'user'
                        ? 'ml-auto bg-emerald-500 text-carbon-950 font-medium'
                        : 'bg-white/[0.05] ring-1 ring-white/[0.08] text-carbon-100'
                    }`}
                  >
                    {m.text}
                  </div>
                ))}
                <div className="pt-2 flex flex-wrap gap-1.5">
                  {['¿Cuánto gané hoy?', '¿Qué se me va a acabar?', '¿Qué deudas están vencidas?'].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendAssistantPrompt(q)}
                      className="px-2.5 py-1.5 rounded-full bg-white/[0.04] ring-1 ring-white/10 text-[11px] font-medium text-emerald-300 hover:ring-emerald-400/50 cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendAssistantPrompt(assistantInput);
                }}
                className="p-3 border-t border-white/[0.06] flex gap-2"
              >
                <input
                  type="text"
                  value={assistantInput}
                  onChange={(e) => setAssistantInput(e.target.value)}
                  placeholder="Pregunta sobre tu negocio…"
                  className="flex-1 px-3 py-2 rounded-xl bg-white/[0.04] ring-1 ring-white/10 text-xs text-white placeholder:text-carbon-500 focus:outline-none focus:ring-emerald-400/50"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-carbon-950 cursor-pointer"
                  aria-label="Enviar"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
