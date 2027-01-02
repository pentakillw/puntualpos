import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Check,
  Download,
  Eye,
  Factory,
  FileSpreadsheet,
  Grid3X3,
  Layers,
  Package,
  Printer,
  Search,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useTenantBranches } from '../../data/preferencesStore';
import { parseCsvLine, renderCode128Svg } from '../../lib/barcodeSvg';
import {
  computeMarginAndProfit,
  downloadCsv,
  formatMXN,
  getProductPublicPrice,
  getProductReservedStock,
  getProductTotalStock,
  openPrintableDocument,
  useInventory,
  type InventoryProduct,
} from '../../data/inventoryStore';

/* ------------------------------------------------------------------ */
/* ProductAvatar — representación visual limpia                        */
/* ------------------------------------------------------------------ */

export function ProductAvatar({
  product,
  size = 'md',
}: {
  product: Pick<InventoryProduct, 'name' | 'accent' | 'imageUrl' | 'type'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg text-[11px]'
      : size === 'lg'
        ? 'h-20 w-20 rounded-2xl text-xl'
        : 'h-10 w-10 rounded-xl text-xs';

  if (product.imageUrl) {
    return (
      <img
        src={product.imageUrl}
        alt={product.name}
        className={`${sizeClass} object-cover ring-1 ring-carbon-950/10 shrink-0 bg-white`}
      />
    );
  }

  const initials = product.name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <span
      className={`${sizeClass} ${product.accent || 'bg-carbon-900'} text-white font-display font-bold flex items-center justify-center shrink-0 shadow-sm ring-1 ring-black/10`}
    >
      {product.type === 'servicio' ? (
        <Wrench className={size === 'lg' ? 'h-8 w-8' : 'h-4 w-4'} />
      ) : product.type === 'kit' ? (
        <Layers className={size === 'lg' ? 'h-8 w-8' : 'h-4 w-4'} />
      ) : (
        initials
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* ProductSearchDropdown — lista desplegable al enfocar el buscador    */
/* ------------------------------------------------------------------ */

export function ProductSearchDropdown({
  value,
  onChange,
  placeholder = 'Buscar por nombre, SKU o código de barras…',
  items,
  onSelect,
  renderRight,
  footer,
  maxItems = 6,
  emptyText = 'No se encontraron productos',
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  items: InventoryProduct[];
  onSelect: (product: InventoryProduct) => void;
  renderRight?: (product: InventoryProduct) => ReactNode;
  footer?: ReactNode;
  maxItems?: number;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const visibleItems = items.slice(0, maxItems);

  return (
    <div ref={containerRef} className="relative">
      <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          if (!open) setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
      />

      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-carbon-200/90 bg-white shadow-xl shadow-carbon-950/10 divide-y divide-carbon-100 max-h-64 overflow-y-auto">
          {visibleItems.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-carbon-400 text-center">{emptyText}</div>
          ) : (
            visibleItems.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  onSelect(p);
                  onChange('');
                  setOpen(false);
                }}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-carbon-50 text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProductAvatar product={p} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-carbon-950 truncate">{p.name}</p>
                    <p className="text-[11px] text-carbon-500 tabular-nums">
                      {formatMXN(getProductPublicPrice(p))}
                      {p.sku ? ` · ${p.sku}` : ''}
                    </p>
                  </div>
                </div>
                {renderRight ? (
                  renderRight(p)
                ) : (
                  <span className="text-xs font-extrabold text-carbon-900 tabular-nums shrink-0">
                    {formatMXN(getProductPublicPrice(p))}
                  </span>
                )}
              </button>
            ))
          )}
          {footer && (
            <div onClick={() => setOpen(false)}>
              {footer}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ResponsiveModal — Bottom-sheet en móvil, Modal centrado en desktop  */
/* ------------------------------------------------------------------ */

export function ResponsiveModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-carbon-950/55 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className={`relative z-10 w-full ${maxWidth} bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl shadow-carbon-950/25 ring-1 ring-carbon-950/10 flex flex-col max-h-[92vh] overflow-hidden`}
          >
            {/* Mobile drag handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
              <span className="h-1 w-10 rounded-full bg-carbon-200" />
            </div>

            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-carbon-950/[0.06]">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-carbon-950 leading-tight">{title}</h3>
                {subtitle && <p className="text-xs text-carbon-500 mt-0.5">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-950 hover:bg-carbon-100 transition-colors cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

            {footer && (
              <div className="px-5 py-3.5 bg-carbon-50/80 border-t border-carbon-950/[0.06] flex items-center justify-end gap-2 safe-bottom">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ */
/* FilterDrawer — Panel lateral desktop / hoja inferior móvil          */
/* ------------------------------------------------------------------ */

export function FilterDrawer({
  open,
  onClose,
  title = 'Filtros',
  activeCount,
  onClear,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  activeCount: number;
  onClear: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end items-end sm:items-stretch">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-carbon-950/50 backdrop-blur-[2px]"
          />
          <motion.aside
            initial={{ x: 380, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 380, opacity: 0.6 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full sm:w-[400px] max-h-[88vh] sm:max-h-none bg-canvas rounded-t-3xl sm:rounded-none shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="bg-white px-5 py-4 border-b border-carbon-950/[0.06] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-bold text-carbon-950">{title}</h3>
                {activeCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold tabular-nums">
                    {activeCount}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-950 hover:bg-carbon-100 cursor-pointer"
                aria-label="Cerrar filtros"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">{children}</div>

            <div className="bg-white px-5 py-3.5 border-t border-carbon-950/[0.06] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpiar Filtros ({activeCount})
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors cursor-pointer"
              >
                Ver Resultados
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ */
/* ConfirmModal — Diálogo de confirmación reutilizable                 */
/* ------------------------------------------------------------------ */

export function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'warning',
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'emerald';
}) {
  const btnClass =
    tone === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : tone === 'emerald'
        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
        : 'bg-carbon-950 hover:bg-emerald-600 text-white';

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${btnClass}`}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <span
          className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
            tone === 'danger'
              ? 'bg-rose-50 text-rose-600'
              : tone === 'emerald'
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-amber-50 text-amber-600'
          }`}
        >
          <AlertTriangle className="h-4.5 w-4.5" />
        </span>
        <p className="text-sm text-carbon-600 leading-relaxed pt-1">{message}</p>
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* QuickProductDetailModal — Vista rápida (desde Compras/Fabricación)  */
/* ------------------------------------------------------------------ */

export function QuickProductDetailModal({
  product,
  onClose,
  onGoToProduct,
}: {
  product: InventoryProduct | null;
  onClose: () => void;
  onGoToProduct?: (productId: string) => void;
}) {
  const { products } = useInventory();
  if (!product) return null;

  const totalStock = getProductTotalStock(product);
  const reserved = getProductReservedStock(product);
  const pubPrice = getProductPublicPrice(product);

  return (
    <ResponsiveModal
      open={Boolean(product)}
      onClose={onClose}
      title="Detalle del Producto"
      maxWidth="max-w-2xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            Cerrar
          </button>
          {onGoToProduct && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToProduct(product.id);
              }}
              className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors cursor-pointer"
            >
              Ir al Producto
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-carbon-50/70 border border-carbon-950/[0.06]">
          <div className="space-y-2 min-w-0">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-white border border-carbon-200 text-[11px] font-medium text-carbon-600">
              Categoría {product.category || 'General'}
            </span>
            <h4 className="font-display text-lg font-bold text-carbon-950">{product.name}</h4>
            <p className="text-xs text-carbon-500 font-mono">
              {product.barcode ? `Cód. de Barras: ${product.barcode}` : `SKU: ${product.sku || 'Sin SKU'}`}
            </p>
            <div className="grid grid-cols-3 gap-4 pt-2">
              <div>
                <p className="text-[11px] text-carbon-500">Precio</p>
                <p className="text-base font-bold text-carbon-950 tabular-nums">{formatMXN(pubPrice)}</p>
                <p className="text-[10px] text-carbon-400">IVA {product.iva === 'none' ? 'N/A' : `${product.iva}%`}</p>
              </div>
              <div>
                <p className="text-[11px] text-carbon-500">Costo</p>
                <p className="text-base font-bold text-carbon-950 tabular-nums">{formatMXN(product.cost)}</p>
                <p className="text-[10px] text-carbon-400">
                  {product.costIncludesTax ? 'Incluyendo impuestos' : 'Sin impuestos'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-carbon-500">Existencias</p>
                <p className="text-base font-bold text-carbon-950 tabular-nums">
                  {product.trackStock ? totalStock : '—'}
                  {reserved > 0 && <span className="text-xs font-normal text-carbon-500"> ({reserved} apartado)</span>}
                </p>
                <p className="text-[10px] text-carbon-400">{product.unit}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 pt-1 text-xs text-carbon-600">
              {product.showInCatalog && (
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-emerald-600" /> Se muestra en el catálogo en línea
                </span>
              )}
              {product.allowManufacturing && (
                <span className="inline-flex items-center gap-1.5">
                  <Factory className="h-3.5 w-3.5 text-sky-600" /> Se puede fabricar
                </span>
              )}
            </div>
          </div>
          <ProductAvatar product={product} size="lg" />
        </div>

        {product.trackStock && (
          <div className="rounded-xl border border-carbon-950/[0.06] overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-carbon-50 text-carbon-500">
                <tr>
                  <th className="text-left px-3.5 py-2 font-semibold">Ubicación</th>
                  <th className="text-left px-3.5 py-2 font-semibold">Existencias</th>
                  <th className="text-right px-3.5 py-2 font-semibold">Cantidad Mínima</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-100">
                {product.stockByBranch.map((b) => (
                  <tr key={b.branch}>
                    <td className="px-3.5 py-2.5 font-medium text-carbon-900">{b.branch}</td>
                    <td className="px-3.5 py-2.5 tabular-nums text-carbon-700">
                      {b.quantity}{' '}
                      {b.reserved > 0 && <span className="text-sky-600 font-medium">({b.reserved} apartado)</span>}
                    </td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-carbon-500">{b.minStock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-xl border border-carbon-950/[0.06] overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-carbon-50 text-carbon-500">
              <tr>
                <th className="text-left px-3.5 py-2 font-semibold">Lista de Precios</th>
                <th className="text-right px-3.5 py-2 font-semibold">Precio de Venta</th>
                <th className="text-right px-3.5 py-2 font-semibold">Margen</th>
                <th className="text-right px-3.5 py-2 font-semibold">Ganancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {product.priceLists.map((pl) => {
                const { margin, profit } = computeMarginAndProfit(pl.price, product.cost);
                return (
                  <tr key={pl.id}>
                    <td className="px-3.5 py-2.5 font-medium text-carbon-900">{pl.name}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums">{formatMXN(pl.price)}</td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-emerald-700 font-semibold">{margin}%</td>
                    <td className="px-3.5 py-2.5 text-right tabular-nums text-carbon-700">{formatMXN(profit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {product.manufacturingRecipe && product.manufacturingRecipe.length > 0 && (
          <div className="rounded-xl border border-carbon-950/[0.06] overflow-hidden">
            <div className="bg-carbon-50 px-3.5 py-2 text-xs font-semibold text-carbon-700">
              Insumos de Fabricación
            </div>
            <div className="divide-y divide-carbon-100">
              {product.manufacturingRecipe.map((r) => {
                const inp = products.find((x) => x.id === r.productId);
                return (
                  <div key={r.productId} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-carbon-900">{inp?.name ?? 'Insumo'}</span>
                    <span className="text-carbon-500 tabular-nums">
                      {r.quantity} {r.quantity === 1 ? 'Unidad' : 'Unidades'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* LabelPrintWizardModal — Crear Etiquetas (4 pasos completos)         */
/* ------------------------------------------------------------------ */

export function LabelPrintWizardModal({
  open,
  onClose,
  allProducts,
  selectedIds,
  filteredProducts,
  preselectedOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  allProducts: InventoryProduct[];
  selectedIds: string[];
  filteredProducts: InventoryProduct[];
  preselectedOnly?: boolean;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(preselectedOnly ? 2 : 1);
  const [scope, setScope] = useState<'all' | 'selected' | 'search'>(
    preselectedOnly ? 'selected' : selectedIds.length > 0 ? 'selected' : 'all'
  );
  const [method, setMethod] = useState<'printer' | 'letter'>('printer');
  const [rollSize, setRollSize] = useState<'50x30' | '63x22' | 'custom'>('50x30');
  const [letterSize, setLetterSize] = useState<'large_10x3' | 'small_10x4'>('large_10x3');
  const [customW, setCustomW] = useState('50');
  const [customH, setCustomH] = useState('25');
  const [showPrice, setShowPrice] = useState(true);
  const [copies, setCopies] = useState(1);

  useEffect(() => {
    if (open) {
      setStep(preselectedOnly ? 2 : 1);
      setScope(preselectedOnly ? 'selected' : selectedIds.length > 0 ? 'selected' : 'all');
    }
  }, [open, preselectedOnly, selectedIds.length]);

  const targetProducts =
    scope === 'selected'
      ? allProducts.filter((p) => selectedIds.includes(p.id))
      : scope === 'search'
        ? filteredProducts
        : allProducts;

  const handlePrint = () => {
    const sizeDesc =
      method === 'printer'
        ? rollSize === '50x30'
          ? 'Rollo 50×30 mm'
          : rollSize === '63x22'
            ? 'Joyería cola de ratón 63×22 mm'
            : `Personalizado ${customW}×${customH} mm`
        : letterSize === 'large_10x3'
          ? 'Hoja Carta · 10 filas × 3 columnas'
          : 'Hoja Carta · 10 filas × 4 columnas';

    const cols = method === 'letter' ? (letterSize === 'large_10x3' ? 3 : 4) : 1;
    const rollW = rollSize === '50x30' ? 50 : rollSize === '63x22' ? 63 : Math.max(25, Number(customW) || 50);
    const rollH = rollSize === '50x30' ? 30 : rollSize === '63x22' ? 22 : Math.max(15, Number(customH) || 30);
    const pageCss =
      method === 'printer'
        ? `<style>@page{size:${rollW}mm ${rollH}mm;margin:1.5mm;} body{margin:0;padding:0;}</style>`
        : `<style>@page{size:letter;margin:8mm;}</style>`;

    const labelsHtml = targetProducts
      .flatMap((p) => Array.from({ length: copies }, () => p))
      .map((p) => {
        const codeValue = p.barcode || p.sku || p.id.slice(0, 12);
        const svg = renderCode128Svg(codeValue, { height: method === 'printer' ? 28 : 34, barWidth: 1.3 });
        const boxStyle =
          method === 'printer'
            ? `width:${rollW - 3}mm;min-height:${rollH - 3}mm;padding:2mm;text-align:center;page-break-after:always;box-sizing:border-box;`
            : `border:1px dashed #cbcbc7;border-radius:8px;padding:10px;text-align:center;break-inside:avoid;`;
        return `
      <div style="${boxStyle}">
        <div style="font-weight:700;font-size:11px;margin-bottom:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${p.name}</div>
        <div style="margin:3px auto;">${svg}</div>
        <div style="font-family:monospace;font-size:9px;color:#3f3f46;margin-top:2px;">${codeValue}</div>
        ${showPrice ? `<div style="font-weight:800;font-size:13px;margin-top:3px;">${formatMXN(getProductPublicPrice(p))}</div>` : ''}
      </div>`;
      })
      .join('');

    openPrintableDocument(
      `Etiquetas de Productos (${sizeDesc})`,
      `${pageCss}
       ${method === 'letter' ? `<p class="muted">Formato: <strong>${sizeDesc}</strong> · ${targetProducts.length} productos × ${copies} copia(s)</p>` : ''}
       <div style="${method === 'printer' ? 'display:block;' : `display:grid;grid-template-columns:repeat(${cols},1fr);gap:10px;margin-top:12px;`}">${labelsHtml}</div>`
    );
    onClose();
  };

  const titleByStep = {
    1: 'Selecciona Productos',
    2: 'Elige el método de impresión',
    3: 'Elige un Tamaño de Etiquetas',
    4: 'Vista Previa e Impresión',
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={titleByStep[step]}
      subtitle={`Paso ${step} de 4 · ${targetProducts.length} producto(s)`}
      maxWidth="max-w-xl"
      footer={
        <>
          {step > (preselectedOnly ? 2 : 1) ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              Volver
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              Cancelar
            </button>
          )}
          {step < 4 ? (
            <button
              type="button"
              disabled={targetProducts.length === 0}
              onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
              className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
            >
              Continuar
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Imprimir Etiquetas
            </button>
          )}
        </>
      }
    >
      {step === 1 && (
        <div className="space-y-2.5">
          {[
            { id: 'all' as const, label: 'Todos los productos', count: allProducts.length, disabled: false },
            {
              id: 'selected' as const,
              label: 'Productos seleccionados',
              count: selectedIds.length,
              disabled: selectedIds.length === 0,
            },
            {
              id: 'search' as const,
              label: 'Productos en tu búsqueda actual',
              count: filteredProducts.length,
              disabled: filteredProducts.length === 0,
            },
          ].map((opt) => (
            <label
              key={opt.id}
              className={`flex items-center justify-between p-3.5 rounded-xl border transition cursor-pointer ${
                opt.disabled
                  ? 'opacity-45 cursor-not-allowed border-carbon-100 bg-carbon-50/50'
                  : scope === opt.id
                    ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/30'
                    : 'border-carbon-200 hover:bg-carbon-50'
              }`}
            >
              <span className="flex items-center gap-3 text-sm font-medium text-carbon-900">
                <input
                  type="radio"
                  name="labelScope"
                  disabled={opt.disabled}
                  checked={scope === opt.id}
                  onChange={() => setScope(opt.id)}
                  className="accent-emerald-600"
                />
                {opt.label}
              </span>
              <span className="text-xs text-carbon-500 tabular-nums">({opt.count} productos)</span>
            </label>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMethod('printer')}
            className={`p-5 rounded-2xl border text-center transition cursor-pointer flex flex-col items-center gap-3 ${
              method === 'printer'
                ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                : 'border-carbon-200 hover:bg-carbon-50'
            }`}
          >
            <span className="h-12 w-12 rounded-2xl bg-carbon-950 text-emerald-400 flex items-center justify-center">
              <Barcode className="h-6 w-6" />
            </span>
            <div>
              <p className="text-sm font-bold text-carbon-950">Impresora de Etiquetas</p>
              <p className="text-xs text-carbon-500 mt-0.5">Térmica en rollo continuo</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMethod('letter')}
            className={`p-5 rounded-2xl border text-center transition cursor-pointer flex flex-col items-center gap-3 ${
              method === 'letter'
                ? 'border-emerald-500 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                : 'border-carbon-200 hover:bg-carbon-50'
            }`}
          >
            <span className="h-12 w-12 rounded-2xl bg-carbon-100 text-carbon-800 flex items-center justify-center">
              <Grid3X3 className="h-6 w-6" />
            </span>
            <div>
              <p className="text-sm font-bold text-carbon-950">Papel tamaño Carta</p>
              <p className="text-xs text-carbon-500 mt-0.5">Hojas adhesivas estándar</p>
            </div>
          </button>
        </div>
      )}

      {step === 3 && method === 'printer' && (
        <div className="space-y-2.5">
          {[
            { id: '50x30' as const, title: 'Etiquetas 50×30 mm', desc: 'Impresas en rollo de etiquetas estándar' },
            {
              id: '63x22' as const,
              title: 'Etiquetas para Joyería 63×22 mm',
              desc: 'Impresas en rollo de etiquetas cola de ratón',
            },
            {
              id: 'custom' as const,
              title: 'Etiquetas de Tamaño Personalizado',
              desc: 'Define ancho y alto en milímetros',
            },
          ].map((opt) => (
            <label
              key={opt.id}
              className={`block p-3.5 rounded-xl border cursor-pointer transition ${
                rollSize === opt.id
                  ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/30'
                  : 'border-carbon-200 hover:bg-carbon-50'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="rollSize"
                    checked={rollSize === opt.id}
                    onChange={() => setRollSize(opt.id)}
                    className="accent-emerald-600"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-carbon-950">{opt.title}</span>
                    <span className="block text-xs text-carbon-500">{opt.desc}</span>
                  </span>
                </span>
                <Barcode className="h-5 w-5 text-carbon-400 shrink-0" />
              </div>
              {opt.id === 'custom' && rollSize === 'custom' && (
                <div className="grid grid-cols-2 gap-3 mt-3 pl-7">
                  <div>
                    <label className="text-[11px] text-carbon-500">Ancho (mm)</label>
                    <input
                      type="number"
                      value={customW}
                      onChange={(e) => setCustomW(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-carbon-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-carbon-500">Alto (mm)</label>
                    <input
                      type="number"
                      value={customH}
                      onChange={(e) => setCustomH(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-carbon-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}
            </label>
          ))}
        </div>
      )}

      {step === 3 && method === 'letter' && (
        <div className="space-y-2.5">
          {[
            { id: 'large_10x3' as const, title: 'Etiquetas Grandes', desc: 'Impresas en hoja de 10 filas y 3 columnas' },
            { id: 'small_10x4' as const, title: 'Etiquetas Chicas', desc: 'Impresas en hoja de 10 filas y 4 columnas' },
          ].map((opt) => (
            <label
              key={opt.id}
              className={`flex items-center justify-between p-4 rounded-xl border cursor-pointer transition ${
                letterSize === opt.id
                  ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/30'
                  : 'border-carbon-200 hover:bg-carbon-50'
              }`}
            >
              <span className="flex items-center gap-3">
                <input
                  type="radio"
                  name="letterSize"
                  checked={letterSize === opt.id}
                  onChange={() => setLetterSize(opt.id)}
                  className="accent-emerald-600"
                />
                <span>
                  <span className="block text-sm font-semibold text-carbon-950">{opt.title}</span>
                  <span className="block text-xs text-carbon-500">{opt.desc}</span>
                </span>
              </span>
              <Grid3X3 className="h-5 w-5 text-carbon-400 shrink-0" />
            </label>
          ))}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-carbon-50 border border-carbon-200/70">
            <label className="flex items-center gap-2 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="accent-emerald-600"
              />
              Incluir precio de venta
            </label>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-carbon-500">Copias por producto:</span>
              <input
                type="number"
                min={1}
                max={50}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 rounded-lg border border-carbon-200 bg-white px-2 py-1 text-xs text-center font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto p-1">
            {targetProducts.slice(0, 9).map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-dashed border-carbon-300 bg-white p-3 text-center shadow-xs"
              >
                <p className="text-[11px] font-bold text-carbon-900 truncate">{p.name}</p>
                <div
                  className="my-1.5 flex items-center justify-center px-1"
                  dangerouslySetInnerHTML={{
                    __html: renderCode128Svg(p.barcode || p.sku || p.id.slice(0, 12), { height: 28, barWidth: 1.2 }),
                  }}
                />
                <p className="text-[10px] font-mono text-carbon-500">{p.barcode || p.sku || 'SIN-COD'}</p>
                {showPrice && (
                  <p className="text-xs font-extrabold text-carbon-950 mt-1 tabular-nums">
                    {formatMXN(getProductPublicPrice(p))}
                  </p>
                )}
              </div>
            ))}
          </div>
          {targetProducts.length > 9 && (
            <p className="text-[11px] text-center text-carbon-500">
              +{targetProducts.length - 9} producto(s) adicionales listos para imprimir.
            </p>
          )}
        </div>
      )}
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* ExportProductsModal & ImportProductsModal (Página 10)               */
/* ------------------------------------------------------------------ */

export function ExportProductsModal({
  open,
  onClose,
  allProducts,
  selectedIds,
  filteredProducts,
  onExported,
}: {
  open: boolean;
  onClose: () => void;
  allProducts: InventoryProduct[];
  selectedIds: string[];
  filteredProducts: InventoryProduct[];
  onExported: (msg: string) => void;
}) {
  const [scope, setScope] = useState<'all' | 'selected' | 'search'>('all');

  const list =
    scope === 'selected'
      ? allProducts.filter((p) => selectedIds.includes(p.id))
      : scope === 'search'
        ? filteredProducts
        : allProducts;

  const handleDownload = () => {
    downloadCsv(
      `puntualpos-productos-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Nombre', 'Tipo', 'SKU', 'Código de Barras', 'Categoría', 'Marca', 'Unidad', 'Costo', 'Precio Público', 'Stock Total'],
      list.map((p) => [
        p.name,
        p.type,
        p.sku,
        p.barcode,
        p.category,
        p.brand,
        p.unit,
        p.cost,
        getProductPublicPrice(p),
        getProductTotalStock(p),
      ])
    );
    onExported(`Se descargaron ${list.length} productos en formato Excel/CSV.`);
    onClose();
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Descargar productos en Excel"
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={list.length === 0}
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Descargar Productos
          </button>
        </>
      }
    >
      <div className="space-y-2.5">
        {[
          { id: 'all' as const, label: 'Todos los productos', count: allProducts.length, disabled: false },
          {
            id: 'selected' as const,
            label: 'Productos seleccionados',
            count: selectedIds.length,
            disabled: selectedIds.length === 0,
          },
          {
            id: 'search' as const,
            label: 'Productos en tu búsqueda actual',
            count: filteredProducts.length,
            disabled: filteredProducts.length === 0,
          },
        ].map((opt) => (
          <label
            key={opt.id}
            className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition ${
              opt.disabled
                ? 'opacity-45 cursor-not-allowed border-carbon-100 bg-carbon-50/50'
                : scope === opt.id
                  ? 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/30'
                  : 'border-carbon-200 hover:bg-carbon-50'
            }`}
          >
            <span className="flex items-center gap-3 text-sm font-medium text-carbon-900">
              <input
                type="radio"
                name="exportScope"
                disabled={opt.disabled}
                checked={scope === opt.id}
                onChange={() => setScope(opt.id)}
                className="accent-emerald-600"
              />
              {opt.label}
            </span>
            <span className="text-xs text-carbon-500 tabular-nums">({opt.count} productos)</span>
          </label>
        ))}
      </div>
    </ResponsiveModal>
  );
}

export function ImportProductsModal({
  open,
  onClose,
  onOpenExport,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onOpenExport: () => void;
  onImported: (msg: string) => void;
}) {
  const { products, addProduct, updateProduct } = useInventory();
  const { branchList, defaultBranch } = useTenantBranches();
  const [step, setStep] = useState<'options' | 'upload'>('options');
  const [fileName, setFileName] = useState('');
  const [parsedCount, setParsedCount] = useState(0);
  const [pendingRows, setPendingRows] = useState<string[][]>([]);

  useEffect(() => {
    if (open) {
      setStep('options');
      setFileName('');
      setParsedCount(0);
      setPendingRows([]);
    }
  }, [open]);

  const downloadTemplate = (kind: 'basica' | 'variantes' | 'lotes') => {
    const headers =
      kind === 'basica'
        ? ['Nombre', 'SKU', 'CodigoBarras', 'Categoria', 'Costo', 'PrecioVenta', 'Existencias']
        : kind === 'variantes'
          ? ['Nombre', 'SKU', 'Atributo', 'Valores', 'Categoria', 'Costo', 'PrecioVenta', 'Existencias']
          : ['Nombre', 'SKU', 'Lote', 'Caducidad', 'Categoria', 'Costo', 'PrecioVenta', 'Existencias'];
    const sample =
      kind === 'basica'
        ? [['Refresco Naranja 600ml', 'REF-600', '7501055311122', 'Bebidas', '14.50', '22.00', '48']]
        : kind === 'variantes'
          ? [['Playera Básica Algodón', 'PLA-001', 'Talla', 'S|M|L', 'Ropa', '95.00', '189.00', '30']]
          : [['Yogurt Natural 1L', 'YOG-1L', 'LOT-2026A', '2027-02-15', 'Lácteos', '32.00', '48.00', '24']];
    downloadCsv(`plantilla-${kind}-puntualpos.csv`, headers, sample);
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const dataRows = lines.slice(1).map((l) => parseCsvLine(l));
      setPendingRows(dataRows);
      setParsedCount(dataRows.length);
    };
    reader.readAsText(file);
  };

  const confirmImport = () => {
    if (pendingRows.length === 0) {
      onImported('Selecciona un archivo CSV con al menos un producto para importar.');
      return;
    }
    let created = 0;
    let updated = 0;
    for (const r of pendingRows) {
      const name = r[0];
      if (!name) continue;
      const skuVal = r[1] || `SKU-${Date.now().toString().slice(-4)}-${created}`;
      const barcodeVal = r[2] || '';
      const cost = Number(r[r.length - 3]) || 0;
      const price = Number(r[r.length - 2]) || 0;
      const qty = Number(r[r.length - 1]) || 0;
      const existing = products.find(
        (p) =>
          (skuVal && p.sku && p.sku.toLowerCase() === skuVal.toLowerCase()) ||
          (barcodeVal && p.barcode && p.barcode === barcodeVal)
      );
      if (existing) {
        updateProduct(existing.id, {
          name,
          cost: cost > 0 ? cost : existing.cost,
          priceLists:
            price > 0
              ? existing.priceLists.map((pl, idx) => (idx === 0 ? { ...pl, price } : pl))
              : existing.priceLists,
        });
        updated++;
        continue;
      }
      addProduct({
        type: 'producto',
        name,
        sku: skuVal,
        barcode: barcodeVal,
        category: r[3] || 'General',
        brand: 'Sin marca',
        unit: 'Unidad',
        accent: 'bg-emerald-600',
        sellInPos: true,
        showInCatalog: true,
        requiresPrescription: false,
        trackStock: true,
        trackLots: false,
        allowManufacturing: false,
        chargeTaxes: true,
        iva: '16',
        ieps: 'none',
        cost,
        costIncludesTax: true,
        priceLists: [{ id: 'pl-pub', name: 'Público', price }],
        stockByBranch: branchList.map((b, idx) => ({
          branch: b,
          quantity: idx === 0 ? qty : 0,
          reserved: 0,
          minStock: 5,
        })),
      });
      created++;
    }
    onImported(
      `Importación completada: ${created} producto(s) creado(s)${updated > 0 ? ` y ${updated} actualizado(s)` : ''}.`
    );
    onClose();
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Importar Productos"
      maxWidth="max-w-2xl"
      footer={
        step === 'options' ? (
          <button
            type="button"
            onClick={() => setStep('upload')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors cursor-pointer"
          >
            Importar Productos <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setStep('options')}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              Volver
            </button>
            <button
              type="button"
              onClick={confirmImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" /> Confirmar Importación
            </button>
          </>
        )
      }
    >
      {step === 'options' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-sky-50/70 border border-sky-200/70 p-4 space-y-3">
            <div>
              <h4 className="font-display text-sm font-bold text-carbon-950">Crear Productos</h4>
              <p className="text-xs text-carbon-600 mt-1">
                Descarga alguna de las siguientes plantillas, ingresa tus productos y súbela en el paso siguiente.
              </p>
            </div>
            <div className="space-y-1.5 pt-1">
              {[
                { label: 'Plantilla Básica', kind: 'basica' as const },
                { label: 'Plantilla con Variantes', kind: 'variantes' as const },
                { label: 'Plantilla con Lotes y Caducidades', kind: 'lotes' as const },
              ].map((t) => (
                <button
                  key={t.kind}
                  type="button"
                  onClick={() => downloadTemplate(t.kind)}
                  className="w-full flex items-center gap-2 text-xs font-semibold text-sky-700 hover:text-sky-900 py-1 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setStep('upload')}
                className="w-full flex items-center gap-2 text-xs font-semibold text-emerald-700 hover:text-emerald-900 py-1 pt-2 border-t border-sky-200/60 cursor-pointer"
              >
                <ArrowRight className="h-3.5 w-3.5" /> Continuar sin Excel
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/70 p-4 flex flex-col justify-between">
            <div>
              <h4 className="font-display text-sm font-bold text-carbon-950">Editar Productos</h4>
              <p className="text-xs text-carbon-600 mt-1">
                Descarga un Excel con tus productos actuales, edítalo y súbelo en el paso siguiente para actualizar en masa.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExport();
              }}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5" /> Ver opciones de descarga
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 p-8 rounded-2xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 bg-carbon-50/50 cursor-pointer transition">
            <span className="h-11 w-11 rounded-2xl bg-white shadow-sm ring-1 ring-carbon-200 flex items-center justify-center text-emerald-600">
              {fileName ? <FileSpreadsheet className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
            </span>
            <span className="text-sm font-semibold text-carbon-900">
              {fileName ? fileName : 'Selecciona tu archivo CSV o Excel'}
            </span>
            <span className="text-xs text-carbon-500">
              {parsedCount > 0
                ? `${parsedCount} fila(s) detectadas y listas para importar`
                : 'O presiona Confirmar Importación para cargar un producto de ejemplo'}
            </span>
            <input
              type="file"
              accept=".csv,.txt"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="hidden"
            />
          </label>
          <div className="flex items-center gap-2 p-3 rounded-xl bg-carbon-50 text-xs text-carbon-600">
            <Package className="h-4 w-4 text-emerald-600 shrink-0" />
            Los productos importados se asignarán inicialmente a {defaultBranch} y estarán disponibles de inmediato en Caja.
          </div>
        </div>
      )}
    </ResponsiveModal>
  );
}
