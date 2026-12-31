import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Banknote,
  Barcode,
  Check,
  CreditCard,
  FileCheck2,
  Minus,
  Package,
  Percent,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Smartphone,
  Store,
  Trash2,
  Truck,
  Wifi,
  X,
} from 'lucide-react';
import { BrandLogo } from '../BrandLogo';
import {
  industryPosCatalog,
  type IndustryPosProduct,
} from '../../data/industryPosCatalog';

interface DemoCartItem {
  productId: string;
  quantity: number;
}

interface DemoTicketTab {
  id: string;
  label: string;
  mode: 'primary' | 'secondary';
  items: DemoCartItem[];
  discountPercent: number;
  wantsCfdi: boolean;
}

type PaymentMethod = 'efectivo' | 'tarjeta' | 'transferencia';

function createInitialTab(prefix: string, index: number, products: IndustryPosProduct[]): DemoTicketTab {
  const initialItems: DemoCartItem[] = [];
  if (index === 1 && products[0]) {
    initialItems.push({ productId: products[0].id, quantity: 1 });
  }
  if (index === 1 && products[1]) {
    initialItems.push({ productId: products[1].id, quantity: 1 });
  }
  return {
    id: `tab-${index}-${Date.now()}`,
    label: `${prefix} #${index}`,
    mode: 'primary',
    items: initialItems,
    discountPercent: 0,
    wantsCfdi: false,
  };
}

