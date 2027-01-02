import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Calculator,
  Check,
  CreditCard,
  FileText,
  Flame,
  Package,
  PackagePlus,
  Radar,
  Receipt,
  Smartphone,
  Sparkles,
  Tag,
  Target,
  TrendingDown,
  Truck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { formatShortDate, getProductMinStock, getProductPublicPrice, getProductTotalStock, round2, useInventory, type BranchName } from '../../data/inventoryStore';
import { useBusiness } from '../../data/businessStore';
import { usePreferences } from '../../data/preferencesStore';
import { useAuth } from '../../data/authStore';
import { ProductAvatar } from '../inventory/ui';

/* ------------------------------------------------------------------ */
/* Configuración inicial                                              */
/* ------------------------------------------------------------------ */

interface SetupTask {
  id: string;
  title: string;
  desc: string;
  icon: LucideIcon;
  done: boolean;
}

const initialTasks: SetupTask[] = [
  { id: 'users', title: 'Añade usuarios y cajeros', desc: 'Roles y permisos por turno.', icon: UserPlus, done: false },
  { id: 'cfdi', title: 'Activa Facturación CFDI 4.0', desc: 'Sube tus sellos CSD del SAT.', icon: FileText, done: false },
  { id: 'inventory', title: 'Carga tu inventario', desc: 'Importa desde Excel en 2 min.', icon: Package, done: false },
  { id: 'terminal', title: 'Conecta tu terminal', desc: 'Cobra sin teclear montos.', icon: CreditCard, done: false },
];

export { initialTasks, type SetupTask };

/* ------------------------------------------------------------------ */
/* Datos de ejemplo                                                   */
/* ------------------------------------------------------------------ */

type Range = 'hoy' | '7d' | '30d';

const pulseByRange: Record<
  Range,
  {
    sales: number;
    profit: number;
    tickets: number;
    goal: number;
    projection: number;
    delta: number;
    compareLabel: string;
    bars: number[];
    ghost: number[];
    labels: string[];
    peak: string;
  }
> = {
  hoy: {
    sales: 4890,
    profit: 1780.4,
    tickets: 12,
    goal: 7500,
    projection: 7920,
    delta: 18,
    compareLabel: 'vs. domingo pasado',
    bars: [120, 340, 480, 410, 620, 890, 760, 540, 480, 250, 0, 0, 0],
    ghost: [90, 260, 400, 380, 520, 700, 610, 520, 450, 380, 420, 310, 180],
    labels: ['9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21'],
    peak: '14:00 – 15:00',
  },
  '7d': {
    sales: 31240,
    profit: 11180,
    tickets: 84,
    goal: 45000,
    projection: 38600,
    delta: 24,
    compareLabel: 'vs. semana anterior',
    bars: [3900, 4200, 5600, 6100, 4400, 2150, 4890],
    ghost: [3400, 3600, 4300, 4800, 3900, 2400, 4100],
    labels: ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'],
    peak: 'Jueves',
  },
  '30d': {
    sales: 124560,
    profit: 44210,
    tickets: 342,
    goal: 150000,
    projection: 141200,
    delta: 31,
    compareLabel: 'vs. mes anterior',
    bars: [26400, 29800, 33100, 35260],
    ghost: [22100, 24800, 25200, 27900],
    labels: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'],
    peak: 'Semana 4',
  },
};

type Severity = 'urgente' | 'oportunidad' | 'fiscal';

interface Insight {
  id: string;
  severity: Severity;
  icon: LucideIcon;
  title: string;
  detail: string;
  impact: number;
  impactLabel: string;
  action: string;
  done: string;
}

const insights: Insight[] = [
  {
    id: 'stock',
    severity: 'urgente',
    icon: Flame,
    title: 'Coca-Cola 600 ml se agota en ~2 días',
    detail: 'Vendes 18 al día y te quedan 34. Tu proveedor tarda 3 días en surtir.',
    impact: 1240,
    impactLabel: 'en ventas protegidas',
    action: 'Pedir 120 pzas',
    done: 'Orden de compra enviada',
  },
  {
    id: 'dormidos',
    severity: 'oportunidad',
    icon: Users,
    title: '6 clientes frecuentes no regresan hace 21+ días',
    detail: 'Antes compraban cada semana. Un cupón del 10% recupera en promedio a 4 de cada 6.',
    impact: 1180,
    impactLabel: 'en ventas recuperables',
    action: 'Enviar cupón por WhatsApp',
    done: 'Cupones enviados',
  },
  {
    id: 'margen',
    severity: 'oportunidad',
    icon: TrendingDown,
    title: 'Sabritas 45 g se vende con 8% de margen',
    detail: 'Tu proveedor subió el costo $1.20 y tu precio no cambió. Sugerido: $21.00.',
    impact: 640,
    impactLabel: 'de ganancia al mes',
    action: 'Ajustar a $21.00',
    done: 'Precio actualizado',
  },
  {
    id: 'cobranza',
    severity: 'urgente',
    icon: Banknote,
    title: 'María López tiene $124.90 vencidos',
    detail: '9 días de atraso. Suele pagar el mismo día que recibe recordatorio.',
    impact: 124.9,
    impactLabel: 'por cobrar',
    action: 'Recordar por WhatsApp',
    done: 'Recordatorio enviado',
  },
  {
    id: 'global',
    severity: 'fiscal',
    icon: Receipt,
    title: 'Tu factura global de diciembre vence en 3 días',
    detail: '86 ventas al público en general listas para timbrar. Ya revisamos que cuadren.',
    impact: 0,
    impactLabel: 'evita multas del SAT',
    action: 'Timbrar ahora',
    done: 'Factura global timbrada',
  },
];

