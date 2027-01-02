import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Gift,
  History,
  MessageCircle,
  MoreHorizontal,
  Percent,
  Plus,
  Search,
  Send,
  Share2,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  CURRENT_USER,
  downloadCsv,
  formatMXN,
  formatShortDate,
  getProductPublicPrice,
  getProductTotalStock,
  openPrintableDocument,
  round2,
  useInventory,
  type BranchName,
} from '../../data/inventoryStore';
import {
  getCustomerFullName,
  useBusiness,
  type Promotion,
  type PromotionType,
  type SaleItem,
} from '../../data/businessStore';
import { posSellers } from '../../data/posData';
import { useAuth } from '../../data/authStore';
import { usePreferences, useTenantBranches } from '../../data/preferencesStore';
import { ConfirmModal, ProductAvatar, ProductSearchDropdown, ResponsiveModal } from '../inventory/ui';
import { CustomerFormModal } from './CustomerFormModal';
import { SaleDetailView } from './SaleDetailView';

export type SalesHubTab = 'ventas' | 'cotizaciones' | 'promociones';

/* ------------------------------------------------------------------ */
/* Sub-módulo 1: Ventas y Pedidos (Página 16)                          */
/* ------------------------------------------------------------------ */

function SalesListSection({
  initialQuery = '',
  initialFilterTab = 'todas',
  initialSaleId,
  onNotify,
  onOpenPos,
  onOpenInvoiceForSale,
}: {
  initialQuery?: string;
  initialFilterTab?: 'todas' | 'pendientes' | 'no_entregadas';
  initialSaleId?: string;
  onNotify: (msg: string) => void;
  onOpenPos: (mode: 'venta' | 'pedido') => void;
  onOpenInvoiceForSale: (saleId: string) => void;
}) {
  const { organizationId } = useAuth();
  const { sales, markSaleDelivered, hasMoreSales, loadingMoreSales, loadMoreSales } = useBusiness();
  const { branchList } = useTenantBranches();
  const { applySaleStockMovement } = useInventory();
  const { hasPermission, productPrefs, activeUser } = usePreferences();
  const canCollectOrDeliver = hasPermission('ventas.pasadas.cobros_entregas');
  const actorLabel = activeUser ? `${activeUser.firstName} ${activeUser.lastName}`.trim() : CURRENT_USER;
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(initialSaleId ?? null);
  const [tab, setTab] = useState<'todas' | 'pendientes' | 'no_entregadas'>(initialFilterTab);
  const [query, setQuery] = useState(initialQuery);
  const [branch, setBranch] = useState<'all' | BranchName>('all');
  const [sort, setSort] = useState<'recent' | 'oldest' | 'total_desc'>('recent');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);

  useEffect(() => {
    if (initialSaleId) setSelectedSaleId(initialSaleId);
  }, [initialSaleId]);

  const selectedSale = selectedSaleId ? sales.find((s) => s.id === selectedSaleId) ?? null : null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = sales.filter((s) => {
      if (branch !== 'all' && s.branch !== branch) return false;
      if (tab === 'pendientes' && s.paymentStatus === 'pagada') return false;
      if (tab === 'no_entregadas' && s.deliveryStatus === 'entregada') return false;
      if (
        q &&
        !`#${s.number}`.includes(q) &&
        !(s.folio || '').toLowerCase().includes(q) &&
        !s.customerName.toLowerCase().includes(q) &&
        !(s.seller || '').toLowerCase().includes(q) &&
        !s.items.some((i) => i.productName.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sort === 'total_desc') return b.total - a.total;
      return sort === 'recent'
        ? new Date(b.date).getTime() - new Date(a.date).getTime()
        : new Date(a.date).getTime() - new Date(b.date).getTime();
    });
  }, [sales, tab, query, branch, sort]);

  if (selectedSale) {
    return (
      <SaleDetailView
        key={selectedSale.id}
        sale={selectedSale}
        onBack={() => setSelectedSaleId(null)}
        onNotify={onNotify}
        onOpenInvoiceForSale={onOpenInvoiceForSale}
        onDuplicatedSale={(newId) => setSelectedSaleId(newId)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'pendientes', label: 'Pagos Pendientes' },
              { id: 'no_entregadas', label: 'No Entregadas' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id ? 'bg-carbon-950 text-white' : 'bg-white border border-carbon-200 text-carbon-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              downloadCsv(
                `puntualpos-ventas-${new Date().toISOString().slice(0, 10)}.csv`,
                ['Venta', 'Sucursal', 'Fecha', 'Cliente', 'Pago', 'Total', 'Deuda', 'Entrega', 'Canal'],
                filtered.map((s) => [
                  `#${s.number}`,
                  s.branch,
                  formatShortDate(s.date),
                  s.customerName,
                  s.paymentStatus,
                  s.total,
                  round2(Math.max(0, s.total - s.paidAmount)),
                  s.deliveryStatus,
                  s.channel,
                ])
              );
              onNotify(`Se exportaron ${filtered.length} ventas.`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Descargar Ventas
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Crear <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {createMenuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setCreateMenuOpen(false)} />
                <div className="absolute right-0 mt-2 w-72 z-30 rounded-2xl bg-white shadow-2xl ring-1 ring-carbon-950/10 p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onOpenPos('venta');
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <Calculator className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nueva Venta</span>
                      <span className="block text-[11px] text-carbon-500">
                        Registra una venta cobrando o asignando crédito en POS
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      onOpenPos('pedido');
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <Truck className="h-4 w-4 text-sky-600 mt-0.5 shrink-0" />
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nuevo Pedido</span>
                      <span className="block text-[11px] text-carbon-500">
                        Crea un pedido para envío o retiro posterior en POS
                      </span>
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por productos, vendedor o cliente…"
            className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex items-center">
            <Building2 className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
            <select
              value={branch}
              onChange={(e) => setBranch(e.target.value as 'all' | BranchName)}
              className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold text-carbon-700"
            >
              <option value="all">Todas las Sucursales</option>
              {branchList.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div className="relative flex items-center">
            <ArrowUpDown className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold text-carbon-700"
            >
              <option value="recent">Más recientes</option>
              <option value="oldest">Más antiguas</option>
              <option value="total_desc">Mayor importe</option>
            </select>
          </div>
        </div>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Venta</th>
                <th className="text-left px-3 py-3 font-semibold">Sucursal</th>
                <th className="text-left px-3 py-3 font-semibold">Fecha</th>
                <th className="text-left px-3 py-3 font-semibold">Cliente</th>
                <th className="text-left px-3 py-3 font-semibold">Pago</th>
                <th className="text-right px-3 py-3 font-semibold">Total</th>
                <th className="text-right px-3 py-3 font-semibold">Deuda</th>
                <th className="text-left px-3 py-3 font-semibold">Productos</th>
                <th className="text-left px-3 py-3 font-semibold">Cajero</th>
                <th className="text-left px-3 py-3 font-semibold">Vendedor</th>
                <th className="text-right px-4 py-3 font-semibold">Factura</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {filtered.map((s) => {
                const debt = round2(Math.max(0, s.total - s.paidAmount));
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedSaleId(s.id)}
                    className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 font-bold text-sky-600 hover:underline">
                      #{s.number}
                    </td>
                    <td className="px-3 py-3 text-carbon-600">{s.branch}</td>
                    <td className="px-3 py-3 text-carbon-500 whitespace-nowrap">{formatShortDate(s.date)}</td>
                    <td className="px-3 py-3 font-semibold text-carbon-900">
                      {s.customerName === 'Público en General' ? (
                        <span className="text-carbon-400 font-normal">Público en General</span>
                      ) : (
                        <span className="text-sky-700">{s.customerName}</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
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
                    </td>
                    <td className="px-3 py-3 text-right font-extrabold tabular-nums">{formatMXN(s.total)}</td>
                    <td className="px-3 py-3 text-right font-bold tabular-nums text-rose-600">
                      {debt > 0 ? formatMXN(debt) : ''}
                    </td>
                    <td className="px-3 py-3">
                      {s.deliveryStatus === 'entregada' ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          Entregados
                        </span>
                      ) : canCollectOrDeliver ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            markSaleDelivered(s.id, true);
                            applySaleStockMovement(
                              s.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
                              s.branch,
                              `Entrega de Pedido #${s.number}`,
                              'deduct',
                              actorLabel,
                              Boolean(organizationId),
                              productPrefs.allowNegativeStock
                            );
                            onNotify(`Pedido #${s.number} marcado como entregado y descontado de inventario.`);
                          }}
                          className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 hover:bg-emerald-100 hover:text-emerald-800 text-[10px] font-bold cursor-pointer"
                          title="Clic para marcar como entregado"
                        >
                          No Entregados
                        </button>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold">
                          No Entregados
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-carbon-600 whitespace-nowrap">{s.cashier}</td>
                    <td className="px-3 py-3 text-carbon-500 whitespace-nowrap">{s.seller || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInvoiceForSale(s.id);
                        }}
                        className="text-xs font-bold text-sky-700 hover:underline cursor-pointer"
                      >
                        {s.invoiceId ? 'Ver factura' : 'Facturar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {hasMoreSales && (
          <div className="p-3 border-t border-carbon-100 text-center">
            <button
              type="button"
              disabled={loadingMoreSales}
              onClick={() => void loadMoreSales()}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-bold text-carbon-700 disabled:opacity-50 cursor-pointer"
            >
              {loadingMoreSales ? 'Cargando ventas anteriores…' : 'Cargar ventas anteriores'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-módulo 2: Cotizaciones (Páginas 12, 17–18)                      */
/* ------------------------------------------------------------------ */

function QuotesSection({
  initialCreateForCustomerId,
  onNotify,
}: {
  initialCreateForCustomerId?: string;
  onNotify: (msg: string) => void;
}) {
  const { products, applySaleStockMovement } = useInventory();
  const { customers, quotes, addQuote, updateQuote, addQuoteComment, convertQuoteToSale, deleteQuote } = useBusiness();
  const { general, quotesConfig, customerPrefs, allSellers, activeBranchName, consumeNextSaleFolio, resolvedActiveRegisterName } = usePreferences();
  const branchFilteredSellers = allSellers.filter(
    (s) => s.assignedBranches.length === 0 || s.assignedBranches.includes(activeBranchName)
  );
  const sellerNames = branchFilteredSellers.length > 0 ? branchFilteredSellers.map((s) => s.name) : posSellers;

  const computeDefaultValidUntil = () => {
    const daysMap: Record<string, number> = {
      '1d': 1,
      '3d': 3,
      '7d': 7,
      '15d': 15,
      '30d': 30,
      custom: quotesConfig.customValidityDays || 7,
    };
    const d = daysMap[quotesConfig.defaultValidity];
    if (!d) return '';
    return new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  };

  const [view, setView] = useState<'list' | 'create' | 'detail'>(initialCreateForCustomerId ? 'create' : 'list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'todas' | 'abierta' | 'vendida'>('todas');
  const [query, setQuery] = useState('');

  // Create form state
  const { organizationId: quoteOrgId } = useAuth();
  const { branchList, defaultBranch } = useTenantBranches();
  const [branch, setBranch] = useState<BranchName>(defaultBranch);
  const [customerId, setCustomerId] = useState(initialCreateForCustomerId || '');
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(() => computeDefaultValidUntil());
  const [seller, setSeller] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [additionalNote, setAdditionalNote] = useState(() => quotesConfig.defaultNote || '');
  const [prodSearch, setProdSearch] = useState('');
  const [items, setItems] = useState<SaleItem[]>([]);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);

  // Detail state
  const [comment, setComment] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  const selected = quotes.find((q) => q.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotes.filter((qt) => {
      if (tab !== 'todas' && qt.status !== tab) return false;
      if (
        q &&
        !`#${qt.number}`.includes(q) &&
        !(qt.customerName || '').toLowerCase().includes(q) &&
        !qt.items.some((i) => i.productName.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [quotes, tab, query]);

  if (view === 'create') {
    const total = round2(items.reduce((s, it) => s + it.unitPrice * it.quantity, 0));
    const hits = products.filter(
      (p) =>
        !prodSearch.trim() ||
        p.name.toLowerCase().includes(prodSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(prodSearch.toLowerCase())
    );

    const handleCreate = () => {
      if (items.length === 0) return;
      const cust = customers.find((c) => c.id === customerId);
      const created = addQuote({
        branch,
        createdAt: new Date().toISOString(),
        validFrom,
        validUntil: validUntil || undefined,
        createdBy: CURRENT_USER,
        seller: seller || undefined,
        customerId: cust?.id,
        customerName: cust ? getCustomerFullName(cust) : undefined,
        deliveryAddress: deliveryAddress.trim() || undefined,
        additionalNote: additionalNote.trim() || undefined,
        status: 'abierta',
        items,
        subtotal: total,
        discount: 0,
        total,
      });
      setItems([]);
      setSelectedId(created.id);
      setView('detail');
      onNotify(`Cotización #${created.number} creada con éxito.`);
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Crear Cotización</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 premium-card rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-carbon-950">Productos</h3>
            <ProductSearchDropdown
              value={prodSearch}
              onChange={setProdSearch}
              items={hits}
              maxItems={6}
              onSelect={(p) => {
                setItems((prev) => {
                  const ex = prev.find((x) => x.productId === p.id);
                  if (ex) return prev.map((x) => (x.productId === p.id ? { ...x, quantity: x.quantity + 1 } : x));
                  return [
                    ...prev,
                    {
                      productId: p.id,
                      productName: p.name,
                      quantity: 1,
                      unitPrice: getProductPublicPrice(p),
                      unitCost: p.cost,
                    },
                  ];
                });
              }}
            />

            {items.length > 0 && (
              <div className="divide-y divide-carbon-100 border border-carbon-200/70 rounded-xl">
                {items.map((it) => {
                  const prod = products.find((p) => p.id === it.productId);
                  const availStock = prod && prod.trackStock && prod.type === 'producto' ? getProductTotalStock(prod, branch) : null;
                  const lowStockWarn = quotesConfig.alertLowStock && availStock !== null && it.quantity > availStock;
                  return (
                    <div key={it.productId} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {prod && <ProductAvatar product={prod} size="sm" />}
                        <div className="min-w-0">
                          <span className="font-bold text-carbon-950 truncate block">{it.productName}</span>
                          {lowStockWarn && (
                            <span className="text-[10px] font-semibold text-amber-700">
                              Stock insuficiente en {branch}: disponible {availStock}
                            </span>
                          )}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.productId === it.productId ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x
                            )
                          )
                        }
                        className="w-16 rounded-lg border border-carbon-200 px-2 py-1 text-center font-bold tabular-nums"
                      />
                      <span className="font-extrabold tabular-nums w-20 text-right">
                        {formatMXN(it.unitPrice * it.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.productId !== it.productId))}
                        className="text-carbon-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-between text-sm font-extrabold text-carbon-950 pt-3 border-t border-carbon-100">
              <span>Total a pagar</span>
              <span className="tabular-nums">{formatMXN(total)}</span>
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-3.5 h-fit text-xs">
            <div>
              <label className="block font-bold text-carbon-800 mb-1">Sucursal de Origen</label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value as BranchName)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-carbon-800">Cliente</label>
                <button
                  type="button"
                  onClick={() => setNewCustomerOpen(true)}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  + Nuevo Cliente
                </button>
              </div>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
              >
                <option value="">Selecciona un cliente</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{getCustomerFullName(c)}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-carbon-800 mb-1">Válida Desde</label>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-carbon-800 mb-1">Válida Hasta</label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 px-2.5 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold text-carbon-800 mb-1">Vendedor</label>
              <select
                value={seller}
                onChange={(e) => setSeller(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
              >
                <option value="">Selecciona un vendedor</option>
                {sellerNames.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-carbon-800 mb-1">Dirección de Entrega</label>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Sin Asignar"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-carbon-800 mb-1">Nota Adicional</label>
              <textarea
                rows={2}
                value={additionalNote}
                onChange={(e) => setAdditionalNote(e.target.value)}
                placeholder="Condiciones de entrega o vigencia"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2"
              />
            </div>
          </div>
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={handleCreate}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Crear Cotización
          </button>
        </div>

        <CustomerFormModal
          open={newCustomerOpen}
          onClose={() => setNewCustomerOpen(false)}
          onSaved={(c) => setCustomerId(c.id)}
        />
      </div>
    );
  }

  if (view === 'detail' && selected) {
    const printQuote = () => {
      const rows = selected.items
        .map((i) => `<tr><td>${i.productName}</td><td class="num">${i.quantity}</td><td class="num">${formatMXN(i.unitPrice * i.quantity)}</td></tr>`)
        .join('');
      let baseNet = 0;
      let ivaAmt = 0;
      for (const it of selected.items) {
        const lineTotal = it.unitPrice * it.quantity;
        const prod = products.find((p) => p.id === it.productId);
        const ivaPct = prod && prod.chargeTaxes && prod.iva !== 'exempt' ? Number(prod.iva || 0) : 0;
        const net = ivaPct > 0 ? lineTotal / (1 + ivaPct / 100) : lineTotal;
        baseNet += net;
        ivaAmt += lineTotal - net;
      }
      baseNet = round2(baseNet);
      ivaAmt = round2(ivaAmt);
      const noteHtml =
        selected.additionalNote || quotesConfig.defaultNote
          ? `<p style="margin-top:12px;font-size:12px;color:#52525b;"><strong>Nota:</strong> ${selected.additionalNote || quotesConfig.defaultNote}</p>`
          : '';
      const portalTargetUrl = selected.customerId
        ? `${window.location.origin}/portal/${selected.customerId}`
        : `${window.location.origin}/tienda`;
      const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=4&data=${encodeURIComponent(portalTargetUrl)}`;
      const qrHtml = customerPrefs.showPortalQrInPdfs
        ? `<div style="margin-top:16px;padding:12px;border:1px dashed #d4d4d8;border-radius:10px;text-align:center;font-size:11px;display:flex;align-items:center;justify-content:center;gap:14px;">
             <img src="${qrImgUrl}" alt="QR Portal de Clientes" width="88" height="88" style="border-radius:6px;border:1px solid #e4e4e7;" />
             <div style="text-align:left;">
               <strong style="display:block;font-size:12px;color:#18181b;">Portal de Clientes · ${general.businessName}</strong>
               <span style="color:#52525b;">Escanea el código QR para consultar tus cotizaciones, compras y facturas.</span><br/>
               <span style="font-family:monospace;font-size:10px;color:#3f3f46;">${portalTargetUrl}</span>
             </div>
           </div>`
        : '';
      openPrintableDocument(
        `Cotización #${selected.number} · ${general.businessName}`,
        `<p><strong>Empresa:</strong> ${general.businessName} · <strong>Sucursal:</strong> ${selected.branch}</p>
         <p><strong>Cliente:</strong> ${selected.customerName || 'Sin asignar'}${selected.validUntil ? ` · <strong>Vigente hasta:</strong> ${selected.validUntil}` : ''}</p>
         <table><thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Subtotal</th></tr></thead><tbody>${rows}</tbody></table>
         <div class="totals">
           ${quotesConfig.breakdownTaxes ? `<div><span>Subtotal (antes de impuestos)</span><span>${formatMXN(baseNet)}</span></div><div><span>Impuestos (IVA)</span><span>${formatMXN(ivaAmt)}</span></div>` : ''}
           <div class="grand"><span>Total</span><span>${formatMXN(selected.total)}</span></div>
         </div>
         ${noteHtml}
         ${qrHtml}`
      );
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">Cotización #{selected.number}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShareOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" /> Compartir <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {shareOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setShareOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-44 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 text-xs space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShareOpen(false);
                        printQuote();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> Descargar PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShareOpen(false);
                        const cust = selected.customerId ? customers.find((c) => c.id === selected.customerId) : undefined;
                        const phone = (cust?.phone || '').replace(/\D/g, '');
                        window.open(
                          `https://wa.me/${phone}?text=${encodeURIComponent(`Hola${selected.customerName ? ` ${selected.customerName}` : ''}, te compartimos tu Cotización #${selected.number} de ${general.businessName} por ${formatMXN(selected.total)}.`)}`,
                          '_blank'
                        );
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Enviar WhatsApp
                    </button>
                  </div>
                </>
              )}
            </div>

            {selected.status === 'abierta' && (
              <button
                type="button"
                onClick={() => {
                  const sale = convertQuoteToSale(selected.id, consumeNextSaleFolio(selected.branch), resolvedActiveRegisterName);
                  if (sale) {
                    applySaleStockMovement(
                      sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
                      sale.branch,
                      `Venta #${sale.number} (desde Cotización #${selected.number})`,
                      'deduct',
                      CURRENT_USER,
                      Boolean(quoteOrgId)
                    );
                    onNotify(`¡Cotización #${selected.number} convertida en Venta #${sale.number} y descontada de stock!`);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Convertir en Venta
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                deleteQuote(selected.id);
                setSelectedId(null);
                setView('list');
                onNotify(`Cotización #${selected.number} eliminada.`);
              }}
              className="p-2 rounded-xl border border-carbon-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="Eliminar cotización"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <div className="premium-card rounded-2xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-5 py-3 font-semibold">Producto</th>
                    <th className="text-right px-4 py-3 font-semibold">Cantidad</th>
                    <th className="text-right px-5 py-3 font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {selected.items.map((it) => {
                    const p = products.find((x) => x.id === it.productId);
                    return (
                      <tr key={it.productId}>
                        <td className="px-5 py-3 flex items-center gap-2.5 font-bold text-carbon-950">
                          {p && <ProductAvatar product={p} size="sm" />}
                          <div>
                            <p>{it.productName}</p>
                            <p className="text-[11px] font-normal text-carbon-500">{formatMXN(it.unitPrice)}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{it.quantity}</td>
                        <td className="px-5 py-3 text-right font-extrabold tabular-nums">
                          {formatMXN(it.unitPrice * it.quantity)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="p-5 bg-carbon-50/70 border-t border-carbon-100 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-carbon-500">Subtotal</span>
                  <span className="font-semibold tabular-nums">{formatMXN(selected.subtotal)}</span>
                </div>
                <div className="flex justify-between text-sm font-extrabold text-carbon-950 pt-1">
                  <span>Total</span>
                  <span className="tabular-nums">{formatMXN(selected.total)}</span>
                </div>
              </div>
            </div>

            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-carbon-950">
                <History className="h-4 w-4 text-carbon-500" /> Historial
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!comment.trim()) return;
                  addQuoteComment(selected.id, comment);
                  setComment('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Añadir un comentario…"
                  className="flex-1 rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
              <div className="space-y-3 pl-3 border-l-2 border-carbon-100 ml-2">
                {selected.history.map((h) => (
                  <div key={h.id} className="relative pl-4 text-xs">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-white" />
                    <div className="flex justify-between gap-2">
                      <p className="font-bold text-carbon-900">{h.action}</p>
                      <span className="text-[11px] text-carbon-400">{formatShortDate(h.date)}</span>
                    </div>
                    <p className="text-[11px] text-carbon-500">{h.user} en {h.branch}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 divide-y divide-carbon-100 text-xs space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <span className="font-bold text-carbon-900">Estado</span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                  selected.status === 'vendida' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
                }`}
              >
                {selected.status}
              </span>
            </div>
            <div className="pt-3">
              <p className="font-bold text-carbon-900">Sucursal de Origen</p>
              <p className="text-carbon-600 mt-0.5">{selected.branch}</p>
            </div>
            <div className="pt-3">
              <p className="font-bold text-carbon-900">Cliente</p>
              {selected.customerName ? (
                <p className="text-emerald-700 font-semibold mt-0.5">{selected.customerName}</p>
              ) : (
                <select
                  value=""
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value);
                    if (c) updateQuote(selected.id, { customerId: c.id, customerName: getCustomerFullName(c) });
                  }}
                  className="mt-1 w-full rounded-lg border border-carbon-200 px-2 py-1.5 text-xs"
                >
                  <option value="">Asignar Cliente…</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{getCustomerFullName(c)}</option>
                  ))}
                </select>
              )}
            </div>
            <div className="pt-3">
              <p className="font-bold text-carbon-900">Válida Desde</p>
              <p className="text-carbon-600 mt-0.5">{selected.validFrom}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'abierta', label: `Abiertas (${quotes.filter((q) => q.status === 'abierta').length})` },
              { id: 'vendida', label: 'Vendidas' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id ? 'bg-carbon-950 text-white' : 'bg-white border border-carbon-200 text-carbon-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setView('create')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Crear Cotización
        </button>
      </div>

      <div className="premium-card rounded-2xl p-3">
        <div className="relative">
          <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por número de cotización, cliente, vendedor o productos…"
            className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Cotización</th>
                <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                <th className="text-left px-4 py-3 font-semibold">Creada Por</th>
                <th className="text-left px-4 py-3 font-semibold">Cliente</th>
                <th className="text-left px-4 py-3 font-semibold">Estado</th>
                <th className="text-right px-5 py-3 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {filtered.map((q) => (
                <tr
                  key={q.id}
                  onClick={() => {
                    setSelectedId(q.id);
                    setView('detail');
                  }}
                  className="hover:bg-carbon-50 cursor-pointer"
                >
                  <td className="px-4 py-3 font-bold text-emerald-700">#{q.number}</td>
                  <td className="px-4 py-3 text-carbon-600">{formatShortDate(q.createdAt)}</td>
                  <td className="px-4 py-3 text-carbon-600">{q.createdBy}</td>
                  <td className="px-4 py-3 font-semibold text-sky-700">{q.customerName || '—'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                        q.status === 'vendida' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
                      }`}
                    >
                      {q.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-extrabold tabular-nums">{formatMXN(q.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-módulo 3: Promociones (Páginas 18–25)                           */
/* ------------------------------------------------------------------ */

const PROMO_TYPE_LABELS: Record<PromotionType, string> = {
  product_discount: 'Descuento en productos',
  order_discount: 'Descuento en el total del pedido',
  bxgy_simple: '2x1, 3x2 o similares',
  advanced: 'Promoción avanzada',
};

function PromotionsSection({ onNotify }: { onNotify: (msg: string) => void }) {
  const { products, categories, brands } = useInventory();
  const { promotions, addPromotion, finishPromotion, deletePromotion } = useBusiness();
  const { priceListsPrefs } = usePreferences();

  const [view, setView] = useState<'list' | 'create'>('list');
  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [promoType, setPromoType] = useState<PromotionType>('product_discount');
  const [tab, setTab] = useState<'todas' | 'activa' | 'programada' | 'finalizada'>('todas');
  const [query, setQuery] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [finishTarget, setFinishTarget] = useState<Promotion | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Promotion | null>(null);

  // Create form state
  const [title, setTitle] = useState('');
  const [applyMode, setApplyMode] = useState<'automatico' | 'manual'>('automatico');
  const [discountKind, setDiscountKind] = useState<'percent' | 'amount'>('percent');
  const [discountValue, setDiscountValue] = useState('15');
  const [minOrder, setMinOrder] = useState('');
  const [bundleRule, setBundleRule] = useState<'2x1' | '3x2' | '4x3'>('2x1');
  const [appliesTo, setAppliesTo] = useState<'categories' | 'brands' | 'products'>('products');
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [buyQty, setBuyQty] = useState('2');
  const [getQty, setGetQty] = useState('1');
  const [limitDates, setLimitDates] = useState(true);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [limitClients, setLimitClients] = useState(false);
  const [clientScope, setClientScope] = useState<'registered' | 'specific'>('registered');
  const { branchList, defaultBranch } = useTenantBranches();
  const [limitBranches, setLimitBranches] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState<BranchName>(defaultBranch);
  const [limitPriceLists, setLimitPriceLists] = useState(false);
  const [limitWeekdays, setLimitWeekdays] = useState(false);
  const [weekdays, setWeekdays] = useState<string[]>(['Lun', 'Mar', 'Mié', 'Jue', 'Vie']);

  const openCreator = (t: PromotionType) => {
    setPromoType(t);
    setTitle('');
    setTargetIds([]);
    setTypePickerOpen(false);
    setView('create');
  };

  if (view === 'create') {
    const toggleTarget = (id: string) =>
      setTargetIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

    const handleSave = () => {
      if (!title.trim()) return;
      const todayIso = new Date().toISOString().slice(0, 10);
      const computedStatus = limitDates && startDate && startDate > todayIso ? 'programada' : 'activa';
      addPromotion({
        title: title.trim(),
        type: promoType,
        applyMode,
        status: computedStatus,
        discountKind,
        discountValue: Number(discountValue) || 0,
        minOrderAmount: minOrder ? Number(minOrder) : undefined,
        bundleRule,
        buyQty: Number(buyQty) || 2,
        getQty: Number(getQty) || 1,
        appliesTo,
        targetIds,
        limitDates,
        startDate: limitDates ? startDate : undefined,
        endDate: limitDates && endDate ? endDate : undefined,
        limitClients,
        clientScope,
        limitBranches,
        branches: limitBranches ? [selectedBranch] : undefined,
        limitPriceLists,
        priceLists: limitPriceLists ? [priceListsPrefs.lists[0]?.name || 'Público'] : undefined,
        limitWeekdays,
        weekdays: limitWeekdays ? weekdays : undefined,
      });
      setView('list');
      onNotify(`Promoción "${title.trim()}" creada (${computedStatus}) y lista para POS.`);
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Crear Promoción</h2>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
            {PROMO_TYPE_LABELS[promoType]}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-carbon-800 mb-1">Título de la Promoción *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    promoType === 'product_discount'
                      ? 'Ej.: 30% en Café'
                      : promoType === 'order_discount'
                        ? 'Ej.: 10% off en compras mayores a $1,000'
                        : promoType === 'bxgy_simple'
                          ? 'Ej.: 2×1 en playeras'
                          : 'Ej.: Compra short → Gorra gratis'
                  }
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <p className="text-xs font-bold text-carbon-800 mb-2">Cómo se Aplica</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'automatico', title: 'Aplicar automáticamente', desc: 'Se aplicará si se cumplen las condiciones' },
                      { id: 'manual', title: 'Manualmente', desc: 'Tú eliges si deseas aplicar el descuento' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setApplyMode(m.id)}
                      className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                        applyMode === m.id ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/30' : 'border-carbon-200'
                      }`}
                    >
                      <p className="text-xs font-bold text-carbon-950">{m.title}</p>
                      <p className="text-[11px] text-carbon-500 mt-0.5">{m.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Regla según tipo */}
            <div className="premium-card rounded-2xl p-5 space-y-4">
              {(promoType === 'product_discount' || promoType === 'order_discount') && (
                <>
                  <p className="text-xs font-bold text-carbon-950">Valor del Descuento</p>
                  <div className="grid grid-cols-2 gap-3 max-w-md">
                    <select
                      value={discountKind}
                      onChange={(e) => setDiscountKind(e.target.value as 'percent' | 'amount')}
                      className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
                    >
                      <option value="percent">Porcentual (%)</option>
                      <option value="amount">Monto Fijo ($)</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="rounded-xl border border-carbon-200 px-3 py-2 text-xs font-bold tabular-nums"
                    />
                  </div>
                  {promoType === 'order_discount' && (
                    <div className="max-w-xs">
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">
                        Monto mínimo de compra (opcional)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={minOrder}
                        onChange={(e) => setMinOrder(e.target.value)}
                        placeholder="Ej: 1000"
                        className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs tabular-nums"
                      />
                    </div>
                  )}
                </>
              )}

              {promoType === 'bxgy_simple' && (
                <div className="max-w-xs">
                  <label className="block text-xs font-bold text-carbon-900 mb-1">Tipo de Promoción</label>
                  <select
                    value={bundleRule}
                    onChange={(e) => setBundleRule(e.target.value as '2x1' | '3x2' | '4x3')}
                    className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-bold"
                  >
                    <option value="2x1">2×1 (Lleva 2, paga 1)</option>
                    <option value="3x2">3×2 (Lleva 3, paga 2)</option>
                    <option value="4x3">4×3 (Lleva 4, paga 3)</option>
                  </select>
                </div>
              )}

              {promoType === 'advanced' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-carbon-50 border border-carbon-200/70 space-y-2">
                    <p className="text-xs font-bold text-carbon-900">Si el cliente compra</p>
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="number"
                        min={1}
                        value={buyQty}
                        onChange={(e) => setBuyQty(e.target.value)}
                        className="w-16 rounded-lg border border-carbon-200 bg-white px-2 py-1 text-center font-bold"
                      />
                      <span className="text-carbon-600">ítem(s) seleccionados</span>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200/70 space-y-2">
                    <p className="text-xs font-bold text-carbon-900">El cliente obtiene</p>
                    <div className="flex items-center gap-2 text-xs">
                      <input
                        type="number"
                        min={1}
                        value={getQty}
                        onChange={(e) => setGetQty(e.target.value)}
                        className="w-16 rounded-lg border border-carbon-200 bg-white px-2 py-1 text-center font-bold"
                      />
                      <span className="text-emerald-800 font-semibold">ítem(s) gratis</span>
                    </div>
                  </div>
                </div>
              )}

              {promoType !== 'order_discount' && (
                <div className="space-y-2.5 pt-2 border-t border-carbon-100">
                  <p className="text-xs font-bold text-carbon-800">Aplica a:</p>
                  <div className="flex gap-3 text-xs">
                    {(
                      [
                        { id: 'products', label: 'Productos' },
                        { id: 'categories', label: 'Categorías' },
                        { id: 'brands', label: 'Marcas' },
                      ] as const
                    ).map((opt) => (
                      <label key={opt.id} className="flex items-center gap-1.5 cursor-pointer font-medium">
                        <input
                          type="radio"
                          checked={appliesTo === opt.id}
                          onChange={() => {
                            setAppliesTo(opt.id);
                            setTargetIds([]);
                          }}
                          className="accent-emerald-600"
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(appliesTo === 'products'
                      ? products.map((p) => ({ id: p.id, label: p.name }))
                      : appliesTo === 'categories'
                        ? categories.map((c) => ({ id: c, label: c }))
                        : brands.map((b) => ({ id: b, label: b }))
                    ).map((item) => {
                      const active = targetIds.includes(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleTarget(item.id)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                            active ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white text-carbon-700 border-carbon-200'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Vigencia y Condiciones Adicionales */}
            <div className="premium-card rounded-2xl p-5 space-y-4 text-xs">
              <div className="space-y-2">
                <p className="font-bold text-carbon-950">Vigencia</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={limitDates}
                    onChange={(e) => setLimitDates(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Limitar su uso a ciertas fechas
                </label>
                {limitDates && (
                  <div className="grid grid-cols-2 gap-3 pl-5">
                    <div>
                      <label className="block text-[11px] text-carbon-500 mb-1">Inicio</label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full rounded-xl border border-carbon-200 px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-carbon-500 mb-1">Finalización (opcional)</label>
                      <input
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full rounded-xl border border-carbon-200 px-3 py-1.5"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-carbon-100 pt-3 space-y-2.5">
                <p className="font-bold text-carbon-950">Condiciones Adicionales</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={limitClients}
                    onChange={(e) => setLimitClients(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Limitar a ciertos clientes
                </label>
                {limitClients && (
                  <div className="pl-6 flex gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={clientScope === 'registered'}
                        onChange={() => setClientScope('registered')}
                        className="accent-emerald-600"
                      />
                      Solo clientes registrados
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={clientScope === 'specific'}
                        onChange={() => setClientScope('specific')}
                        className="accent-emerald-600"
                      />
                      Clientes específicos
                    </label>
                  </div>
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={limitBranches}
                    onChange={(e) => setLimitBranches(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Limitar a ciertas sucursales
                </label>
                {limitBranches && (
                  <select
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value as BranchName)}
                    className="ml-6 rounded-xl border border-carbon-200 bg-white px-3 py-1.5"
                  >
                    {branchList.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                )}

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={limitPriceLists}
                    onChange={(e) => setLimitPriceLists(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Limitar a ciertas listas de precio (Precio Público)
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={limitWeekdays}
                    onChange={(e) => setLimitWeekdays(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  Limitar a ciertos días de la semana
                </label>
                {limitWeekdays && (
                  <div className="pl-6 flex flex-wrap gap-1.5">
                    {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          setWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]))
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                          weekdays.includes(d) ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white border-carbon-200'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Resumen en vivo (Página 24) */}
          <div className="premium-card rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="font-display text-sm font-bold text-carbon-950">Resumen</h3>
            <ul className="space-y-2 text-xs text-carbon-600 list-disc pl-4">
              <li>
                Se aplicará {applyMode === 'automatico' ? 'automáticamente' : 'manualmente'} en el Punto de Venta y las
                Cotizaciones.
              </li>
              {limitDates && <li>Comienza el {startDate}{endDate ? ` hasta ${endDate}` : ''}.</li>}
              {limitClients && <li>Limitado a {clientScope === 'registered' ? 'clientes registrados' : 'clientes específicos'}.</li>}
              {limitBranches && <li>Limitado solo a {selectedBranch}.</li>}
              {limitPriceLists && <li>Limitado solo a Precio Público.</li>}
              {title.trim() && <li className="font-bold text-emerald-700">{title}</li>}
              <li>Creada por {CURRENT_USER}.</li>
            </ul>
          </div>
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!title.trim()}
            onClick={handleSave}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Crear
          </button>
        </div>
      </div>
    );
  }

  const filteredPromos = promotions.filter((p) => {
    if (tab !== 'todas' && p.status !== tab) return false;
    if (query.trim() && !p.title.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'activa', label: `Activas (${promotions.filter((p) => p.status === 'activa').length})` },
              { id: 'programada', label: `Programadas (${promotions.filter((p) => p.status === 'programada').length})` },
              { id: 'finalizada', label: `Finalizadas (${promotions.filter((p) => p.status === 'finalizada').length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === t.id ? 'bg-carbon-950 text-white' : 'bg-white border border-carbon-200 text-carbon-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setTypePickerOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Crear Promoción
        </button>
      </div>

      <div className="premium-card rounded-2xl p-3">
        <div className="relative">
          <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por título de descuento, producto, categoría o marca…"
            className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden">
        {filteredPromos.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Gift className="h-8 w-8 text-carbon-300 mx-auto" />
            <p className="text-sm font-bold text-carbon-800">Añade tu primera promoción</p>
            <p className="text-xs text-carbon-500">Crea promociones inteligentes para impulsar tus ventas.</p>
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Título</th>
                <th className="text-left px-4 py-3 font-semibold">Estado</th>
                <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                <th className="text-left px-4 py-3 font-semibold">Método</th>
                <th className="w-12 px-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {filteredPromos.map((p) => (
                <tr key={p.id} className="hover:bg-carbon-50/70">
                  <td className="px-4 py-3 font-bold text-carbon-950">{p.title}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                        p.status === 'activa' ? 'bg-emerald-50 text-emerald-700' : 'bg-carbon-100 text-carbon-500'
                      }`}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-carbon-600">{PROMO_TYPE_LABELS[p.type]}</td>
                  <td className="px-4 py-3 capitalize text-carbon-600">{p.applyMode}</td>
                  <td className="px-4 py-3 text-right relative">
                    <button
                      type="button"
                      onClick={() => setMenuId(menuId === p.id ? null : p.id)}
                      className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-950 cursor-pointer"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    {menuId === p.id && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setMenuId(null)} />
                        <div className="absolute right-4 mt-1 w-36 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 text-left">
                          {p.status === 'activa' && (
                            <button
                              type="button"
                              onClick={() => {
                                setMenuId(null);
                                setFinishTarget(p);
                              }}
                              className="w-full px-3 py-2 rounded-lg hover:bg-carbon-50 text-xs font-semibold text-carbon-800 cursor-pointer"
                            >
                              Finalizar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setMenuId(null);
                              setDeleteTarget(p);
                            }}
                            className="w-full px-3 py-2 rounded-lg hover:bg-rose-50 text-xs font-semibold text-rose-600 cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal Elige el Tipo de Promoción (Página 19) */}
      <ResponsiveModal
        open={typePickerOpen}
        onClose={() => setTypePickerOpen(false)}
        title="Elige el Tipo de Promoción"
        maxWidth="max-w-md"
      >
        <div className="divide-y divide-carbon-100">
          {(
            [
              { id: 'product_discount', title: 'Descuento en productos', ex: 'Ej.: 30% off en zapatos', icon: Tag },
              { id: 'order_discount', title: 'Descuento en el total del pedido', ex: 'Ej.: 10% off en compras mayores a $1,000', icon: Percent },
              { id: 'bxgy_simple', title: '2×1, 3×2 o similares', ex: 'Ej.: 2×1 en playeras', icon: CheckCircle2 },
              { id: 'advanced', title: 'Promoción avanzada', ex: 'Ej.: Compra short → Gorra gratis', icon: Gift },
            ] as const
          ).map((o) => {
            const Icon = o.icon;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => openCreator(o.id)}
                className="w-full py-3.5 px-2 flex items-center justify-between gap-3 hover:bg-carbon-50 rounded-xl text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-carbon-950">{o.title}</p>
                    <p className="text-[11px] text-carbon-500">{o.ex}</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-carbon-400" />
              </button>
            );
          })}
        </div>
      </ResponsiveModal>

      <ConfirmModal
        open={Boolean(finishTarget)}
        onClose={() => setFinishTarget(null)}
        title="¿Deseas finalizar esta promoción?"
        message="La promoción dejará de estar activa en el Punto de Venta y Cotizaciones."
        confirmLabel="Confirmar"
        tone="emerald"
        onConfirm={() => {
          if (!finishTarget) return;
          finishPromotion(finishTarget.id);
          onNotify(`Promoción "${finishTarget.title}" finalizada.`);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="¿Deseas eliminar esta promoción?"
        message="No podrás deshacer esta acción."
        confirmLabel="Eliminar"
        tone="danger"
        onConfirm={() => {
          if (!deleteTarget) return;
          deletePromotion(deleteTarget.id);
          onNotify(`Promoción "${deleteTarget.title}" eliminada.`);
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hub Principal: Ventas, Cotizaciones y Promociones                   */
/* ------------------------------------------------------------------ */

export function SalesModule({
  initialTab = 'ventas',
  initialSalesQuery = '',
  initialSalesFilter = 'todas',
  initialSaleId,
  initialQuoteCustomerId,
  onNotify,
  onOpenPos,
  onOpenInvoiceForSale,
}: {
  initialTab?: SalesHubTab;
  initialSalesQuery?: string;
  initialSalesFilter?: 'todas' | 'pendientes' | 'no_entregadas';
  initialSaleId?: string;
  initialQuoteCustomerId?: string;
  onNotify: (msg: string) => void;
  onOpenPos: (mode: 'venta' | 'pedido') => void;
  onOpenInvoiceForSale: (saleId: string) => void;
}) {
  const [tab, setTab] = useState<SalesHubTab>(initialTab);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">
            {tab === 'ventas' ? 'Ventas y Pedidos' : tab === 'cotizaciones' ? 'Cotizaciones' : 'Promociones'}
          </h1>
          <p className="text-xs text-carbon-500">
            Gestiona todas tus ventas, entregas, cotizaciones convertibles y promociones inteligentes.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'ventas', label: 'Ventas', icon: Calculator },
              { id: 'cotizaciones', label: 'Cotizaciones', icon: ClipboardList },
              { id: 'promociones', label: 'Promociones', icon: Gift },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  tab === t.id
                    ? 'bg-carbon-950 text-white'
                    : 'bg-white border border-carbon-200 text-carbon-600 hover:text-carbon-950'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'ventas' && (
        <SalesListSection
          initialQuery={initialSalesQuery}
          initialFilterTab={initialSalesFilter}
          initialSaleId={initialSaleId}
          onNotify={onNotify}
          onOpenPos={onOpenPos}
          onOpenInvoiceForSale={onOpenInvoiceForSale}
        />
      )}
      {tab === 'cotizaciones' && (
        <QuotesSection initialCreateForCustomerId={initialQuoteCustomerId} onNotify={onNotify} />
      )}
      {tab === 'promociones' && <PromotionsSection onNotify={onNotify} />}
    </div>
  );
}