export function IndustrySystemMockup({ slug }: { slug: string }) {
  const preset = industryPosCatalog[slug] ?? industryPosCatalog.moda;

  const [products, setProducts] = useState<IndustryPosProduct[]>(preset.products);
  const [tabs, setTabs] = useState<DemoTicketTab[]>(() => [
    createInitialTab(preset.tabPrefix, 1, preset.products),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');
  const [scannerMode, setScannerMode] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tarjeta');
  const [lastSale, setLastSale] = useState<{
    folio: string;
    total: number;
    method: string;
    cfdi: boolean;
    itemsCount: number;
  } | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);

  // Reset live POS state cleanly when switching industries
  useEffect(() => {
    const freshPreset = industryPosCatalog[slug] ?? industryPosCatalog.moda;
    const firstTab = createInitialTab(freshPreset.tabPrefix, 1, freshPreset.products);
    setProducts(freshPreset.products);
    setTabs([firstTab]);
    setActiveTabId(firstTab.id);
    setQuery('');
    setSelectedCategory('Todos');
    setScannerMode(false);
    setLastSale(null);
  }, [slug]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  const updateActiveTab = (updater: (tab: DemoTicketTab) => DemoTicketTab) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? updater(t) : t)));
  };

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch = selectedCategory === 'Todos' || p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.meta.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, selectedCategory]);

  const addProduct = (prod: IndustryPosProduct) => {
    setLastSale(null);
    updateActiveTab((tab) => {
      const existing = tab.items.find((i) => i.productId === prod.id);
      if (existing) {
        return {
          ...tab,
          items: tab.items.map((i) =>
            i.productId === prod.id ? { ...i, quantity: i.quantity + 1 } : i
          ),
        };
      }
      return {
        ...tab,
        items: [...tab.items, { productId: prod.id, quantity: 1 }],
      };
    });
  };

  const updateItemQty = (productId: string, delta: number) => {
    setLastSale(null);
    updateActiveTab((tab) => ({
      ...tab,
      items: tab.items
        .map((i) => (i.productId === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    }));
  };

  const removeItem = (productId: string) => {
    setLastSale(null);
    updateActiveTab((tab) => ({
      ...tab,
      items: tab.items.filter((i) => i.productId !== productId),
    }));
  };

  const addNewTab = () => {
    if (tabs.length >= 4) return;
    const next = createInitialTab(preset.tabPrefix, tabs.length + 1, []);
    setTabs((prev) => [...prev, next]);
    setActiveTabId(next.id);
    setLastSale(null);
  };

  const closeTab = (id: string) => {
    if (tabs.length === 1) {
      updateActiveTab((t) => ({ ...t, items: [], discountPercent: 0, wantsCfdi: false }));
      return;
    }
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[0].id);
    }
  };

  const cartEntries = useMemo(() => {
    return activeTab.items
      .map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        return prod ? { ...prod, quantity: item.quantity } : null;
      })
      .filter((x): x is IndustryPosProduct & { quantity: number } => x !== null);
  }, [activeTab.items, products]);

  const subtotal = cartEntries.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discountAmount = subtotal * (activeTab.discountPercent / 100);
  const total = Math.max(0, subtotal - discountAmount);
  const totalQty = cartEntries.reduce((sum, item) => sum + item.quantity, 0);

  const handleCheckout = () => {
    if (cartEntries.length === 0) return;

    // Decrement live stock in the catalog preview
    setProducts((prev) =>
      prev.map((p) => {
        const sold = activeTab.items.find((i) => i.productId === p.id);
        if (!sold) return p;
        return { ...p, stock: Math.max(0, p.stock - sold.quantity) };
      })
    );

    const methodLabels: Record<PaymentMethod, string> = {
      efectivo: 'Efectivo',
      tarjeta: 'Tarjeta',
      transferencia: 'Transferencia',
    };

    const folioNum = Math.floor(4200 + Math.random() * 5000);
    setLastSale({
      folio: `PP-${folioNum}`,
      total,
      method: methodLabels[paymentMethod],
      cfdi: activeTab.wantsCfdi,
      itemsCount: totalQty,
    });

    updateActiveTab((t) => ({ ...t, items: [], discountPercent: 0 }));
  };

  const handleSimulateScan = () => {
    const pool = filteredProducts.length > 0 ? filteredProducts : products;
    if (pool.length === 0) return;
    const randomProd = pool[Math.floor(Math.random() * pool.length)];
    addProduct(randomProd);
  };

  return (
    <div className="rounded-2xl border border-carbon-950/12 bg-canvas shadow-[0_32px_90px_-20px_rgba(11,11,12,0.22)] overflow-hidden text-left">
      {/* Executive POS Topbar — matches /app/pos carbon-surface */}
      <div className="h-12 carbon-surface text-white px-3.5 sm:px-4 flex items-center justify-between gap-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo variant="light" size="sm" showText={false} />
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Store className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span className="font-semibold text-white truncate">{preset.storeName}</span>
            <span className="hidden md:inline text-carbon-400">·</span>
            <strong className="hidden md:inline text-carbon-200 font-semibold shrink-0">
              {preset.registerLabel}
            </strong>
          </div>
          <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-emerald-300 text-[10px] font-mono shrink-0">
            {preset.modeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold">
            <Wifi className="h-3 w-3" />
            Offline Ready
          </span>
          <Link
            to="/app/pos"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] ring-1 ring-white/10 text-[11px] font-semibold text-white transition-colors"
          >
            Abrir /app
            <ArrowUpRight className="h-3 w-3 text-emerald-400" />
          </Link>
        </div>
      </div>

      {/* Main 2-Column POS Workspace — faithful to /app/pos */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT COLUMN: Omnibar + Category Pills + Real Product Grid */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col bg-canvas lg:border-r border-carbon-950/[0.07]">
          {/* Search Omnibar + Categories + Quick Actions */}
          <div className="p-3.5 sm:p-4 bg-white/85 backdrop-blur border-b border-carbon-950/[0.06] space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredProducts.length > 0) {
                      addProduct(filteredProducts[0]);
                      setQuery('');
                    }
                  }}
                  placeholder={
                    scannerMode
                      ? 'Escáner activo: presiona Enter o haz clic en "Simular escaneo"...'
                      : preset.searchPlaceholder
                  }
                  className="w-full pl-9 pr-14 py-2 rounded-xl bg-carbon-50 border border-carbon-200 text-xs sm:text-sm text-carbon-950 placeholder:text-carbon-400 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-carbon-400 hover:text-carbon-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <span className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono bg-white border border-carbon-200 px-1.5 py-0.5 rounded text-carbon-400">
                    Ctrl K
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (scannerMode) {
                    handleSimulateScan();
                  } else {
                    setScannerMode(true);
                    handleSimulateScan();
                  }
                }}
                title="Escanear producto de demostración"
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  scannerMode
                    ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                    : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-500 hover:text-emerald-700'
                }`}
              >
                <Barcode className="h-4 w-4" />
                <span className="hidden sm:inline">
                  {scannerMode ? 'Escanear +1' : 'Escáner'}
                </span>
              </button>
            </div>

            {/* Category Filter Pills + Quick POS Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {preset.categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-carbon-950 text-white shadow-2xs'
                        : 'bg-carbon-100 text-carbon-600 hover:bg-carbon-200/80'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateActiveTab((t) => ({
                      ...t,
                      discountPercent: t.discountPercent === 10 ? 0 : 10,
                    }))
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    activeTab.discountPercent > 0
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-carbon-200 text-carbon-700 hover:border-emerald-500'
                  }`}
                >
                  <Percent className="h-3 w-3" />
                  {activeTab.discountPercent > 0 ? '-10% activo' : 'Desc. 10%'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveTab((t) => ({ ...t, wantsCfdi: !t.wantsCfdi }))
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                    activeTab.wantsCfdi
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white border-carbon-200 text-carbon-700 hover:border-emerald-500'
                  }`}
                >
                  <FileCheck2 className="h-3 w-3" />
                  CFDI 4.0
                </button>
              </div>
            </div>
          </div>

          {/* Live Product Grid with Real Studio Photos */}
          <div className="p-3.5 sm:p-4 max-h-[500px] overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="py-16 text-center">
                <p className="text-sm font-bold text-carbon-800">Sin coincidencias para “{query}”</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedCategory('Todos');
                  }}
                  className="mt-3 px-3.5 py-1.5 rounded-lg bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                >
                  Ver todo el catálogo
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
                {filteredProducts.map((prod) => {
                  const inCartQty =
                    activeTab.items.find((i) => i.productId === prod.id)?.quantity ?? 0;
                  const lowStock = prod.stock <= 5;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProduct(prod)}
                      className={`group text-left bg-white rounded-2xl border p-2.5 transition-all cursor-pointer flex flex-col justify-between relative ${
                        inCartQty > 0
                          ? 'border-emerald-500 ring-1 ring-emerald-500/30 shadow-sm'
                          : 'border-carbon-200/90 hover:border-emerald-400 hover:shadow-md shadow-[0_1px_2px_rgba(11,11,12,0.03)]'
                      }`}
                    >
                      {/* Studio Photo Frame */}
                      <div>
                        <div className="relative h-24 sm:h-28 rounded-xl bg-white border border-carbon-100/90 flex items-center justify-center p-2 overflow-hidden mb-2">
                          <img
                            src={prod.image}
                            alt={prod.name}
                            loading="lazy"
                            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                          />
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-carbon-950/80 text-white text-[9px] font-semibold leading-none backdrop-blur-xs">
                            {prod.tag}
                          </span>
                          {inCartQty > 0 ? (
                            <span className="absolute top-1.5 right-1.5 h-5 min-w-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                              {inCartQty}
                            </span>
                          ) : (
                            prod.accentDot && (
                              <span
                                className="absolute bottom-1.5 right-1.5 h-3 w-3 rounded-full ring-2 ring-white shadow-xs"
                                style={{ backgroundColor: prod.accentDot }}
                              />
                            )
                          )}
                        </div>

                        <p className="text-xs font-bold text-carbon-950 leading-snug line-clamp-2 group-hover:text-emerald-700 transition-colors min-h-[2rem]">
                          {prod.name}
                        </p>
                        <p className="text-[10px] text-carbon-500 mt-0.5 truncate">{prod.meta}</p>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-carbon-100 flex items-baseline justify-between gap-1">
                        <span className="font-display text-sm font-extrabold text-carbon-950 tabular-nums">
                          ${prod.price.toLocaleString('es-MX')}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded tabular-nums ${
                            lowStock
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {prod.stock} {prod.unit}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between text-[11px] text-carbon-500 px-0.5">
              <span>Haz clic en cualquier producto para agregarlo al ticket en tiempo real.</span>
              <span className="hidden sm:inline font-mono text-carbon-400">
                {filteredProducts.length} de {products.length} SKUs
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Multi-Tab Ticket + Carbon-Surface Checkout */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white flex flex-col justify-between border-t lg:border-t-0 border-carbon-200">
          <div className="flex flex-col flex-1 min-h-0">
            {/* Multi-tab bar — identical to /app/pos */}
            <div className="px-2.5 pt-2 bg-carbon-100 border-b border-carbon-200 flex items-center gap-1 overflow-x-auto shrink-0">
              {tabs.map((t) => {
                const isCurrent = t.id === activeTab.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => setActiveTabId(t.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-t-xl text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                      isCurrent
                        ? 'bg-white text-carbon-950 border-t border-x border-carbon-200 -mb-px'
                        : 'text-carbon-500 hover:text-carbon-900'
                    }`}
                  >
                    <span>{t.label}</span>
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
              {tabs.length < 4 && (
                <button
                  type="button"
                  onClick={addNewTab}
                  title={`Nueva pestaña de ${preset.tabPrefix.toLowerCase()}`}
                  className="p-1 mb-0.5 rounded-lg text-carbon-500 hover:bg-carbon-200 hover:text-carbon-950 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Mode Toggle + Clear */}
            <div className="px-3.5 py-2.5 border-b border-carbon-100 flex items-center justify-between shrink-0">
              <div className="inline-flex p-0.5 rounded-lg bg-carbon-100 border border-carbon-200/80 text-[11px]">
                <button
                  type="button"
                  onClick={() => updateActiveTab((t) => ({ ...t, mode: 'primary' }))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    activeTab.mode === 'primary'
                      ? 'bg-white text-carbon-950 shadow-2xs'
                      : 'text-carbon-500'
                  }`}
                >
                  <ShoppingCart className="h-3 w-3" />
                  {preset.primaryModeLabel}
                </button>
                <button
                  type="button"
                  onClick={() => updateActiveTab((t) => ({ ...t, mode: 'secondary' }))}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    activeTab.mode === 'secondary'
                      ? 'bg-white text-carbon-950 shadow-2xs'
                      : 'text-carbon-500'
                  }`}
                >
                  <Truck className="h-3 w-3" />
                  {preset.secondaryModeLabel}
                </button>
              </div>

              {cartEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateActiveTab((t) => ({ ...t, items: [] }))}
                  title="Vaciar ticket"
                  className="p-1.5 rounded-lg text-carbon-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Cart Items List */}
            <div className="p-3.5 flex-1 max-h-[290px] lg:max-h-[310px] overflow-y-auto">
              {lastSale && cartEntries.length === 0 ? (
                <div className="h-full min-h-[210px] flex flex-col items-center justify-center text-center px-4 py-6 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                  <div className="h-11 w-11 rounded-full bg-emerald-600 text-white flex items-center justify-center mb-3 shadow-sm">
                    <Check className="h-5 w-5 stroke-[2.5]" />
                  </div>
                  <p className="text-sm font-display font-bold text-carbon-950">
                    Venta {lastSale.folio} cobrada
                  </p>
                  <p className="text-xs text-carbon-600 mt-1 tabular-nums">
                    ${lastSale.total.toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN ·{' '}
                    {lastSale.method} · {lastSale.itemsCount} pzas
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                      Inventario descontado
                    </span>
                    {lastSale.cfdi && (
                      <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[10px] font-semibold text-emerald-800">
                        CFDI 4.0 timbrado
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastSale(null)}
                    className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-carbon-950 text-white text-xs font-semibold hover:bg-carbon-800 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Nueva venta
                  </button>
                </div>
              ) : cartEntries.length === 0 ? (
                <div className="h-full min-h-[210px] flex flex-col items-center justify-center text-center px-4 py-6">
                  <div className="h-11 w-11 rounded-2xl bg-carbon-100 text-carbon-400 flex items-center justify-center mb-2.5">
                    <ShoppingCart className="h-5 w-5" />
                  </div>
                  <p className="text-xs font-bold text-carbon-900">Ticket listo para cobrar</p>
                  <p className="text-[11px] text-carbon-500 mt-1 leading-relaxed">
                    Haz clic en cualquier producto del catálogo para ver cómo calcula el total y descuenta stock.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {cartEntries.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-carbon-50/80 border border-carbon-200/80 flex items-center gap-2.5"
                    >
                      <div className="h-10 w-10 rounded-lg bg-white border border-carbon-200/70 flex items-center justify-center p-1 shrink-0">
                        <img
                          src={item.image}
                          alt={item.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-carbon-950 truncate">{item.name}</p>
                        <p className="text-[10px] text-carbon-500 tabular-nums">
                          ${item.price.toLocaleString('es-MX')} c/u
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateItemQty(item.id, -1)}
                          aria-label="Quitar uno"
                          className="h-6 w-6 rounded-md bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-100 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-5 text-center text-xs font-bold text-carbon-950 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateItemQty(item.id, 1)}
                          aria-label="Agregar uno"
                          className="h-6 w-6 rounded-md bg-emerald-50 text-emerald-700 flex items-center justify-center hover:bg-emerald-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <div className="text-right w-16 shrink-0">
                        <p className="text-xs font-display font-extrabold text-carbon-950 tabular-nums">
                          ${(item.price * item.quantity).toLocaleString('es-MX')}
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
          </div>

          {/* Sticky Carbon Totals & Massive Cobrar Button — identical to /app/pos */}
          <div className="p-3.5 sm:p-4 carbon-surface border-t border-white/[0.06] space-y-3 shrink-0">
            {/* Quick Payment Method Selector */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
                  { id: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
                  { id: 'transferencia', label: 'SPEI', icon: Smartphone },
                ] as const
              ).map((m) => {
                const MIcon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/15 text-white ring-1 ring-emerald-400/50'
                        : 'bg-white/[0.04] text-carbon-400 hover:text-carbon-200'
                    }`}
                  >
                    <MIcon className="h-3 w-3" />
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1 text-xs tabular-nums">
              <div className="flex justify-between text-carbon-400">
                <span>Subtotal ({totalQty} pzas)</span>
                <span className="font-semibold text-carbon-100">
                  ${subtotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                </span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-400 font-medium">
                  <span>Descuento ({activeTab.discountPercent}%)</span>
                  <span>-${discountAmount.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-white/[0.08]">
                <span className="text-xs font-bold text-carbon-200">Total a cobrar</span>
                <span className="font-display text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                  ${total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={cartEntries.length === 0}
              onClick={handleCheckout}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-b from-emerald-400 to-emerald-600 hover:from-emerald-300 hover:to-emerald-500 disabled:from-white/[0.06] disabled:to-white/[0.06] disabled:text-carbon-500 text-carbon-950 shadow-lg shadow-emerald-500/20 disabled:shadow-none font-display font-bold text-sm transition-all flex items-center justify-between cursor-pointer"
            >
              <span>
                Cobrar ${total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
              </span>
              <span className="text-[10px] font-mono bg-black/15 px-2 py-0.5 rounded-md">
                Ctrl ↵
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function IndustrySecondarySnapshot({ slug }: { slug: string }) {
  const preset = industryPosCatalog[slug] ?? industryPosCatalog.moda;
  const showcaseProducts = preset.products.slice(0, 4);

  return (
    <div className="rounded-2xl border border-carbon-200/90 bg-white shadow-lg shadow-carbon-950/5 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
      {/* Left visual panel: either storefront banner or 2x2 studio product showcase */}
      <div className="lg:col-span-4 relative min-h-[240px] carbon-surface overflow-hidden flex flex-col justify-between p-5">
        {preset.bannerImage ? (
          <>
            <img
              src={preset.bannerImage}
              alt={preset.secondaryTitle}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-carbon-950 via-carbon-950/45 to-transparent" />
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2 relative z-10 mb-4">
            {showcaseProducts.map((p) => (
              <div
                key={p.id}
                className="h-20 rounded-xl bg-white p-2 flex items-center justify-center shadow-xs"
              >
                <img
                  src={p.image}
                  alt={p.name}
                  className="max-h-full max-w-full object-contain"
                  loading="lazy"
                />
              </div>
            ))}
          </div>
        )}

        <div className="relative z-10 mt-auto text-white">
          <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
            Operación real · PuntualPOS
          </span>
          <p className="font-display font-bold text-base mt-0.5 leading-snug">
            {preset.storeName}
          </p>
          <p className="text-[11px] text-carbon-300 mt-1">{preset.modeLabel}</p>
        </div>
      </div>

      {/* Right operational rows with real product thumbnails */}
      <div className="lg:col-span-8 flex flex-col justify-between">
        <div className="px-6 py-4 bg-carbon-50 border-b border-carbon-200/80 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-mono font-semibold uppercase tracking-wider text-emerald-700 inline-flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5" />
              Vista operativa en PuntualPOS
            </p>
            <h3 className="font-display text-lg font-bold text-carbon-950 mt-0.5">
              {preset.secondaryTitle}
            </h3>
          </div>
          <span className="text-xs text-carbon-500">{preset.secondarySubtitle}</span>
        </div>

        <div className="divide-y divide-carbon-100">
          {preset.secondaryRows.map((row) => (
            <div
              key={row.col1}
              className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm"
            >
              <div className="flex items-center gap-3 min-w-0">
                {row.image && (
                  <div className="h-11 w-11 rounded-xl bg-white border border-carbon-200/80 p-1.5 flex items-center justify-center shrink-0">
                    <img
                      src={row.image}
                      alt={row.col1}
                      className="max-h-full max-w-full object-contain"
                      loading="lazy"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-carbon-950 truncate">{row.col1}</p>
                  <p className="text-xs text-carbon-500 mt-0.5">{row.col2}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
                <span className="font-semibold text-carbon-900 tabular-nums">{row.col3}</span>
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    row.badgeTone === 'emerald'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                      : row.badgeTone === 'amber'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                      : 'bg-carbon-100 text-carbon-700 border border-carbon-200'
                  }`}
                >
                  {row.badge}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