const severityStyle: Record<Severity, { label: string; chip: string; icon: string }> = {
  urgente: { label: 'Urgente', chip: 'bg-rose-50 text-rose-700 ring-rose-200', icon: 'bg-rose-50 text-rose-600' },
  oportunidad: { label: 'Oportunidad', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200', icon: 'bg-emerald-50 text-emerald-600' },
  fiscal: { label: 'Fiscal', chip: 'bg-sky-50 text-sky-700 ring-sky-200', icon: 'bg-sky-50 text-sky-600' },
};

const shortcuts = [
  { label: 'Nueva Venta', key: 'F2', icon: Calculator },
  { label: 'Nueva Compra', key: 'F3', icon: Tag },
  { label: 'Crear Producto', key: 'F4', icon: PackagePlus },
  { label: 'Nueva Factura', key: 'F6', icon: FileText },
  { label: 'Corte de Caja', key: 'F8', icon: Banknote },
];

const mxn = (n: number, decimals = 0) =>
  n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: decimals, maximumFractionDigits: decimals });

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

/* ------------------------------------------------------------------ */

interface DashboardHomeProps {
  tasks: SetupTask[];
  onToggleTask: (id: string) => void;
  onDismissTask: (id: string) => void;
  onQuickAction: (actionLabel: string) => void;
}

export function DashboardHome({ tasks, onToggleTask, onDismissTask, onQuickAction }: DashboardHomeProps) {
  const { isAuthenticated } = useAuth();
  const { products, purchases } = useInventory();
  const { sales, moneyMovements, invoices, getActiveShift } = useBusiness();
  const { activeUser, activeBranchName, registers, resolvedActiveRegisterName, cashSecurity, hasPermission } = usePreferences();
  const [range, setRange] = useState<Range>('hoy');
  const [resolved, setResolved] = useState<string[]>([]);

  // Atajos de teclado reales para F3, F4, F6 y F8 (F2 ya está en AppShell)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (e.key === 'F3') { e.preventDefault(); onQuickAction('Nueva Compra'); }
      else if (e.key === 'F4') { e.preventDefault(); onQuickAction('Crear Producto'); }
      else if (e.key === 'F6') { e.preventDefault(); onQuickAction('Nueva Factura'); }
      else if (e.key === 'F8') { e.preventDefault(); onQuickAction('Corte de Caja'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onQuickAction]);

  const activeRegisterName =
    resolvedActiveRegisterName ||
    registers.find((r) => r.branchName === activeBranchName && r.isDefault)?.name ||
    registers.find((r) => r.branchName === activeBranchName)?.name ||
    'Caja Principal';
  const activeShift = getActiveShift(activeBranchName as BranchName, activeRegisterName);
  const hideExpectedCash = cashSecurity.blindCashCut && activeUser?.role === 'limitado';
  const canSeeProfit = hasPermission('reportes.finanzas') || hasPermission('productos.ver_costo');
  const activeCashierName = activeUser
    ? `${activeUser.firstName} ${activeUser.lastName}`.trim()
    : sessionStorage.getItem('puntual_user_name') || 'Usuario';

  // Caja en vivo filtrada por sucursal y caja activa (sin mezclar otras sucursales)
  const openMovs = moneyMovements.filter(
    (m) => !m.cutId && m.branch === activeBranchName && m.register === activeRegisterName
  );
  const liveCashInDrawer = round2(
    openMovs.filter((m) => m.method === 'Efectivo').reduce((s, m) => s + m.amount, 0)
  );
  const liveCashIn = round2(
    openMovs.filter((m) => m.method === 'Efectivo' && m.amount > 0).reduce((s, m) => s + m.amount, 0)
  );
  const liveCardIn = round2(
    openMovs
      .filter((m) => (m.method.includes('Tarjeta') || m.method === 'Crédito' || m.method === 'Débito') && m.amount > 0)
      .reduce((s, m) => s + m.amount, 0)
  );
  const liveTransferIn = round2(
    openMovs.filter((m) => m.method.includes('Transferencia') && m.amount > 0).reduce((s, m) => s + m.amount, 0)
  );
  const liveWithdrawals = round2(
    openMovs.filter((m) => m.method === 'Efectivo' && m.amount < 0).reduce((s, m) => s + Math.abs(m.amount), 0)
  );
  const liveTotalMethods = Math.max(1, liveCashIn + liveCardIn + liveTransferIn);

  // Pedidos / ventas por entregar reales
  const pendingDeliveries = sales.filter((s) => s.deliveryStatus === 'no_entregada').slice(0, 3);

  // Flujo de dinero real (Por cobrar / Por pagar)
  const receivableTotal = round2(
    sales.reduce((acc, s) => acc + Math.max(0, s.total - s.paidAmount), 0)
  );
  const overdueReceivable = round2(
    sales
      .filter((s) => s.dueDate && new Date(s.dueDate).getTime() < Date.now() && s.total - s.paidAmount > 0)
      .reduce((acc, s) => acc + Math.max(0, s.total - s.paidAmount), 0)
  );
  const payablePurchases = purchases.filter((p) => p.status === 'deuda_pendiente' && p.total - p.paidAmount > 0);
  const payableTotal = round2(
    payablePurchases.reduce((acc, p) => acc + Math.max(0, p.total - p.paidAmount), 0)
  );
  const netProjectedCashflow = round2(receivableTotal - payableTotal);
  const nowMs = Date.now();
  const dayMs = 1000 * 60 * 60 * 24;
  const agingBuckets = useMemo(() => {
    let overdue = 0;
    let d0_7 = 0;
    let d8_30 = 0;
    let over30 = 0;
    for (const s of sales) {
      const rem = Math.max(0, s.total - s.paidAmount);
      if (rem <= 0) continue;
      if (!s.dueDate) {
        d0_7 += rem;
        continue;
      }
      const diffDays = Math.ceil((new Date(s.dueDate).getTime() - nowMs) / dayMs);
      if (diffDays < 0) overdue += rem;
      else if (diffDays <= 7) d0_7 += rem;
      else if (diffDays <= 30) d8_30 += rem;
      else over30 += rem;
    }
    const sum = Math.max(1, overdue + d0_7 + d8_30 + over30);
    return {
      overduePct: Math.round((overdue / sum) * 100),
      d0_7Pct: Math.round((d0_7 / sum) * 100),
      d8_30Pct: Math.round((d8_30 / sum) * 100),
      over30Pct: Math.round((over30 / sum) * 100),
      hasData: overdue + d0_7 + d8_30 + over30 > 0,
    };
  }, [sales, nowMs]);

  // Top productos reales desde ventas del tenant (o catálogo demo solo en landing sin sesión)
  const effectiveTopProducts = useMemo(() => {
    if (!isAuthenticated) {
      return products.slice(0, 5).map((p, idx) => {
        const price = getProductPublicPrice(p);
        const units = [18, 14, 11, 9, 7][idx] ?? 6;
        const revenue = Math.round(price * units);
        const margin = price > 0 ? Math.max(12, Math.round(((price - p.cost) / price) * 100)) : 32;
        return { product: p, name: p.name, units, revenue, margin };
      });
    }
    const agg = new Map<string, { name: string; units: number; revenue: number; cost: number; productId: string }>();
    for (const s of sales) {
      for (const it of s.items) {
        const ex = agg.get(it.productId) ?? { name: it.productName, units: 0, revenue: 0, cost: 0, productId: it.productId };
        ex.units += it.quantity;
        ex.revenue += it.unitPrice * it.quantity;
        ex.cost += it.unitCost * it.quantity;
        agg.set(it.productId, ex);
      }
    }
    return Array.from(agg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((row) => ({
        product: products.find((p) => p.id === row.productId) ?? null,
        name: row.name,
        units: row.units,
        revenue: round2(row.revenue),
        margin: row.revenue > 0 ? Math.round(((row.revenue - row.cost) / row.revenue) * 100) : 0,
      }));
  }, [isAuthenticated, products, sales]);

  // Pulso real por rango cuando el usuario está autenticado en su cuenta SaaS
  const pulse = useMemo(() => {
    if (!isAuthenticated) return pulseByRange[range];
    const now = new Date();
    const cutoffMs =
      range === 'hoy'
        ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
        : range === '7d'
          ? now.getTime() - 7 * 86400000
          : now.getTime() - 30 * 86400000;
    const inRange = sales.filter((s) => new Date(s.date).getTime() >= cutoffMs);
    const totalSales = round2(inRange.reduce((acc, s) => acc + s.total, 0));
    const totalCost = round2(
      inRange.reduce((acc, s) => acc + s.items.reduce((a, it) => a + it.unitCost * it.quantity, 0), 0)
    );
    const profit = round2(totalSales - totalCost);
    const tickets = inRange.length;

    if (range === 'hoy') {
      const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
      const bars = hours.map((h) =>
        round2(
          inRange
            .filter((s) => new Date(s.date).getHours() === h)
            .reduce((acc, s) => acc + s.total, 0)
        )
      );
      const maxIdx = bars.reduce((best, val, idx) => (val > bars[best] ? idx : best), 0);
      return {
        sales: totalSales,
        profit,
        tickets,
        goal: 5000,
        projection: totalSales,
        delta: 0,
        compareLabel: 'periodo actual',
        bars,
        ghost: bars.map(() => 0),
        labels: hours.map(String),
        peak: bars[maxIdx] > 0 ? `${hours[maxIdx]}:00 – ${hours[maxIdx] + 1}:00` : 'Sin ventas aún',
      };
    }

    const bucketCount = range === '7d' ? 7 : 4;
    const labels = range === '7d' ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'Ayer', 'Hoy'] : ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'];
    const bars = Array.from({ length: bucketCount }, () => 0);
    for (const s of inRange) {
      const ageDays = Math.floor((now.getTime() - new Date(s.date).getTime()) / 86400000);
      const idx =
        range === '7d'
          ? Math.max(0, Math.min(6, 6 - ageDays))
          : Math.max(0, Math.min(3, 3 - Math.floor(ageDays / 7)));
      bars[idx] = round2(bars[idx] + s.total);
    }
    const maxIdx = bars.reduce((best, val, idx) => (val > bars[best] ? idx : best), 0);
    return {
      sales: totalSales,
      profit,
      tickets,
      goal: range === '7d' ? 35000 : 120000,
      projection: totalSales,
      delta: 0,
      compareLabel: 'periodo actual',
      bars,
      ghost: bars.map(() => 0),
      labels,
      peak: bars[maxIdx] > 0 ? labels[maxIdx] : 'Sin ventas aún',
    };
  }, [isAuthenticated, range, sales]);

  // Puntual Radar 100% real para cuentas SaaS autenticadas
  const activeInsights = useMemo<Insight[]>(() => {
    if (!isAuthenticated) return insights;
    const list: Insight[] = [];
    if (products.length === 0) {
      list.push({
        id: 'empty-catalog',
        severity: 'oportunidad',
        icon: Package,
        title: 'Tu catálogo está limpio y listo para empezar',
        detail: 'Agrega tu primer producto o servicio para comenzar a cobrar en el Punto de Venta y publicar tu catálogo en línea.',
        impact: 0,
        impactLabel: 'paso inicial',
        action: 'Crear Producto',
        done: 'Producto creado',
      });
    } else {
      const lowStock = products.filter(
        (p) =>
          p.trackStock &&
          p.type === 'producto' &&
          getProductTotalStock(p, activeBranchName as BranchName) <= getProductMinStock(p, activeBranchName as BranchName)
      );
      if (lowStock.length > 0) {
        list.push({
          id: 'low-stock-real',
          severity: 'urgente',
          icon: Flame,
          title: `${lowStock.length} producto(s) en stock mínimo en ${activeBranchName}`,
          detail: `Revisa: ${lowStock.slice(0, 3).map((p) => p.name).join(', ')}.`,
          impact: 0,
          impactLabel: 'evita quiebre de stock',
          action: 'Nueva Compra',
          done: 'Compra iniciada',
        });
      }
    }
    if (receivableTotal > 0) {
      list.push({
        id: 'debt-real',
        severity: 'urgente',
        icon: Banknote,
        title: `Tienes ${mxn(receivableTotal, 2)} pendientes por cobrar`,
        detail: 'Consulta el módulo de Cobranza para registrar abonos o enviar recordatorios por WhatsApp.',
        impact: receivableTotal,
        impactLabel: 'por cobrar',
        action: 'Recordar por WhatsApp',
        done: 'Cobranza revisada',
      });
    }
    if (pendingDeliveries.length > 0) {
      list.push({
        id: 'deliveries-real',
        severity: 'oportunidad',
        icon: Truck,
        title: `${pendingDeliveries.length} pedido(s) pendientes de entrega`,
        detail: 'Marca los pedidos como entregados para descontar inventario automáticamente.',
        impact: round2(pendingDeliveries.reduce((a, s) => a + s.total, 0)),
        impactLabel: 'en pedidos activos',
        action: 'Gestionar Pedidos',
        done: 'Pedidos revisados',
      });
    }
    const uninvoicedSales = sales.filter((s) => !s.invoiceId && s.paymentStatus === 'pagada');
    if (uninvoicedSales.length > 0 && invoices.length === 0) {
      list.push({
        id: 'global-real',
        severity: 'fiscal',
        icon: Receipt,
        title: `${uninvoicedSales.length} venta(s) listas para factura global`,
        detail: 'Emite tu CFDI 4.0 individual o global cuando lo necesites.',
        impact: 0,
        impactLabel: 'cumplimiento SAT',
        action: 'Timbrar ahora',
        done: 'Facturación abierta',
      });
    }
    return list;
  }, [isAuthenticated, products, activeBranchName, receivableTotal, pendingDeliveries, sales, invoices.length]);

  const userName = activeCashierName.split(' ')[0];
  const today = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

  const margin = pulse.sales > 0 ? (pulse.profit / pulse.sales) * 100 : 0;
  const goalPct = pulse.goal > 0 ? Math.min(100, Math.round((pulse.sales / pulse.goal) * 100)) : 0;
  const maxBar = Math.max(1, ...pulse.bars, ...pulse.ghost);
  const willHitGoal = pulse.projection >= pulse.goal;

  const openInsights = activeInsights.filter((i) => !resolved.includes(i.id));
  const moneyAtStake = openInsights.reduce((sum, i) => sum + i.impact, 0);

  const completed = tasks.filter((t) => t.done).length;
  const setupPct = tasks.length ? Math.round((completed / tasks.length) * 100) : 100;
  const showSetup = tasks.length > 0 && completed < tasks.length;

  const ringR = 34;
  const ringC = 2 * Math.PI * ringR;

  return (
    <div className="space-y-6">
      {/* ---------------- Encabezado ---------------- */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-carbon-500 capitalize">{today}</p>
          <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-carbon-950 tracking-tight mt-0.5">
            {greeting()}, {userName}.
          </h1>
          <p className="text-sm text-carbon-500 mt-0.5">
            Puntual Radar detectó{' '}
            <strong className="text-carbon-900">{openInsights.length} cosas que atender</strong>
            {moneyAtStake > 0 && (
              <>
                {' '}con <strong className="text-emerald-700">{mxn(moneyAtStake)} en juego</strong>
              </>
            )}
            .
          </p>
        </div>

        <div className="inline-flex p-1 rounded-full bg-white border border-carbon-200 shadow-2xs self-start lg:self-auto">
          {(
            [
              ['hoy', 'Hoy'],
              ['7d', '7 días'],
              ['30d', '30 días'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                range === key ? 'bg-carbon-950 text-white' : 'text-carbon-500 hover:text-carbon-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Atajos de teclado: acciones frecuentes sin tarjetas gigantes */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {shortcuts.map((s) => {
          const Icon = s.icon;
          return (
            <button
              key={s.label}
              type="button"
              onClick={() => onQuickAction(s.label)}
              className="group shrink-0 inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-full bg-white border border-carbon-200 hover:border-carbon-950 text-xs font-semibold text-carbon-700 hover:text-carbon-950 transition-colors cursor-pointer"
            >
              <Icon className="h-3.5 w-3.5 text-carbon-400 group-hover:text-emerald-600" />
              {s.label}
              <kbd className="text-[10px] font-mono text-carbon-400 bg-carbon-100 rounded-full px-1.5 py-0.5">{s.key}</kbd>
            </button>
          );
        })}
      </div>

      {/* ---------------- Fila 1: Pulso + Caja en vivo ---------------- */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Pulso del negocio */}
        <section className="xl:col-span-8 rounded-3xl carbon-surface ring-1 ring-white/[0.06] shadow-[0_24px_48px_-24px_rgba(11,11,12,0.55)] text-white p-5 sm:p-6 relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-emerald-500/20 blur-3xl"
          />
          <div className="relative flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-carbon-400">Ventas</p>
              <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
                <span className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight tabular-nums">
                  {mxn(pulse.sales)}
                </span>
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-300 bg-emerald-400/10 px-2 py-0.5 rounded-full">
                  <ArrowUpRight className="h-3 w-3" />
                  {pulse.delta}% <span className="font-medium text-emerald-300/70 ml-1">{pulse.compareLabel}</span>
                </span>
              </div>

              {/* KPI propios: la ganancia real es el diferenciador */}
              <div className="mt-5 grid grid-cols-3 gap-3 max-w-md">
                <div className="rounded-2xl bg-emerald-400/10 ring-1 ring-emerald-400/25 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> Ganancia real
                  </p>
                  <p className="font-display text-lg font-extrabold tabular-nums mt-1">
                    {canSeeProfit ? mxn(pulse.profit) : '••••'}
                  </p>
                  <p className="text-[10px] text-emerald-200/70 tabular-nums">
                    {canSeeProfit ? `${margin.toFixed(1)}% margen neto` : 'Restringido por rol'}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-carbon-400">Tickets</p>
                  <p className="font-display text-lg font-extrabold tabular-nums mt-1">{pulse.tickets}</p>
                  <p className="text-[10px] text-carbon-500 tabular-nums">
                    {mxn(pulse.tickets > 0 ? pulse.sales / pulse.tickets : 0)} promedio
                  </p>
                </div>
                <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-carbon-400">Hora pico</p>
                  <p className="font-display text-lg font-extrabold mt-1 truncate">{pulse.peak.split(' ')[0]}</p>
                  <p className="text-[10px] text-carbon-500 truncate">{pulse.peak}</p>
                </div>
              </div>
            </div>

            {/* Meta + proyección */}
            <div className="flex md:flex-col items-center md:items-end gap-4 shrink-0">
              <div className="relative h-[88px] w-[88px]">
                <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
                  <circle cx="40" cy="40" r={ringR} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
                  <motion.circle
                    key={range}
                    cx="40"
                    cy="40"
                    r={ringR}
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringC}
                    initial={{ strokeDashoffset: ringC }}
                    animate={{ strokeDashoffset: ringC * (1 - goalPct / 100) }}
                    transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-lg font-extrabold tabular-nums">{goalPct}%</span>
                  <span className="text-[9px] text-carbon-400 uppercase tracking-wider">de meta</span>
                </div>
              </div>
              <div className="md:text-right">
                <p className="text-[10px] uppercase tracking-wider text-carbon-500 flex items-center md:justify-end gap-1">
                  <Target className="h-3 w-3" /> Meta {mxn(pulse.goal)}
                </p>
                <p className="text-xs mt-1">
                  Proyección de cierre{' '}
                  <strong className={willHitGoal ? 'text-emerald-300' : 'text-amber-300'}>{mxn(pulse.projection)}</strong>
                </p>
                <p className="text-[10px] text-carbon-500">
                  {willHitGoal ? 'Vas a superar tu meta' : `Te faltan ${mxn(pulse.goal - pulse.projection)}`}
                </p>
              </div>
            </div>
          </div>

          {/* Gráfica de barras: periodo actual vs. periodo anterior */}
          <div className="relative mt-6">
            <div className="flex items-end gap-1.5 sm:gap-2 h-28">
              {pulse.bars.map((v, i) => (
                <div key={`${range}-${i}`} className="flex-1 h-full flex items-end relative group">
                  <div
                    className="absolute bottom-0 inset-x-0 rounded-md bg-white/[0.06]"
                    style={{ height: `${(pulse.ghost[i] / maxBar) * 100}%` }}
                  />
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${(v / maxBar) * 100}%` }}
                    transition={{ duration: 0.5, delay: i * 0.03 }}
                    className={`relative w-full rounded-md ${
                      v === Math.max(...pulse.bars) ? 'bg-emerald-400' : 'bg-emerald-400/45'
                    }`}
                  />
                  {v > 0 && (
                    <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-white text-carbon-950 text-[10px] font-bold px-1.5 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity tabular-nums">
                      {mxn(v)}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-1.5 sm:gap-2 text-[10px] font-mono text-carbon-500">
              {pulse.labels.map((l) => (
                <span key={l} className="flex-1 text-center">
                  {l}
                </span>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-4 text-[10px] text-carbon-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-emerald-400" /> Periodo actual
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-white/15" /> Periodo anterior
              </span>
            </div>
          </div>
        </section>

        {/* Caja en vivo */}
        <section className="xl:col-span-4 rounded-3xl premium-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-carbon-400">Caja en vivo</p>
              <p className="text-sm font-bold text-carbon-950 mt-0.5">{activeRegisterName} · {activeBranchName}</p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-bold ${
                activeShift ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${activeShift ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`}
              />{' '}
              {activeShift ? 'Abierta' : 'Sin turno'}
            </span>
          </div>

          <div className="mt-5">
            <p className="text-xs text-carbon-500">Efectivo esperado en cajón</p>
            <p className="font-display text-3xl font-extrabold text-carbon-950 tabular-nums mt-0.5">
              {hideExpectedCash ? '••••••' : mxn(liveCashInDrawer, 2)}
            </p>
            {hideExpectedCash && (
              <p className="text-[10px] text-amber-600 font-semibold mt-0.5">
                Oculto por Corte Ciego (Seguridad de Caja)
              </p>
            )}
          </div>

          <div className="mt-4 space-y-2.5">
            {[
              { label: 'Efectivo', value: liveCashIn, pct: Math.round((liveCashIn / liveTotalMethods) * 100), icon: Banknote, color: 'bg-emerald-500' },
              { label: 'Tarjeta', value: liveCardIn, pct: Math.round((liveCardIn / liveTotalMethods) * 100), icon: CreditCard, color: 'bg-carbon-900' },
              { label: 'Transferencia', value: liveTransferIn, pct: Math.round((liveTransferIn / liveTotalMethods) * 100), icon: Smartphone, color: 'bg-sky-500' },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-carbon-600">
                      <Icon className="h-3.5 w-3.5 text-carbon-400" /> {m.label}
                    </span>
                    <span className="font-semibold text-carbon-900 tabular-nums">{mxn(m.value, 2)}</span>
                  </div>
                  <div className="mt-1 h-1 rounded-full bg-carbon-100 overflow-hidden">
                    <div className={`h-full rounded-full ${m.color}`} style={{ width: `${m.pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 pt-4 border-t border-carbon-100 grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-carbon-500">Cajero</p>
              <p className="font-semibold text-carbon-900 truncate">{activeCashierName}</p>
            </div>
            <div>
              <p className="text-carbon-500">Retiros</p>
              <p className="font-semibold text-carbon-900 tabular-nums">{mxn(liveWithdrawals, 2)}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onQuickAction('Corte de Caja')}
            className="mt-auto pt-5 w-full"
          >
            <span className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-carbon-100 hover:bg-carbon-950 hover:text-white text-carbon-900 text-xs font-bold transition-colors cursor-pointer">
              Hacer corte de caja <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </section>
      </div>

      {/* ---------------- Fila 2: Radar + Configuración / Pedidos ---------------- */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Puntual Radar */}
        <section className="xl:col-span-8 rounded-3xl premium-card overflow-hidden">
          <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-carbon-100">
            <div className="flex items-center gap-3">
              <span className="relative h-9 w-9 rounded-xl bg-carbon-950 text-emerald-300 flex items-center justify-center">
                <Radar className="h-4.5 w-4.5" />
                {openInsights.length > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-emerald-500 text-[9px] font-bold text-carbon-950 flex items-center justify-center">
                    {openInsights.length}
                  </span>
                )}
              </span>
              <div>
                <h2 className="text-sm font-bold text-carbon-950">Puntual Radar</h2>
                <p className="text-[11px] text-carbon-500">
                  No solo te mostramos números: te decimos qué hacer y lo hacemos en un clic.
                </p>
              </div>
            </div>
            {moneyAtStake > 0 && (
              <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 px-2.5 py-1 rounded-full tabular-nums">
                {mxn(moneyAtStake)} en juego
              </span>
            )}
          </div>

          <ul className="divide-y divide-carbon-100">
            {activeInsights.length === 0 ? (
              <li className="px-6 py-8 text-center text-xs text-carbon-500">
                Todo está al día en tu negocio. Puntual Radar te avisará en cuanto detecte oportunidades o alertas.
              </li>
            ) : (
              activeInsights.map((ins) => {
              const isDone = resolved.includes(ins.id);
              const sev = severityStyle[ins.severity];
              const Icon = ins.icon;
              return (
                <li key={ins.id} className={`px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition-colors ${isDone ? 'bg-carbon-50/70' : ''}`}>
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <span className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${isDone ? 'bg-emerald-600 text-white' : sev.icon}`}>
                      {isDone ? <Check className="h-4 w-4 stroke-[2.5]" /> : <Icon className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ring-1 ${sev.chip}`}>{sev.label}</span>
                        <p className={`text-[13px] font-semibold ${isDone ? 'text-carbon-400 line-through' : 'text-carbon-950'}`}>{ins.title}</p>
                      </div>
                      <p className="text-xs text-carbon-500 mt-1">{isDone ? ins.done : ins.detail}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 sm:justify-end shrink-0 pl-12 sm:pl-0">
                    <div className="text-right hidden md:block">
                      {ins.impact > 0 ? (
                        <p className="text-xs font-bold text-carbon-900 tabular-nums">+{mxn(ins.impact)}</p>
                      ) : (
                        <p className="text-xs font-bold text-carbon-900">Sin multas</p>
                      )}
                      <p className="text-[10px] text-carbon-400">{ins.impactLabel}</p>
                    </div>
                    {isDone ? (
                      <button
                        type="button"
                        onClick={() => setResolved((r) => r.filter((x) => x !== ins.id))}
                        className="px-3 py-2 rounded-xl text-[11px] font-semibold text-carbon-500 hover:text-carbon-900 cursor-pointer"
                      >
                        Deshacer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setResolved((r) => [...r, ins.id]);
                          onQuickAction(ins.action);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-carbon-950 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {ins.action}
                      </button>
                    )}
                  </div>
                </li>
              );
            })
            )}
          </ul>
        </section>

        <div className="xl:col-span-4 space-y-4">
          {/* Configuración inicial (compacta) */}
          <AnimatePresence>
            {showSetup && (
              <motion.section
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-3xl premium-card p-5"
              >
                <div className="flex items-center gap-3">
                  <div className="relative h-11 w-11 shrink-0">
                    <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
                      <circle cx="22" cy="22" r="18" fill="none" stroke="#f4f4f5" strokeWidth="4" />
                      <circle
                        cx="22"
                        cy="22"
                        r="18"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 18}
                        strokeDashoffset={2 * Math.PI * 18 * (1 - setupPct / 100)}
                        className="transition-all duration-500"
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-carbon-900 tabular-nums">
                      {completed}/{tasks.length}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-carbon-950">Deja tu negocio listo</h3>
                    <p className="text-[11px] text-carbon-500">Menos de 10 minutos en total</p>
                  </div>
                </div>

                <ul className="mt-4 space-y-1">
                  {tasks.map((t) => {
                    const Icon = t.icon;
                    return (
                      <li key={t.id} className="group flex items-center gap-2.5 rounded-xl px-2 py-2 hover:bg-carbon-50">
                        <button
                          type="button"
                          onClick={() => onToggleTask(t.id)}
                          className={`h-5 w-5 shrink-0 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                            t.done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-carbon-300 hover:border-emerald-500'
                          }`}
                          aria-label={t.done ? `Marcar pendiente ${t.title}` : `Completar ${t.title}`}
                        >
                          {t.done && <Check className="h-3 w-3 stroke-[3]" />}
                        </button>
                        <Icon className="h-3.5 w-3.5 text-carbon-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs font-semibold truncate ${t.done ? 'text-carbon-400 line-through' : 'text-carbon-900'}`}>{t.title}</p>
                          <p className="text-[10px] text-carbon-500 truncate">{t.desc}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDismissTask(t.id)}
                          className="p-1 rounded-md text-carbon-300 hover:text-carbon-700 opacity-0 group-hover:opacity-100 cursor-pointer"
                          aria-label={`Ocultar ${t.title}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </motion.section>
            )}
          </AnimatePresence>

          {/* Pedidos y apartados */}
          <section className="rounded-3xl premium-card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-carbon-950 flex items-center gap-2">
                <Truck className="h-4 w-4 text-amber-500" /> Por entregar
              </h3>
              <button
                type="button"
                onClick={() => onQuickAction('Gestionar Pedidos')}
                className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                Ver todos
              </button>
            </div>
            <ul className="mt-3 space-y-2">
              {pendingDeliveries.length === 0 ? (
                <li className="rounded-xl bg-carbon-50 px-3 py-3 text-xs text-carbon-500 text-center">
                  No hay pedidos pendientes de entrega.
                </li>
              ) : (
                pendingDeliveries.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-carbon-50 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-carbon-900 truncate">
                        #{s.number} · {s.customerName}
                      </p>
                      <p className="text-[10px] text-carbon-500">
                        {s.items.reduce((acc, it) => acc + it.quantity, 0)} prod. · {mxn(s.total, 2)} ({s.paymentStatus === 'pagada' ? 'pagado' : 'pendiente'})
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-carbon-500 shrink-0">
                      {formatShortDate(s.date).split(' ').pop()}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </section>
        </div>
      </div>

      {/* ---------------- Fila 3: Productos + Flujo de dinero ---------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-3xl premium-card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-carbon-950">Lo que más deja dinero</h3>
              <p className="text-[11px] text-carbon-500">Ventas y margen real por producto</p>
            </div>
            <button
              type="button"
              onClick={() => onQuickAction('Reporte de Productos')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Reporte <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
          <ul className="mt-4 space-y-3">
            {effectiveTopProducts.length === 0 ? (
              <li className="rounded-xl bg-carbon-50 px-4 py-6 text-center text-xs text-carbon-500">
                Aún no hay ventas registradas. Cuando realices tus primeras ventas verás aquí tus productos más rentables.
              </li>
            ) : (
              effectiveTopProducts.map((p, i) => {
                const maxRev = Math.max(1, ...effectiveTopProducts.map((x) => x.revenue));
                return (
                  <li key={p.name} className="flex items-center gap-3">
                    <span className="w-4 text-[11px] font-mono text-carbon-400 tabular-nums">{i + 1}</span>
                    {p.product && <ProductAvatar product={p.product} size="sm" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-carbon-900 truncate">{p.name}</span>
                        <span className="font-semibold text-carbon-900 tabular-nums shrink-0">{mxn(p.revenue)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-carbon-100 overflow-hidden">
                          <div className="h-full rounded-full bg-carbon-900" style={{ width: `${(p.revenue / maxRev) * 100}%` }} />
                        </div>
                        <span
                          className={`text-[10px] font-bold tabular-nums w-14 text-right ${
                            p.margin < 12 ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {p.margin}% mrg
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </section>

        <section className="rounded-3xl premium-card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-carbon-950">Flujo de dinero</h3>
              <p className="text-[11px] text-carbon-500">Lo que entra y sale en los próximos 30 días</p>
            </div>
            <button
              type="button"
              onClick={() => onQuickAction('Finanzas')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              Finanzas <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-emerald-50/70 ring-1 ring-emerald-100 p-4">
              <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                <ArrowDownRight className="h-3.5 w-3.5" /> Por cobrar
              </p>
              <p className="font-display text-2xl font-extrabold text-carbon-950 tabular-nums mt-1">{mxn(receivableTotal, 2)}</p>
              <p className="text-[10px] text-rose-600 font-semibold mt-0.5 tabular-nums">
                {overdueReceivable > 0 ? `${mxn(overdueReceivable, 2)} vencido` : 'Sin saldo vencido'}
              </p>
            </div>
            <div className="rounded-2xl bg-carbon-50 ring-1 ring-carbon-200/70 p-4">
              <p className="text-[11px] font-semibold text-carbon-700 flex items-center gap-1">
                <ArrowUpRight className="h-3.5 w-3.5" /> Por pagar
              </p>
              <p className="font-display text-2xl font-extrabold text-carbon-950 tabular-nums mt-1">{mxn(payableTotal, 2)}</p>
              <p className="text-[10px] text-carbon-500 mt-0.5">
                Proveedores · {payablePurchases.length} {payablePurchases.length === 1 ? 'cuenta' : 'cuentas'}
              </p>
            </div>
          </div>

          {/* Línea de tiempo de vencimientos */}
          <div className="mt-5">
            <div className="flex h-2.5 rounded-full overflow-hidden bg-carbon-100">
              {agingBuckets.hasData ? (
                <>
                  <div className="bg-rose-500" style={{ width: `${agingBuckets.overduePct}%` }} title={`Vencido (${agingBuckets.overduePct}%)`} />
                  <div className="bg-emerald-500" style={{ width: `${agingBuckets.d0_7Pct}%` }} title={`0–7 días (${agingBuckets.d0_7Pct}%)`} />
                  <div className="bg-emerald-300" style={{ width: `${agingBuckets.d8_30Pct}%` }} title={`8–30 días (${agingBuckets.d8_30Pct}%)`} />
                  <div className="bg-carbon-300" style={{ width: `${agingBuckets.over30Pct}%` }} title={`+30 días (${agingBuckets.over30Pct}%)`} />
                </>
              ) : (
                <div className="bg-emerald-200 w-full" title="Sin cartera pendiente" />
              )}
            </div>
            <div className="mt-2 grid grid-cols-4 text-[10px] text-carbon-500">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" />Vencido</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />0–7 d</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />8–30 d</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-carbon-300" />+30 d</span>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-carbon-100 flex items-center justify-between">
            <span className="text-xs text-carbon-500">Saldo neto proyectado</span>
            <span className={`text-sm font-extrabold tabular-nums ${netProjectedCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              {netProjectedCashflow >= 0 ? `+${mxn(netProjectedCashflow, 2)}` : mxn(netProjectedCashflow, 2)}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
