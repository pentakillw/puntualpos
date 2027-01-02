import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  Barcode,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Factory,
  ImagePlus,
  Layers,
  MapPin,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../data/authStore';
import { uploadPublicAsset } from '../../lib/supabaseStorage';
import {
  IEPS_OPTIONS,
  IVA_OPTIONS,
  computeMarginAndProfit,
  downloadCsv,
  formatMXN,
  formatShortDate,
  getProductMinStock,
  getProductAvailableStock,
  getProductPublicPrice,
  getProductReservedStock,
  getProductTotalStock,
  useInventory,
  type BranchName,
  type IepsOptionValue,
  type InventoryProduct,
  type IvaOptionValue,
  type PriceListEntry,
  type ProductType,
  type ProductVariant,
  type RecipeItem,
} from '../../data/inventoryStore';
import {
  ConfirmModal,
  ExportProductsModal,
  FilterDrawer,
  ImportProductsModal,
  LabelPrintWizardModal,
  ProductAvatar,
  ProductSearchDropdown,
  ResponsiveModal,
} from './ui';
import { usePreferences, useTenantBranches } from '../../data/preferencesStore';
import { BarcodeScannerModal } from './BarcodeScannerModal';

/* ------------------------------------------------------------------ */
/* Modal: Crear Producto / Servicio Rápido (Páginas 2–3)               */
/* ------------------------------------------------------------------ */

export function QuickCreateProductModal({
  open,
  initialType = 'producto',
  onClose,
  onGoToFullEditor,
  onCreated,
}: {
  open: boolean;
  initialType?: 'producto' | 'servicio';
  onClose: () => void;
  onGoToFullEditor?: (draft: Partial<InventoryProduct>) => void;
  onCreated?: (product: InventoryProduct) => void;
}) {
  const { products, addProduct, addCategory, categories } = useInventory();
  const { productPrefs, priceListsPrefs, updateDevices } = usePreferences();
  const { branchList } = useTenantBranches();
  const [type, setType] = useState<'producto' | 'servicio'>(initialType);
  const [name, setName] = useState('');
  const [stock, setStock] = useState('0');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [category, setCategory] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [costIncludesTax, setCostIncludesTax] = useState(true);
  const [embeddedFullDraft, setEmbeddedFullDraft] = useState<Partial<InventoryProduct> | null>(null);

  const reset = () => {
    setName('');
    setStock('0');
    setSku('');
    setBarcode('');
    setCategory('');
    setAddingCategory(false);
    setNewCategoryInput('');
    setQuickError(null);
    setPrice('');
    setCost('');
    setCostIncludesTax(true);
  };

  useEffect(() => {
    if (open) {
      setType(initialType);
      setEmbeddedFullDraft(null);
      setQuickError(null);
    } else {
      reset();
    }
  }, [open, initialType]);

  const numPrice = Math.max(0, Number(price) || 0);
  const numCost = Math.max(0, Number(cost) || 0);
  const defaultChargeTaxes = productPrefs.defaultChargeTaxes ?? true;
  const defaultIva = productPrefs.defaultIva ?? '16';
  const defaultIeps = productPrefs.defaultIeps ?? 'none';
  const { margin, profit } = computeMarginAndProfit(numPrice, numCost, {
    costIncludesTax,
    chargeTaxes: defaultChargeTaxes,
    iva: defaultIva,
    ieps: defaultIeps,
  });

  const handleSave = () => {
    setQuickError(null);
    if (!name.trim()) {
      setQuickError('Ingresa el nombre del producto.');
      return;
    }
    const cleanBarcode = barcode.trim();
    const cleanSku = sku.trim();
    if (cleanBarcode) {
      const dup = products.find((p) => p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase());
      if (dup) {
        setQuickError(`El código de barras "${cleanBarcode}" ya pertenece a "${dup.name}".`);
        return;
      }
    }
    if (cleanSku) {
      const dup = products.find((p) => p.sku && p.sku.trim().toLowerCase() === cleanSku.toLowerCase());
      if (dup) {
        setQuickError(`El SKU "${cleanSku}" ya pertenece a "${dup.name}".`);
        return;
      }
    }
    const rawQty = Number(stock) || 0;
    const finalQty = productPrefs.allowNegativeStock ? rawQty : Math.max(0, rawQty);
    const activeBranchTarget =
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('puntual_active_branch')) ||
      branchList[0];
    const orgLists = priceListsPrefs.lists;
    const initialPriceLists: PriceListEntry[] =
      orgLists.length > 0
        ? orgLists.map((l, idx) => ({ id: l.id, name: l.name, price: idx === 0 ? numPrice : 0 }))
        : [{ id: 'pl-pub', name: 'Público', price: numPrice }];

    const created = addProduct({
      type,
      name: name.trim(),
      sku: cleanSku || `${type === 'servicio' ? 'SRV' : 'PRD'}-${Date.now().toString().slice(-4)}`,
      barcode: cleanBarcode,
      category: category.trim() || (type === 'servicio' ? 'Servicios' : 'General'),
      brand: 'Sin marca',
      unit: type === 'servicio' ? 'Servicio' : 'Unidad',
      accent: type === 'servicio' ? 'bg-emerald-600' : 'bg-carbon-900',
      sellInPos: true,
      showInCatalog: true,
      requiresPrescription: false,
      trackStock: type === 'producto',
      trackLots: false,
      allowManufacturing: false,
      chargeTaxes: defaultChargeTaxes,
      iva: defaultIva,
      ieps: defaultIeps,
      cost: numCost,
      costIncludesTax,
      priceLists: initialPriceLists,
      stockByBranch: branchList.map((b, i) => ({
        branch: b,
        quantity:
          type === 'producto' && (b === activeBranchTarget || (!branchList.includes(activeBranchTarget) && i === 0))
            ? finalQty
            : 0,
        reserved: 0,
        minStock: 5,
      })),
    });
    onCreated?.(created);
    reset();
    onClose();
  };

  const handleFullEditor = () => {
    const activeBranchTarget =
      (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('puntual_active_branch')) ||
      branchList[0];
    const rawQty = Number(stock) || 0;
    const finalQty = productPrefs.allowNegativeStock ? rawQty : Math.max(0, rawQty);
    const draft: Partial<InventoryProduct> = {
      type,
      name: name.trim(),
      sku: sku.trim(),
      barcode: barcode.trim(),
      category: category.trim(),
      cost: numCost,
      costIncludesTax,
      priceLists: [{ id: 'pl-pub', name: 'Público', price: numPrice }],
      stockByBranch: branchList.map((b, i) => ({
        branch: b,
        quantity:
          type === 'producto' && (b === activeBranchTarget || (!branchList.includes(activeBranchTarget) && i === 0))
            ? finalQty
            : 0,
        reserved: 0,
        minStock: 0,
      })),
    };
    if (onGoToFullEditor) {
      onGoToFullEditor(draft);
      reset();
      onClose();
      return;
    }
    setEmbeddedFullDraft(draft);
  };

  if (embeddedFullDraft) {
    return (
      <ResponsiveModal
        open={open}
        onClose={() => {
          setEmbeddedFullDraft(null);
          onClose();
        }}
        title={embeddedFullDraft.type === 'servicio' ? 'Agregar Servicio (Editor Completo)' : 'Agregar Producto (Editor Completo)'}
        subtitle="Todas las opciones avanzadas del catálogo, sin salir de tu flujo actual."
        maxWidth="max-w-4xl"
      >
        <ProductFullEditor
          initialProduct={embeddedFullDraft}
          mode="create"
          embedded
          onCancel={() => setEmbeddedFullDraft(null)}
          onSaved={(saved) => {
            onCreated?.(saved);
            setEmbeddedFullDraft(null);
            reset();
            onClose();
          }}
        />
      </ResponsiveModal>
    );
  }

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Crear Producto Rápido"
      subtitle="Agrega un artículo en segundos o pasa al editor completo."
      maxWidth="max-w-lg"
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
            disabled={!name.trim()}
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            Crear {type === 'servicio' ? 'Servicio' : 'Producto'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Tipo */}
        <div>
          <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Tipo</label>
          <div className="inline-flex rounded-xl bg-carbon-100 p-1">
            {(['producto', 'servicio'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  type === t ? 'bg-white text-carbon-950 shadow-xs ring-1 ring-carbon-950/10' : 'text-carbon-500 hover:text-carbon-800'
                }`}
              >
                {t === 'producto' ? 'Producto' : 'Servicio'}
              </button>
            ))}
          </div>
        </div>

        {/* Nombre + Existencias o SKU */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">
              Nombre <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={type === 'servicio' ? 'Ej: Reparación de celulares' : 'Ej: Jabón de mano'}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm text-carbon-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              autoFocus
            />
          </div>

          {type === 'producto' ? (
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Existencias</label>
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 pr-16 text-sm text-carbon-950 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-carbon-400">Unidad</span>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">SKU</label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm text-carbon-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
          )}
        </div>

        {/* Código de barras + Categoría */}
        {quickError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            {quickError}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Código de barras</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (barcode.trim()) updateDevices({ lastScannedBarcode: barcode.trim() });
                  }
                }}
                placeholder="Escanea o escribe"
                className="flex-1 min-w-0 rounded-xl border border-carbon-200 px-3 py-2 text-sm text-carbon-950 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                title="Escanear código de barras"
                className="px-2.5 rounded-xl border border-carbon-200 bg-carbon-50 hover:bg-emerald-50 hover:border-emerald-300 text-carbon-700 hover:text-emerald-700 flex items-center justify-center cursor-pointer"
              >
                <Barcode className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Categoría</label>
            <select
              value={category}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setAddingCategory(true);
                } else {
                  setCategory(e.target.value);
                  setAddingCategory(false);
                }
              }}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm text-carbon-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            >
              <option value="">{type === 'servicio' ? 'Servicios (por defecto)' : 'General (por defecto)'}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__new__">+ Crear nueva categoría…</option>
            </select>
            {addingCategory && (
              <div className="flex gap-1.5 mt-1.5">
                <input
                  type="text"
                  value={newCategoryInput}
                  onChange={(e) => setNewCategoryInput(e.target.value)}
                  placeholder="Nombre de categoría"
                  className="flex-1 rounded-lg border border-carbon-200 px-2.5 py-1 text-xs"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newCategoryInput.trim();
                    if (clean) {
                      addCategory(clean);
                      setCategory(clean);
                    }
                    setNewCategoryInput('');
                    setAddingCategory(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Agregar
                </button>
              </div>
            )}
          </div>
        </div>
        <BarcodeScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onDetected={(code) => {
            setBarcode(code);
            updateDevices({ lastScannedBarcode: code });
          }}
        />

        {/* Precio y Costo */}
        <div className="rounded-2xl bg-carbon-50/80 border border-carbon-950/[0.06] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Precio de venta</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-carbon-400">$</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-carbon-200 bg-white pl-7 pr-16 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-carbon-400">por Unidad</span>
              </div>
              <p className="text-[10px] text-carbon-400 mt-1">Incluyendo impuestos</p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-carbon-700">Costo</label>
                <button
                  type="button"
                  onClick={() => setCostIncludesTax((v) => !v)}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  {costIncludesTax ? 'neto (con imp.)' : 'sin impuestos'}
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-carbon-400">$</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-carbon-200 bg-white pl-7 pr-16 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-carbon-400">por Unidad</span>
              </div>
              <p className="text-[10px] text-carbon-400 mt-1">
                {numPrice > 0 && numCost > 0
                  ? `Margen: ${margin}% · Ganancia: ${formatMXN(profit)}`
                  : costIncludesTax
                    ? 'Incluyendo impuestos'
                    : 'Sin impuestos'}
              </p>
            </div>
          </div>
        </div>

        {/* Ir al Editor Completo — SIEMPRE disponible en cualquier zona */}
        <button
          type="button"
          onClick={handleFullEditor}
          className="w-full flex items-center justify-between p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 hover:bg-emerald-50 transition cursor-pointer text-left"
        >
          <div>
            <p className="text-xs font-bold text-carbon-950">Más Opciones</p>
            <p className="text-[11px] text-carbon-600 mt-0.5">
              {type === 'servicio'
                ? 'Para agregar Fotos, Descripción, Impuestos, Clave SAT, etc.'
                : 'Para editar Impuestos, Unidades, Lotes, Talles, Colores, Fabricación, etc.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0 ml-2">
            Ir al Editor Completo <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* Editor Completo: Producto, Servicio y Kit (Páginas 4–9)             */
/* ------------------------------------------------------------------ */

const ACCENT_CHOICES = [
  'bg-carbon-900',
  'bg-emerald-600',
  'bg-amber-500',
  'bg-sky-600',
  'bg-orange-600',
  'bg-rose-600',
  'bg-teal-600',
  'bg-indigo-600',
];

function ProductFullEditor({
  initialProduct,
  mode,
  embedded = false,
  onCancel,
  onSaved,
}: {
  initialProduct?: Partial<InventoryProduct>;
  mode: 'create' | 'edit';
  embedded?: boolean;
  onCancel: () => void;
  onSaved: (p: InventoryProduct, msg: string) => void;
}) {
  const { products, addProduct, updateProduct, allUnits, addCustomUnit, categories, addCategory, brands, addBrand } = useInventory();
  const { priceListsPrefs, salesConfig, productPrefs, updateDevices, cashSecurity, hasPermission, verifySecurityPin } = usePreferences();
  const { branchList } = useTenantBranches();

  const canViewCost = hasPermission('productos.ver_costo');
  const canEditCost = hasPermission('productos.editar_costo');
  const canEditStock = hasPermission('productos.editar_existencias');

  const [type, setType] = useState<ProductType>(initialProduct?.type ?? 'producto');
  const [name, setName] = useState(initialProduct?.name ?? '');
  const [barcode, setBarcode] = useState(initialProduct?.barcode ?? '');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [sku, setSku] = useState(initialProduct?.sku ?? '');
  const [sellInPos, setSellInPos] = useState(initialProduct?.sellInPos ?? true);
  const [showInCatalog, setShowInCatalog] = useState(initialProduct?.showInCatalog ?? true);
  const [requiresPrescription, setRequiresPrescription] = useState(initialProduct?.requiresPrescription ?? false);
  const [imageUrl, setImageUrl] = useState(initialProduct?.imageUrl ?? '');
  const [accent, setAccent] = useState(initialProduct?.accent ?? 'bg-carbon-900');

  const [unit, setUnit] = useState(initialProduct?.unit ?? (type === 'servicio' ? 'Servicio' : 'Unidad'));
  const [newUnitInput, setNewUnitInput] = useState('');
  const [addingUnit, setAddingUnit] = useState(false);
  const [category, setCategory] = useState(initialProduct?.category ?? '');
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [brand, setBrand] = useState(initialProduct?.brand ?? '');
  const [addingBrand, setAddingBrand] = useState(false);
  const [newBrandInput, setNewBrandInput] = useState('');
  const [location, setLocation] = useState(initialProduct?.location ?? '');
  const [showLocation, setShowLocation] = useState(Boolean(initialProduct?.location));
  const [description, setDescription] = useState(initialProduct?.description ?? '');

  const [trackStock, setTrackStock] = useState(initialProduct?.trackStock ?? type === 'producto');
  const [trackLots, setTrackLots] = useState(initialProduct?.trackLots ?? false);
  const [stockByBranch, setStockByBranch] = useState(() => {
    const existing = initialProduct?.stockByBranch ?? [];
    const byName = new Map(existing.map((b) => [b.branch, b]));
    return branchList.map((b) => byName.get(b) ?? { branch: b, quantity: 0, reserved: 0, minStock: 0 });
  });

  const [chargeTaxes, setChargeTaxes] = useState(
    initialProduct?.chargeTaxes ?? productPrefs.defaultChargeTaxes ?? true
  );
  const [iva, setIva] = useState<IvaOptionValue>(
    initialProduct?.iva ?? productPrefs.defaultIva ?? '16'
  );
  const [ieps, setIeps] = useState<IepsOptionValue>(
    initialProduct?.ieps ?? productPrefs.defaultIeps ?? 'none'
  );
  const [lots, setLots] = useState(initialProduct?.lots ?? []);
  const [unitSatKey, setUnitSatKey] = useState(
    initialProduct?.unitSatKey ?? (type === 'servicio' ? 'E48 - Unidad de servicio' : 'H87 - Pieza')
  );
  const [newLotNumber, setNewLotNumber] = useState('');
  const [newLotExpires, setNewLotExpires] = useState('');
  const [newLotQty, setNewLotQty] = useState('1');
  const [newLotBranch, setNewLotBranch] = useState(branchList[0] ?? 'Sucursal Centro');
  const [uploadingImage, setUploadingImage] = useState(false);

  const [variants, setVariants] = useState<ProductVariant[]>(initialProduct?.variants ?? []);
  const [variantDrafts, setVariantDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const v of initialProduct?.variants ?? []) {
      map[v.id] = v.values.join(', ');
    }
    return map;
  });
  const [allowManufacturing, setAllowManufacturing] = useState(initialProduct?.allowManufacturing ?? false);
  const [recipe, setRecipe] = useState<RecipeItem[]>(initialProduct?.manufacturingRecipe ?? []);
  const [recipeQuery, setRecipeQuery] = useState('');

  // Kit
  const [kitItems, setKitItems] = useState<RecipeItem[]>(initialProduct?.kitItems ?? []);
  const [kitProdQuery, setKitProdQuery] = useState('');
  const [kitBillingMode, setKitBillingMode] = useState<'separate' | 'single'>(
    initialProduct?.kitBillingMode ?? 'separate'
  );

  const [cost, setCost] = useState(String(initialProduct?.cost ?? 0));
  const [costIncludesTax, setCostIncludesTax] = useState(initialProduct?.costIncludesTax ?? true);
  const [priceLists, setPriceLists] = useState<PriceListEntry[]>(() => {
    const existing = initialProduct?.priceLists ?? [];
    const orgLists = priceListsPrefs.lists;
    if (existing.length === 0) {
      return orgLists.length > 0
        ? orgLists.map((l) => ({ id: l.id, name: l.name, price: 0 }))
        : [{ id: 'pl-pub', name: 'Público', price: 0 }];
    }
    // Fusionar listas existentes del producto con cualquier nueva lista de la organización
    const merged: PriceListEntry[] = [...existing];
    for (const ol of orgLists) {
      if (!merged.some((m) => m.name === ol.name || m.id === ol.id)) {
        merged.push({ id: ol.id, name: ol.name, price: 0 });
      }
    }
    return merged;
  });
  const [satKey, setSatKey] = useState(initialProduct?.satKey ?? '');
  const [pinPromptOpen, setPinPromptOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const physicalProducts = products.filter((p) => p.type === 'producto' && p.id !== initialProduct?.id);

  // Costo calculado automáticamente si es kit
  const computedKitCost = kitItems.reduce((sum, ki) => {
    const prod = products.find((p) => p.id === ki.productId);
    return sum + (prod?.cost ?? 0) * ki.quantity;
  }, 0);

  const effectiveCost = type === 'kit' ? computedKitCost : Math.max(0, Number(cost) || 0);

  const { organizationId } = useAuth();

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setUploadingImage(true);
    try {
      const res = await uploadPublicAsset(organizationId, 'products', file);
      if (!res.ok || !res.url) {
        setFormError(res.error || 'No se pudo subir la imagen.');
        return;
      }
      setImageUrl(res.url);
    } finally {
      setUploadingImage(false);
    }
  };

  const [formError, setFormError] = useState<string | null>(null);

  const commitProductSave = () => {
    const cleanBarcode = barcode.trim();
    const cleanSku = sku.trim();
    // Parsear variantes desde variantDrafts para no perder comas ni valores sin blur
    const parsedVariants: ProductVariant[] =
      type === 'producto'
        ? variants
            .map((v) => {
              const raw = variantDrafts[v.id] !== undefined ? variantDrafts[v.id] : v.values.join(', ');
              const vals = raw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              return { ...v, attribute: v.attribute.trim(), values: vals };
            })
            .filter((v) => v.attribute && v.values.length > 0)
        : [];

    // Preservar configuración de fabricación si la sección está oculta en Preferencias
    const finalAllowManufacturing =
      type !== 'producto'
        ? false
        : productPrefs.showManufacturingSection
          ? allowManufacturing
          : Boolean(initialProduct?.allowManufacturing);

    const finalManufacturingRecipe =
      type !== 'producto'
        ? undefined
        : productPrefs.showManufacturingSection
          ? allowManufacturing
            ? recipe
            : undefined
          : initialProduct?.manufacturingRecipe;

    const payload: Omit<InventoryProduct, 'id' | 'createdAt'> = {
      type,
      name: name.trim(),
      sku: cleanSku || `${type.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
      barcode: cleanBarcode,
      category: category.trim() || (type === 'servicio' ? 'Servicios' : type === 'kit' ? 'Kits' : 'General'),
      brand: brand.trim() || 'Sin marca',
      unit,
      location: type === 'producto' && showLocation ? location.trim() : undefined,
      description: description.trim() || undefined,
      accent,
      imageUrl: imageUrl || undefined,
      sellInPos,
      showInCatalog,
      requiresPrescription,
      trackStock: type === 'producto' ? trackStock : false,
      trackLots: type === 'producto' ? trackLots : false,
      allowManufacturing: finalAllowManufacturing,
      chargeTaxes,
      iva,
      ieps,
      cost: effectiveCost,
      costIncludesTax,
      priceLists,
      satKey: satKey.trim() || undefined,
      unitSatKey: unitSatKey.trim() || undefined,
      stockByBranch,
      variants: parsedVariants,
      lots: type === 'producto' && trackLots ? lots : undefined,
      manufacturingRecipe: finalManufacturingRecipe,
      kitItems: type === 'kit' ? kitItems : undefined,
      kitBillingMode: type === 'kit' ? kitBillingMode : undefined,
    };

    if (mode === 'edit' && initialProduct?.id) {
      updateProduct(initialProduct.id, payload);
      onSaved({ ...(initialProduct as InventoryProduct), ...payload }, `Cambios guardados en "${payload.name}".`);
    } else {
      const created = addProduct(payload);
      onSaved(created, `${type === 'kit' ? 'Kit' : type === 'servicio' ? 'Servicio' : 'Producto'} "${created.name}" creado con éxito.`);
    }
  };

  const handleSubmit = () => {
    setFormError(null);
    if (!name.trim()) {
      setFormError('Ingresa el nombre del producto.');
      return;
    }
    if (type === 'kit' && kitItems.length === 0) {
      setFormError('Agrega al menos un producto componente al Kit antes de guardar.');
      return;
    }
    const cleanBarcode = barcode.trim();
    const cleanSku = sku.trim();
    if (cleanBarcode) {
      const dupBarcode = products.find(
        (p) => p.id !== initialProduct?.id && p.barcode && p.barcode.trim().toLowerCase() === cleanBarcode.toLowerCase()
      );
      if (dupBarcode) {
        setFormError(`El código de barras "${cleanBarcode}" ya está asignado al producto "${dupBarcode.name}".`);
        return;
      }
    }
    if (cleanSku) {
      const dupSku = products.find(
        (p) => p.id !== initialProduct?.id && p.sku && p.sku.trim().toLowerCase() === cleanSku.toLowerCase()
      );
      if (dupSku) {
        setFormError(`El código interno (SKU) "${cleanSku}" ya existe en "${dupSku.name}".`);
        return;
      }
    }
    // Validar margen mínimo si está activado en Preferencias -> Ventas (sin bypass por precio 0)
    if (salesConfig.enforceMinMargin && effectiveCost > 0) {
      const belowMargin = priceLists.find((pl, idx) => {
        if (idx === 0 && pl.price <= 0) return true;
        if (pl.price <= 0) return false;
        const { margin } = computeMarginAndProfit(pl.price, effectiveCost, {
          costIncludesTax,
          chargeTaxes,
          iva,
          ieps,
        });
        return margin < salesConfig.minMarginPercent;
      });
      if (belowMargin) {
        setFormError(
          `El precio de la lista "${belowMargin.name}" está por debajo del margen mínimo configurado (${salesConfig.minMarginPercent}%). Ajusta el precio o desactiva la restricción en Preferencias → Ventas.`
        );
        return;
      }
    }
    // Validar PIN Maestro si está activado en Preferencias -> Seguridad de Caja
    if (mode === 'edit' && cashSecurity.requireMasterPinForProductEdit && !pinPromptOpen) {
      setPinInput('');
      setPinError(null);
      setPinPromptOpen(true);
      return;
    }
    commitProductSave();
  };

  const titleLabel =
    mode === 'edit'
      ? `Editar ${type === 'kit' ? 'Kit' : type === 'servicio' ? 'Servicio' : 'Producto'}`
      : type === 'kit'
        ? 'Agregar Kit'
        : type === 'servicio'
          ? 'Agregar Servicio'
          : 'Agregar Producto';

  return (
    <div className={embedded ? 'space-y-4 pb-2' : 'space-y-5 pb-20'}>
      {formError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2">
          <span>{formError}</span>
          <button type="button" onClick={() => setFormError(null)} className="text-rose-500 hover:text-rose-800 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* Header */}
      {!embedded && (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              aria-label="Volver"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="font-display text-lg sm:text-xl font-bold text-carbon-950">{titleLabel}</h1>
              <p className="text-xs text-carbon-500">Configura precios, impuestos, existencias y catálogo en un solo lugar.</p>
            </div>
          </div>
        </div>
      )}

      {/* Datos principales + Imagen */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 premium-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-carbon-950">
            {type === 'kit' ? 'Datos del Kit' : 'Datos del Producto'}
          </h2>

          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">
              {type === 'kit' ? 'Nombre del Kit' : 'Nombre del producto'} <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                type === 'kit'
                  ? 'Ej: Kit de baño'
                  : type === 'servicio'
                    ? 'Ej: Reparación de celulares'
                    : 'Ej: Jabón de mano'
              }
              className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm text-carbon-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          {type !== 'kit' && (
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Tipo</label>
              <div className="inline-flex rounded-xl bg-carbon-100 p-1">
                {(['producto', 'servicio'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setType(t);
                      if (t === 'servicio') {
                        setUnit('Servicio');
                        setTrackStock(false);
                      } else {
                        setUnit('Unidad');
                        setTrackStock(true);
                      }
                    }}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      type === t ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-500 hover:text-carbon-800'
                    }`}
                  >
                    {t === 'producto' ? 'Producto' : 'Servicio'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Código de barras</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const clean = barcode.trim();
                      if (clean) {
                        updateDevices({ lastScannedBarcode: clean });
                        const dup = products.find(
                          (p) => p.id !== initialProduct?.id && p.barcode?.trim().toLowerCase() === clean.toLowerCase()
                        );
                        if (dup) {
                          setFormError(`El código de barras "${clean}" ya está asignado a "${dup.name}".`);
                        } else {
                          setFormError(null);
                        }
                      }
                    }
                  }}
                  placeholder="Escanea o escribe"
                  className="flex-1 min-w-0 rounded-xl border border-carbon-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="px-3 py-2 rounded-xl border border-carbon-200 bg-carbon-50 hover:bg-emerald-50 hover:border-emerald-300 text-carbon-700 hover:text-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  title="Escanear código de barras (USB o Cámara)"
                >
                  <Barcode className="h-4 w-4" />
                  <span className="hidden sm:inline">Escanear</span>
                </button>
              </div>
              <BarcodeScannerModal
                open={scannerOpen}
                onClose={() => setScannerOpen(false)}
                onDetected={(code) => {
                  setBarcode(code);
                  updateDevices({ lastScannedBarcode: code });
                  const dup = products.find(
                    (p) => p.id !== initialProduct?.id && p.barcode?.trim().toLowerCase() === code.toLowerCase()
                  );
                  if (dup) {
                    setFormError(`El código de barras "${code}" ya está asignado a "${dup.name}".`);
                  } else {
                    setFormError(null);
                  }
                }}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">SKU</label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            {type !== 'kit' && (
              <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sellInPos}
                  onChange={(e) => setSellInPos(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Vender en el Punto de Venta
              </label>
            )}
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={showInCatalog}
                onChange={(e) => setShowInCatalog(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Incluir en el catálogo en línea
            </label>
            {type !== 'kit' && (
              <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresPrescription}
                  onChange={(e) => setRequiresPrescription(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                Requerir receta médica para su venta
              </label>
            )}
          </div>
        </div>

        {/* Imágenes */}
        <div className="premium-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-carbon-950">Imagen</h2>
            {imageUrl && (
              <button
                type="button"
                onClick={() => setImageUrl('')}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
              >
                Quitar imagen
              </button>
            )}
          </div>
          <label className="flex-1 min-h-[160px] rounded-2xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 bg-carbon-50/60 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer transition relative overflow-hidden">
            {uploadingImage ? (
              <span className="text-xs font-semibold text-emerald-700 animate-pulse">Subiendo imagen...</span>
            ) : imageUrl ? (
              <>
                <img src={imageUrl} alt="Vista previa" className="h-32 w-32 object-cover rounded-xl shadow-sm" />
                <span className="text-[11px] font-semibold text-emerald-700">Cambiar imagen</span>
              </>
            ) : (
              <>
                <ImagePlus className="h-7 w-7 text-emerald-600" />
                <span className="text-xs font-semibold text-emerald-700">Añadir imagen</span>
                <span className="text-[11px] text-carbon-400">PNG, JPG o WebP (máx. 5 MB)</span>
              </>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploadingImage}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void handleImageFile(file);
              }}
              className="hidden"
            />
          </label>
          <div>
            <p className="text-[11px] text-carbon-500 mb-1.5">Color de identificación rápida</p>
            <div className="flex flex-wrap gap-2">
              {ACCENT_CHOICES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccent(c)}
                  className={`h-6 w-6 rounded-full ${c} cursor-pointer transition ${
                    accent === c ? 'ring-2 ring-offset-2 ring-emerald-500 scale-110' : 'opacity-75 hover:opacity-100'
                  }`}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Datos Adicionales */}
      <div className="premium-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-carbon-950">Datos Adicionales</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {type !== 'kit' && (
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Unidad de venta</label>
              <div className="flex gap-1.5">
                <select
                  value={unit}
                  onChange={(e) => {
                    if (e.target.value === '__add__') {
                      setAddingUnit(true);
                    } else {
                      setUnit(e.target.value);
                    }
                  }}
                  className="flex-1 rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  {allUnits.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                  <option value="__add__">+ Añadir otra…</option>
                </select>
              </div>
              {addingUnit && (
                <div className="flex gap-1.5 mt-1.5">
                  <input
                    type="text"
                    value={newUnitInput}
                    onChange={(e) => setNewUnitInput(e.target.value)}
                    placeholder="Ej: Paquete"
                    className="flex-1 rounded-lg border border-carbon-200 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newUnitInput.trim()) {
                        addCustomUnit(newUnitInput.trim());
                        setUnit(newUnitInput.trim());
                        setNewUnitInput('');
                      }
                      setAddingUnit(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Categoría</label>
            <select
              value={category}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  setAddingCategory(true);
                } else {
                  setCategory(e.target.value);
                  setAddingCategory(false);
                }
              }}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="">{type === 'servicio' ? 'Servicios (por defecto)' : type === 'kit' ? 'Kits (por defecto)' : 'General (por defecto)'}</option>
              {Array.from(new Set([...categories, ...(category ? [category] : [])])).sort().map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="__new__">+ Crear nueva categoría…</option>
            </select>
            {addingCategory && (
              <div className="flex gap-1.5 mt-1.5">
                <input
                  type="text"
                  value={newCategoryInput}
                  onChange={(e) => setNewCategoryInput(e.target.value)}
                  placeholder="Ej: Bebidas"
                  className="flex-1 rounded-lg border border-carbon-200 px-2.5 py-1 text-xs"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newCategoryInput.trim();
                    if (clean) {
                      addCategory(clean);
                      setCategory(clean);
                    }
                    setNewCategoryInput('');
                    setAddingCategory(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                >
                  OK
                </button>
              </div>
            )}
          </div>

          {type !== 'kit' && (
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Marca</label>
              <select
                value={brand}
                onChange={(e) => {
                  if (e.target.value === '__new__') {
                    setAddingBrand(true);
                  } else {
                    setBrand(e.target.value);
                    setAddingBrand(false);
                  }
                }}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="">Sin marca</option>
                {Array.from(new Set([...brands, ...(brand ? [brand] : [])])).sort().map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value="__new__">+ Crear nueva marca…</option>
              </select>
              {addingBrand && (
                <div className="flex gap-1.5 mt-1.5">
                  <input
                    type="text"
                    value={newBrandInput}
                    onChange={(e) => setNewBrandInput(e.target.value)}
                    placeholder="Ej: Bimbo"
                    className="flex-1 rounded-lg border border-carbon-200 px-2.5 py-1 text-xs"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newBrandInput.trim();
                      if (clean) {
                        addBrand(clean);
                        setBrand(clean);
                      }
                      setNewBrandInput('');
                      setAddingBrand(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {type === 'producto' && (
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Ubicación del Producto</label>
            {showLocation ? (
              <div className="flex items-center gap-2 max-w-md">
                <MapPin className="h-4 w-4 text-carbon-400 shrink-0" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Ej: Pasillo 2 · Estante B"
                  className="flex-1 rounded-xl border border-carbon-200 px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowLocation(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Agregar Sector o Estante
              </button>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-carbon-700 mb-1">Descripción</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={`Agregar una descripción o información adicional de tu ${type}`}
            className="w-full rounded-xl border border-carbon-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>
      </div>

      {/* Contenido del Kit (solo si type === 'kit') */}
      {type === 'kit' && (
        <>
          <div className="premium-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-carbon-950">Contenido del Kit</h2>
              <span className="text-xs text-carbon-500 tabular-nums">
                Costo acumulado: <strong className="text-carbon-950">{formatMXN(computedKitCost)}</strong>
              </span>
            </div>

            <ProductSearchDropdown
              value={kitProdQuery}
              onChange={setKitProdQuery}
              placeholder="Buscar producto para agregar al kit por nombre, SKU o código…"
              items={physicalProducts.filter(
                (p) =>
                  !kitProdQuery.trim() ||
                  p.name.toLowerCase().includes(kitProdQuery.toLowerCase()) ||
                  p.sku.toLowerCase().includes(kitProdQuery.toLowerCase()) ||
                  p.barcode.includes(kitProdQuery)
              )}
              onSelect={(p) =>
                setKitItems((prev) => {
                  const existing = prev.find((x) => x.productId === p.id);
                  if (existing) {
                    return prev.map((x) => (x.productId === p.id ? { ...x, quantity: x.quantity + 1 } : x));
                  }
                  return [...prev, { productId: p.id, quantity: 1 }];
                })
              }
              renderRight={(p) => (
                <span className="text-[11px] font-semibold text-carbon-600 tabular-nums shrink-0">
                  Costo {formatMXN(p.cost)}
                </span>
              )}
            />

            {kitItems.length === 0 ? (
              <p className="text-xs text-carbon-400 text-center py-6 bg-carbon-50/70 rounded-xl">
                Este kit no tiene productos actualmente. Usa el buscador superior para añadir artículos.
              </p>
            ) : (
              <div className="divide-y divide-carbon-100 border border-carbon-200/70 rounded-xl overflow-hidden">
                {kitItems.map((ki, idx) => {
                  const prod = products.find((p) => p.id === ki.productId);
                  return (
                    <div key={ki.productId} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-3.5 py-2.5 bg-white">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {prod && <ProductAvatar product={prod} size="sm" />}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-carbon-950 truncate">{prod?.name ?? 'Producto'}</p>
                          <p className="text-[11px] text-carbon-500 tabular-nums">
                            Costo unit. {formatMXN(prod?.cost ?? 0)}
                            {prod?.sku ? ` · ${prod.sku}` : ''}
                          </p>
                        </div>
                      </div>
                      <input
                        type="number"
                        min={1}
                        value={ki.quantity}
                        onChange={(e) =>
                          setKitItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x))
                          )
                        }
                        className="w-20 rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs font-bold text-center tabular-nums"
                      />
                      <span className="text-xs font-extrabold text-carbon-900 tabular-nums w-24 text-right">
                        {formatMXN((prod?.cost ?? 0) * ki.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setKitItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-carbon-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-2.5">
            <h2 className="font-display text-sm font-bold text-carbon-950">Facturación del Kit</h2>
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="radio"
                name="kitBill"
                checked={kitBillingMode === 'separate'}
                onChange={() => setKitBillingMode('separate')}
                className="accent-emerald-600"
              />
              Facturar cada producto del kit por separado
            </label>
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="radio"
                name="kitBill"
                checked={kitBillingMode === 'single'}
                onChange={() => setKitBillingMode('single')}
                className="accent-emerald-600"
              />
              Facturar kit como un único producto
            </label>
          </div>
        </>
      )}

      {/* Existencias (solo Producto) */}
      {type === 'producto' && (
        <div className="premium-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-carbon-950">Existencias</h2>
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={trackStock}
                onChange={(e) => setTrackStock(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              Utilizar Existencias
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={trackLots}
                onChange={(e) => setTrackLots(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              Utilizar Lotes y Caducidades
              {trackLots && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                  Salida: {productPrefs.lotExitMode === 'auto' ? 'Automática (FEFO)' : 'Manual'}
                </span>
              )}
            </label>
          </div>

          {trackStock && (
            <div className="overflow-x-auto space-y-2">
              {!canEditStock && mode === 'edit' && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                  Tu rol no tiene permiso para editar existencias directamente.
                </p>
              )}
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-carbon-100 text-carbon-500">
                    <th className="text-left py-2 font-semibold">Ubicación</th>
                    <th className="text-left py-2 font-semibold">Cantidad</th>
                    <th className="text-left py-2 font-semibold">Cantidad Mínima</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {stockByBranch.map((bs, idx) => (
                    <tr key={bs.branch}>
                      <td className="py-2.5 pr-4 font-medium text-carbon-900">{bs.branch}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={productPrefs.allowNegativeStock ? undefined : 0}
                            disabled={mode === 'edit' && !canEditStock}
                            value={bs.quantity}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const val = Number.isFinite(raw) ? (productPrefs.allowNegativeStock ? raw : Math.max(0, raw)) : 0;
                              setStockByBranch((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, quantity: val } : x))
                              );
                            }}
                            className="w-28 rounded-xl border border-carbon-200 px-3 py-1.5 text-xs tabular-nums disabled:bg-carbon-50 disabled:text-carbon-400"
                          />
                          {productPrefs.alertNegativeStock && bs.quantity < 0 && (
                            <span className="text-[10px] font-bold text-rose-600">Stock negativo</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5">
                        <input
                          type="number"
                          min={0}
                          disabled={mode === 'edit' && !canEditStock}
                          value={bs.minStock}
                          onChange={(e) =>
                            setStockByBranch((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, minStock: Math.max(0, Number(e.target.value) || 0) } : x))
                            )
                          }
                          className="w-28 rounded-xl border border-carbon-200 px-3 py-1.5 text-xs tabular-nums disabled:bg-carbon-50 disabled:text-carbon-400"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {trackLots && (
            <div className="mt-3 pt-3 border-t border-carbon-100 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-carbon-900">Lotes y Caducidades activos</p>
                <span className="text-[11px] text-carbon-500">
                  Se descuentan automáticamente por {productPrefs.lotExitMode === 'auto' ? 'caducidad más próxima (FEFO)' : 'orden de registro'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-carbon-600 mb-1">Núm. Lote</label>
                  <input
                    type="text"
                    value={newLotNumber}
                    onChange={(e) => setNewLotNumber(e.target.value)}
                    placeholder="Ej. LOT-2026-A"
                    className="w-full rounded-xl border border-carbon-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-carbon-600 mb-1">Caducidad</label>
                  <input
                    type="date"
                    value={newLotExpires}
                    onChange={(e) => setNewLotExpires(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-carbon-600 mb-1">Sucursal</label>
                  <select
                    value={newLotBranch}
                    onChange={(e) => setNewLotBranch(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 px-2.5 py-1.5 text-xs bg-white"
                  >
                    {branchList.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-carbon-600 mb-1">Cantidad</label>
                  <input
                    type="number"
                    min={0}
                    value={newLotQty}
                    onChange={(e) => setNewLotQty(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const num = newLotNumber.trim();
                    const q = Math.max(0, Number(newLotQty) || 0);
                    if (!num) return;
                    setLots((prev) => [
                      ...prev.filter((l) => !(l.lotNumber.toLowerCase() === num.toLowerCase() && l.branch === newLotBranch)),
                      {
                        id: `lot-${Date.now()}`,
                        lotNumber: num,
                        expiresAt: newLotExpires || undefined,
                        quantity: q,
                        branch: newLotBranch,
                        cost: effectiveCost,
                      },
                    ]);
                    setNewLotNumber('');
                    setNewLotExpires('');
                    setNewLotQty('1');
                  }}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  + Agregar lote
                </button>
              </div>
              {lots.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3 py-2 text-[11px]">
                    <span className="font-semibold text-emerald-900">
                      Total en lotes: <strong className="tabular-nums">{lots.reduce((s, l) => s + l.quantity, 0)} {unit}</strong>
                      {' · '}Stock en sucursales: <strong className="tabular-nums">{stockByBranch.reduce((s, b) => s + b.quantity, 0)} {unit}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStockByBranch((prev) =>
                          prev.map((bs) => {
                            const branchLotSum = lots
                              .filter((l) => l.branch === bs.branch)
                              .reduce((s, l) => s + l.quantity, 0);
                            return { ...bs, quantity: branchLotSum };
                          })
                        );
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                    >
                      Sincronizar stock desde lotes
                    </button>
                  </div>
                  <div className="rounded-xl border border-carbon-100 divide-y divide-carbon-100 bg-carbon-50/40">
                    {lots.map((l) => (
                      <div key={l.id} className="flex items-center justify-between px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-carbon-900">{l.lotNumber}</span>
                          <span className="text-carbon-500">{l.branch}</span>
                          {l.expiresAt && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-semibold">
                              Caduca: {l.expiresAt}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold tabular-nums text-carbon-900">{l.quantity} {unit}</span>
                          <button
                            type="button"
                            onClick={() => setLots((prev) => prev.filter((x) => x.id !== l.id))}
                            className="text-carbon-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Impuestos (Producto, Servicio o Kit facturado como concepto único) */}
      {(type !== 'kit' || kitBillingMode === 'single') && (
        <div className="premium-card rounded-2xl p-5 space-y-4">
          <h2 className="font-display text-sm font-bold text-carbon-950">Impuestos</h2>
          <label className="flex items-center gap-2 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="checkbox"
              checked={chargeTaxes}
              onChange={(e) => setChargeTaxes(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Cobrar impuestos del producto
          </label>
          {chargeTaxes && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">IVA</label>
                <select
                  value={iva}
                  onChange={(e) => setIva(e.target.value as IvaOptionValue)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm"
                >
                  {IVA_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">IEPS</label>
                <select
                  value={ieps}
                  onChange={(e) => setIeps(e.target.value as IepsOptionValue)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm"
                >
                  {IEPS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Variantes y Fabricación (solo Producto) */}
      {type === 'producto' && (
        <div className={`grid grid-cols-1 ${productPrefs.showManufacturingSection ? 'lg:grid-cols-2' : ''} gap-4`}>
          <div className="premium-card rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-carbon-950">Variantes</h2>
            {variants.map((v, idx) => {
              const liveVals = (variantDrafts[v.id] !== undefined ? variantDrafts[v.id] : v.values.join(', '))
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              const updateOptDetail = (
                optVal: string,
                field: 'sku' | 'barcode' | 'price' | 'stock',
                raw: string
              ) => {
                setVariants((prev) =>
                  prev.map((x, i) => {
                    if (i !== idx) return x;
                    const curDetails = x.optionDetails ?? {};
                    const cur = curDetails[optVal] ?? {};
                    const nextVal =
                      field === 'price' || field === 'stock'
                        ? raw === ''
                          ? undefined
                          : Math.max(0, Number(raw) || 0)
                        : raw.trim() || undefined;
                    return {
                      ...x,
                      values: liveVals,
                      optionDetails: {
                        ...curDetails,
                        [optVal]: { ...cur, [field]: nextVal },
                      },
                    };
                  })
                );
              };
              return (
                <div key={v.id} className="space-y-2 rounded-xl border border-carbon-100 bg-carbon-50/40 p-2.5">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={v.attribute}
                      onChange={(e) =>
                        setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, attribute: e.target.value } : x)))
                      }
                      placeholder="Ej: Talla"
                      className="col-span-4 rounded-lg border border-carbon-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={variantDrafts[v.id] ?? v.values.join(', ')}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setVariantDrafts((prev) => ({ ...prev, [v.id]: raw }));
                      }}
                      onBlur={(e) => {
                        const vals = e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, values: vals } : x)));
                      }}
                      placeholder="S, M, L, XL (separados por coma)"
                      className="col-span-7 rounded-lg border border-carbon-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setVariants((prev) => prev.filter((_, i) => i !== idx));
                        setVariantDrafts((prev) => {
                          const next = { ...prev };
                          delete next[v.id];
                          return next;
                        });
                      }}
                      className="col-span-1 text-carbon-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {liveVals.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px]">
                        <thead>
                          <tr className="text-carbon-500 border-b border-carbon-200/70">
                            <th className="text-left py-1 pr-2 font-semibold">Opción</th>
                            <th className="text-left py-1 pr-2 font-semibold">SKU</th>
                            <th className="text-left py-1 pr-2 font-semibold">Cód. Barras</th>
                            <th className="text-right py-1 pr-2 font-semibold">Precio ($)</th>
                            <th className="text-right py-1 font-semibold">Stock</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-carbon-100">
                          {liveVals.map((optVal) => {
                            const det = v.optionDetails?.[optVal] ?? {};
                            return (
                              <tr key={optVal}>
                                <td className="py-1 pr-2 font-bold text-carbon-900 whitespace-nowrap">{optVal}</td>
                                <td className="py-1 pr-1.5">
                                  <input
                                    type="text"
                                    value={det.sku ?? ''}
                                    onChange={(e) => updateOptDetail(optVal, 'sku', e.target.value)}
                                    placeholder={`${sku || 'SKU'}-${optVal}`}
                                    className="w-full min-w-[76px] rounded border border-carbon-200 bg-white px-1.5 py-1 text-[11px] font-mono"
                                  />
                                </td>
                                <td className="py-1 pr-1.5">
                                  <input
                                    type="text"
                                    value={det.barcode ?? ''}
                                    onChange={(e) => updateOptDetail(optVal, 'barcode', e.target.value)}
                                    placeholder="Opcional"
                                    className="w-full min-w-[84px] rounded border border-carbon-200 bg-white px-1.5 py-1 text-[11px] font-mono"
                                  />
                                </td>
                                <td className="py-1 pr-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={det.price ?? ''}
                                    onChange={(e) => updateOptDetail(optVal, 'price', e.target.value)}
                                    placeholder="Base"
                                    className="w-20 rounded border border-carbon-200 bg-white px-1.5 py-1 text-[11px] text-right tabular-nums"
                                  />
                                </td>
                                <td className="py-1">
                                  <input
                                    type="number"
                                    min={0}
                                    value={det.stock ?? ''}
                                    onChange={(e) => updateOptDetail(optVal, 'stock', e.target.value)}
                                    placeholder="0"
                                    className="w-16 rounded border border-carbon-200 bg-white px-1.5 py-1 text-[11px] text-right tabular-nums"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const newId = `var-${Date.now()}`;
                setVariants((prev) => [...prev, { id: newId, attribute: '', values: [] }]);
                setVariantDrafts((prev) => ({ ...prev, [newId]: '' }));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar opciones como tallas o colores
            </button>
          </div>

          {productPrefs.showManufacturingSection && (
          <div className="premium-card rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-carbon-950">Fabricación</h2>
            <label className="flex items-center gap-2 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={allowManufacturing}
                onChange={(e) => setAllowManufacturing(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              Permitir Fabricar este Producto
            </label>
            {allowManufacturing && (
              <div className="space-y-3 pt-1">
                <ProductSearchDropdown
                  value={recipeQuery}
                  onChange={setRecipeQuery}
                  placeholder="Buscar insumo por nombre, SKU o código…"
                  items={physicalProducts.filter(
                    (p) =>
                      !recipeQuery.trim() ||
                      p.name.toLowerCase().includes(recipeQuery.toLowerCase()) ||
                      p.sku.toLowerCase().includes(recipeQuery.toLowerCase()) ||
                      p.barcode.includes(recipeQuery)
                  )}
                  onSelect={(p) =>
                    setRecipe((prev) => {
                      const existing = prev.find((x) => x.productId === p.id);
                      if (existing) {
                        return prev.map((x) => (x.productId === p.id ? { ...x, quantity: x.quantity + 1 } : x));
                      }
                      return [...prev, { productId: p.id, quantity: 1 }];
                    })
                  }
                />

                {recipe.length > 0 && (
                  <div className="divide-y divide-carbon-100 border border-carbon-200/70 rounded-xl overflow-hidden">
                    {recipe.map((r, idx) => {
                      const prod = products.find((p) => p.id === r.productId);
                      return (
                        <div key={r.productId} className="flex items-center justify-between gap-2.5 px-3 py-2 bg-white">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {prod && <ProductAvatar product={prod} size="sm" />}
                            <span className="text-xs font-bold text-carbon-950 truncate">{prod?.name ?? 'Insumo'}</span>
                          </div>
                          <input
                            type="number"
                            min={0.1}
                            step="0.1"
                            value={r.quantity}
                            onChange={(e) =>
                              setRecipe((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(0.1, Number(e.target.value) || 1) } : x))
                              )
                            }
                            className="w-20 rounded-lg border border-carbon-200 px-2 py-1.5 text-xs font-bold text-center tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => setRecipe((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-carbon-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* Precio de Compra */}
      {type !== 'kit' && canViewCost && (
        <div className="premium-card rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-sm font-bold text-carbon-950">Precio de Compra</h2>
          <div className="max-w-xs">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-carbon-700">Costo</label>
              <button
                type="button"
                disabled={mode === 'edit' && !canEditCost}
                onClick={() => setCostIncludesTax((v) => !v)}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer disabled:opacity-50"
              >
                {costIncludesTax ? 'neto (incl. impuestos)' : 'sin impuestos'}
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-carbon-400">$</span>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={mode === 'edit' && !canEditCost}
                value={cost}
                onChange={(e) => {
                  const v = e.target.value;
                  setCost(v === '' ? '' : String(Math.max(0, Number(v) || 0)));
                }}
                className="w-full rounded-xl border border-carbon-200 pl-7 pr-20 py-2 text-sm font-semibold tabular-nums disabled:bg-carbon-50 disabled:text-carbon-400"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-carbon-400">por {unit}</span>
            </div>
          </div>
        </div>
      )}

      {/* Precios de Venta */}
      <div className="premium-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-carbon-950">Precios de Venta</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-carbon-100 text-carbon-500">
                <th className="text-left py-2 font-semibold">Lista de Precios</th>
                <th className="text-left py-2 font-semibold">Precio de Venta (Con Impuestos)</th>
                {canViewCost && <th className="text-right py-2 font-semibold">Margen</th>}
                {canViewCost && <th className="text-right py-2 font-semibold">Ganancia</th>}
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {priceLists.map((pl, idx) => {
                const { margin, profit } = computeMarginAndProfit(pl.price, effectiveCost, {
                  costIncludesTax,
                  chargeTaxes,
                  iva,
                  ieps,
                });
                return (
                  <tr key={pl.id}>
                    <td className="py-2.5 pr-3">
                      <input
                        type="text"
                        value={pl.name}
                        disabled={idx === 0}
                        onChange={(e) =>
                          setPriceLists((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                        }
                        className="rounded-lg border border-carbon-200 disabled:border-transparent disabled:bg-transparent px-2.5 py-1.5 text-xs font-semibold text-carbon-900"
                      />
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="relative max-w-[180px]">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-carbon-400">$</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={pl.price}
                          onChange={(e) =>
                            setPriceLists((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, price: Math.max(0, Number(e.target.value) || 0) } : x))
                            )
                          }
                          className="w-full rounded-xl border border-carbon-200 pl-7 pr-3 py-1.5 text-xs font-bold tabular-nums"
                        />
                      </div>
                    </td>
                    {canViewCost && (
                      <td
                        className={`py-2.5 text-right font-bold tabular-nums ${
                          salesConfig.enforceMinMargin && pl.price > 0 && margin < salesConfig.minMarginPercent
                            ? 'text-rose-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {pl.price > 0 ? `${margin}%` : '--'}
                        {salesConfig.enforceMinMargin && pl.price > 0 && margin < salesConfig.minMarginPercent && (
                          <span className="block text-[10px] font-semibold text-rose-500">
                            Mín. {salesConfig.minMarginPercent}%
                          </span>
                        )}
                      </td>
                    )}
                    {canViewCost && (
                      <td className="py-2.5 text-right font-semibold tabular-nums text-carbon-700">
                        {pl.price > 0 ? formatMXN(profit) : '--'}
                      </td>
                    )}
                    <td className="py-2.5 text-right">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() => setPriceLists((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-carbon-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() =>
            setPriceLists((prev) => [
              ...prev,
              { id: `pl-${Date.now()}`, name: `Lista ${prev.length + 1}`, price: prev[0]?.price ?? 0 },
            ])
          }
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Lista de Precios
        </button>
      </div>

      {/* Facturación SAT */}
      {(type !== 'kit' || kitBillingMode === 'single') && (
        <div className="premium-card rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-sm font-bold text-carbon-950">Facturación CFDI 4.0 (SAT)</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Clave Producto / Servicio SAT</label>
              <input
                type="text"
                list="puntual-sat-keys"
                value={satKey}
                onChange={(e) => setSatKey(e.target.value)}
                placeholder="Busca por giro/palabra clave o ingresa clave de 8 dígitos"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <datalist id="puntual-sat-keys">
                <option value="01010101 - No existe en el catálogo (Genérico)" />
                <option value="50202306 - Refrescos y bebidas carbonatadas" />
                <option value="50202301 - Agua purificada o embotellada" />
                <option value="50201706 - Café instantáneo o molido" />
                <option value="50131701 - Leche líquida y lácteos" />
                <option value="50181900 - Pan fresco y panadería" />
                <option value="50192100 - Botanas y snacks" />
                <option value="50171830 - Condimentos y mayonesa" />
                <option value="50221201 - Cereales procesados y granos" />
                <option value="51101500 - Antibióticos y medicamentos" />
                <option value="51142000 - Analgésicos y antiinflamatorios" />
                <option value="42142600 - Material de curación y farmacia" />
                <option value="53101600 - Camisas, playeras y blusas" />
                <option value="53101500 - Pantalones y prendas inferiores" />
                <option value="53111600 - Calzado y tenis" />
                <option value="53131600 - Productos de higiene y belleza" />
                <option value="27111700 - Herramientas manuales (Ferretería)" />
                <option value="31161500 - Tornillos, tuercas y fijaciones" />
                <option value="31211500 - Pinturas y recubrimientos" />
                <option value="25171500 - Refacciones automotrices" />
                <option value="15121500 - Aceites y lubricantes" />
                <option value="44121600 - Artículos de papelería y oficina" />
                <option value="43211500 - Equipo de cómputo y accesorios" />
                <option value="43191501 - Teléfonos celulares y accesorios" />
                <option value="90101501 - Servicios de restaurante y alimentos preparados" />
                <option value="78102203 - Servicios de envío y entrega local" />
                <option value="81112200 - Mantenimiento y soporte técnico" />
                <option value="84111500 - Servicios profesionales y asesoría" />
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Clave de Unidad SAT (`unitSatKey`)</label>
              <input
                type="text"
                list="puntual-unit-sat-keys"
                value={unitSatKey}
                onChange={(e) => setUnitSatKey(e.target.value)}
                placeholder="Ej. H87 - Pieza"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <datalist id="puntual-unit-sat-keys">
                <option value="H87 - Pieza" />
                <option value="E48 - Unidad de servicio" />
                <option value="KGM - Kilogramo" />
                <option value="GRM - Gramo" />
                <option value="LTR - Litro" />
                <option value="MLT - Mililitro" />
                <option value="XBX - Caja" />
                <option value="XPK - Paquete" />
                <option value="MTR - Metro" />
                <option value="SET - Conjunto / Kit" />
                <option value="DZN - Docena" />
                <option value="ACT - Actividad" />
              </datalist>
            </div>
          </div>
        </div>
      )}

      {/* Barra inferior fija */}
      <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex items-center justify-between gap-3 shadow-2xl shadow-carbon-950/30">
        <span className="text-xs text-carbon-300 hidden sm:inline">
          {name.trim() ? `Editando: ${name}` : 'Completa el nombre para guardar'}
        </span>
        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/15 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!name.trim()}
            onClick={handleSubmit}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 transition-colors cursor-pointer"
          >
            {mode === 'edit' ? 'Guardar Cambios' : type === 'kit' ? 'Guardar Kit' : 'Crear Producto'}
          </button>
        </div>
      </div>

      {/* Modal PIN Maestro para edición de producto (si está activo en Seguridad de Caja) */}
      <ResponsiveModal
        open={pinPromptOpen}
        onClose={() => setPinPromptOpen(false)}
        title="Autorización con PIN Maestro"
        subtitle="Tu configuración de seguridad requiere PIN Maestro para editar productos."
        maxWidth="max-w-sm"
      >
        <div className="space-y-3">
          {pinError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              {pinError}
            </div>
          )}
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="Ingresa PIN de 4 dígitos"
            className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.5em]"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPinPromptOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-600 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={pinInput.length < 4}
              onClick={async () => {
                setPinError(null);
                const res = await verifySecurityPin(pinInput, 'master');
                if (!res.ok) {
                  setPinError(res.error || 'PIN Maestro incorrecto.');
                  return;
                }
                setPinPromptOpen(false);
                commitProductSave();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              Autorizar y Guardar
            </button>
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Vista: Entradas y Salidas / Kardex (Página 17)                      */
/* ------------------------------------------------------------------ */

export function KardexView({
  initialProductFilter = '',
  onBack,
  onSelectProduct,
}: {
  initialProductFilter?: string;
  onBack?: () => void;
  onSelectProduct?: (productId: string) => void;
}) {
  const { movements, products } = useInventory();
  const { branchList } = useTenantBranches();
  const [branch, setBranch] = useState<'all' | BranchName>('all');
  const [daysRange, setDaysRange] = useState<'7' | '30' | '90' | 'all'>('90');
  const [tab, setTab] = useState<'todos' | 'entrada' | 'salida'>('todos');
  const [query, setQuery] = useState(initialProductFilter);

  const filtered = useMemo(() => {
    const cutoff = daysRange === 'all' ? 0 : Date.now() - Number(daysRange) * 86400 * 1000;
    const q = query.trim().toLowerCase();
    return movements.filter((m) => {
      if (branch !== 'all' && m.branch !== branch) return false;
      if (tab !== 'todos' && m.type !== tab) return false;
      if (cutoff && new Date(m.date).getTime() < cutoff) return false;
      if (
        q &&
        !m.productName.toLowerCase().includes(q) &&
        !m.reference.toLowerCase().includes(q) &&
        !m.user.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [movements, branch, daysRange, tab, query]);

  const handleExport = () => {
    downloadCsv(
      `puntualpos-kardex-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Fecha', 'Movimiento', 'Producto', 'Stock Anterior', 'Tipo', 'Cantidad', 'Nuevo Stock', 'Ubicación', 'Usuario'],
      filtered.map((m) => [
        formatShortDate(m.date),
        m.reference,
        m.productName,
        m.previousStock,
        m.type === 'entrada' ? 'Entrada' : 'Salida',
        m.quantity,
        m.newStock,
        m.branch,
        m.user,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div>
            <h1 className="font-display text-xl font-bold text-carbon-950">Entradas y Salidas</h1>
            <p className="text-xs text-carbon-500">Historial completo de movimientos de inventario (Kardex).</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" /> Descargar Reporte
        </button>
      </div>

      {/* Filtros */}
      <div className="premium-card rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branch}
            onChange={(e) => setBranch(e.target.value as 'all' | BranchName)}
            className="rounded-xl border border-carbon-200 bg-white px-3 py-1.5 text-xs font-semibold text-carbon-800"
          >
            <option value="all">Todas las Sucursales</option>
            {branchList.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            value={daysRange}
            onChange={(e) => setDaysRange(e.target.value as '7' | '30' | '90' | 'all')}
            className="rounded-xl border border-carbon-200 bg-white px-3 py-1.5 text-xs font-semibold text-carbon-800"
          >
            <option value="7">Últimos 7 días</option>
            <option value="30">Últimos 30 días</option>
            <option value="90">Últimos 90 días</option>
            <option value="all">Todo el historial</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-carbon-100 p-1 self-start">
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: 'entrada', label: 'Entradas' },
                { id: 'salida', label: 'Salidas' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  tab === t.id ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-500 hover:text-carbon-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1">
            <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por producto, movimiento o usuario…"
              className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-8 py-2 text-xs text-carbon-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-carbon-400 hover:text-carbon-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabla desktop + Cards móvil */}
      <div className="premium-card rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-carbon-500">
            No se encontraron movimientos con los filtros seleccionados.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                    <th className="text-left px-4 py-3 font-semibold">Movimiento</th>
                    <th className="text-left px-4 py-3 font-semibold">Producto</th>
                    <th className="text-right px-4 py-3 font-semibold">Stock Anterior</th>
                    <th className="text-center px-4 py-3 font-semibold">Tipo</th>
                    <th className="text-right px-4 py-3 font-semibold">Cantidad</th>
                    <th className="text-right px-4 py-3 font-semibold">Nuevo Stock</th>
                    <th className="text-left px-4 py-3 font-semibold">Ubicación</th>
                    <th className="text-left px-4 py-3 font-semibold">Usuario</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {filtered.map((m) => {
                    const prod = products.find((p) => p.id === m.productId);
                    return (
                      <tr key={m.id} className="hover:bg-carbon-50/70 transition-colors">
                        <td className="px-4 py-3 text-carbon-600 whitespace-nowrap">{formatShortDate(m.date)}</td>
                        <td className="px-4 py-3 font-medium text-carbon-900">{m.reference}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onSelectProduct?.(m.productId)}
                            className="inline-flex items-center gap-2 font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            {prod && <ProductAvatar product={prod} size="sm" />}
                            <span>{m.productName}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-carbon-500">{m.previousStock}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              m.type === 'entrada' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {m.type === 'entrada' ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownLeft className="h-3 w-3" />}
                            {m.type === 'entrada' ? 'Entrada' : 'Salida'}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold tabular-nums ${
                            m.quantity >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-carbon-950">{m.newStock}</td>
                        <td className="px-4 py-3 text-carbon-600">{m.branch}</td>
                        <td className="px-4 py-3 text-carbon-500">{m.user}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-carbon-100">
              {filtered.map((m) => (
                <div key={m.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-carbon-950">{m.productName}</p>
                      <p className="text-[11px] text-carbon-500">{m.reference} · {m.branch}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                        m.quantity >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-carbon-500">
                    <span>{formatShortDate(m.date)} · {m.user}</span>
                    <span className="tabular-nums">
                      {m.previousStock} → <strong className="text-carbon-900">{m.newStock}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Módulo Principal de Productos (Páginas 1–18)                        */
/* ------------------------------------------------------------------ */

interface ProductFilters {
  category: string;
  brand: string;
  type: '' | ProductType;
  barcode: '' | 'with' | 'without';
  catalog: '' | 'visible' | 'hidden';
  pos: '' | 'visible' | 'hidden';
  prescription: '' | 'yes' | 'no';
  manufacturing: '' | 'yes' | 'no';
  stockState: '' | 'in_stock' | 'out_of_stock' | 'low_stock';
}

const emptyFilters: ProductFilters = {
  category: '',
  brand: '',
  type: '',
  barcode: '',
  catalog: '',
  pos: '',
  prescription: '',
  manufacturing: '',
  stockState: '',
};

type SortKey =
  | 'name_asc'
  | 'name_desc'
  | 'sku_asc'
  | 'sku_desc'
  | 'cat_asc'
  | 'cat_desc'
  | 'stock_asc'
  | 'stock_desc'
  | 'created_asc'
  | 'created_desc';

export function ProductsModule({
  initialSubView = 'list',
  initialProductId,
  onNotify,
}: {
  initialSubView?: 'list' | 'kits' | 'prices' | 'labels' | 'kardex' | 'create_quick' | 'detail';
  initialProductId?: string;
  onNotify: (msg: string) => void;
}) {
  const { organizationId } = useAuth();
  const { products, movements, updateProduct, deleteProduct, categories, brands } = useInventory();
  const { productPrefs, hasPermission } = usePreferences();
  const { branchList } = useTenantBranches();
  const canViewCost = hasPermission('productos.ver_costo');

  const [view, setView] = useState<'list' | 'detail' | 'editor' | 'kardex'>(
    initialSubView === 'kardex' ? 'kardex' : initialSubView === 'detail' && initialProductId ? 'detail' : 'list'
  );
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialProductId ?? null);
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('create');
  const [editorDraft, setEditorDraft] = useState<Partial<InventoryProduct> | undefined>(undefined);
  const [kardexFilter, setKardexFilter] = useState('');

  // List state
  const [query, setQuery] = useState('');
  const [branch, setBranch] = useState<'all' | BranchName>('all');
  const [sort, setSort] = useState<SortKey>('name_asc');
  const [filters, setFilters] = useState<ProductFilters>({
    ...emptyFilters,
    type: initialSubView === 'kits' ? 'kit' : '',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Dropdowns & Modals
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [quickCreateOpen, setQuickCreateOpen] = useState(initialSubView === 'create_quick');
  const [quickCreateType, setQuickCreateType] = useState<'producto' | 'servicio'>('producto');
  const [labelsOpen, setLabelsOpen] = useState(initialSubView === 'labels');
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InventoryProduct | null>(null);
  const [catalogPreview, setCatalogPreview] = useState<InventoryProduct | null>(null);

  const activeFiltersCount = Object.values(filters).filter(Boolean).length;

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((p) => {
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.sku.toLowerCase().includes(q) &&
        !p.barcode.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (filters.category && p.category !== filters.category) return false;
      if (filters.brand && p.brand !== filters.brand) return false;
      if (filters.type && p.type !== filters.type) return false;
      if (filters.barcode === 'with' && !p.barcode) return false;
      if (filters.barcode === 'without' && p.barcode) return false;
      if (filters.catalog === 'visible' && !p.showInCatalog) return false;
      if (filters.catalog === 'hidden' && p.showInCatalog) return false;
      if (filters.pos === 'visible' && !p.sellInPos) return false;
      if (filters.pos === 'hidden' && p.sellInPos) return false;
      if (filters.prescription === 'yes' && !p.requiresPrescription) return false;
      if (filters.prescription === 'no' && p.requiresPrescription) return false;
      if (filters.manufacturing === 'yes' && !p.allowManufacturing) return false;
      if (filters.manufacturing === 'no' && p.allowManufacturing) return false;
      if (filters.stockState) {
        const st = getProductTotalStock(p, branch);
        const min = getProductMinStock(p, branch);
        if (filters.stockState === 'in_stock' && st <= 0) return false;
        if (filters.stockState === 'out_of_stock' && st > 0) return false;
        if (filters.stockState === 'low_stock' && !(p.trackStock && st <= min)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sort) {
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'sku_asc':
          return a.sku.localeCompare(b.sku);
        case 'sku_desc':
          return b.sku.localeCompare(a.sku);
        case 'cat_asc':
          return a.category.localeCompare(b.category);
        case 'cat_desc':
          return b.category.localeCompare(a.category);
        case 'stock_asc':
          return getProductTotalStock(a, branch) - getProductTotalStock(b, branch);
        case 'stock_desc':
          return getProductTotalStock(b, branch) - getProductTotalStock(a, branch);
        case 'created_asc':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'created_desc':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [products, query, filters, sort, branch]);

  const selectedProduct = products.find((p) => p.id === selectedProductId) ?? null;

  /* ---------------- Sub-vista: Editor Completo ---------------- */
  if (view === 'editor') {
    return (
      <ProductFullEditor
        initialProduct={editorDraft}
        mode={editorMode}
        onCancel={() => setView(selectedProductId && editorMode === 'edit' ? 'detail' : 'list')}
        onSaved={(saved, msg) => {
          onNotify(msg);
          setSelectedProductId(saved.id);
          setView('detail');
        }}
      />
    );
  }

  /* ---------------- Sub-vista: Kardex ---------------- */
  if (view === 'kardex') {
    return (
      <KardexView
        initialProductFilter={kardexFilter}
        onBack={() => setView(selectedProductId ? 'detail' : 'list')}
        onSelectProduct={(pid) => {
          setSelectedProductId(pid);
          setView('detail');
        }}
      />
    );
  }

  /* ---------------- Sub-vista: Detalle del Producto (Páginas 16–17) ---------------- */
  if (view === 'detail' && selectedProduct) {
    const totalStock = getProductTotalStock(selectedProduct);
    const reserved = getProductReservedStock(selectedProduct);
    const pubPrice = getProductPublicPrice(selectedProduct);
    const productMovements = movements.filter((m) => m.productId === selectedProduct.id).slice(0, 6);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h1 className="font-display text-lg sm:text-xl font-bold text-carbon-950">Detalle del Producto</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(selectedProduct)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Eliminar
            </button>
            <button
              type="button"
              onClick={() => setCatalogPreview(selectedProduct)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" /> Ver en Catálogo
            </button>
            <button
              type="button"
              onClick={() => {
                setEditorMode('edit');
                setEditorDraft(selectedProduct);
                setView('editor');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 transition-colors cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" /> Editar
            </button>
          </div>
        </div>

        {/* Hero resumen */}
        <div className="premium-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
          <div className="space-y-3 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-carbon-100 text-carbon-700 text-[11px] font-semibold">
                Categoría {selectedProduct.category}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold capitalize">
                {selectedProduct.type}
              </span>
              {selectedProduct.brand && (
                <span className="text-xs text-carbon-500">Marca: {selectedProduct.brand}</span>
              )}
            </div>

            <div>
              <h2 className="font-display text-2xl font-extrabold text-carbon-950">{selectedProduct.name}</h2>
              <p className="text-xs text-carbon-500 font-mono mt-0.5">
                {selectedProduct.barcode ? `Cód. de Barras: ${selectedProduct.barcode}` : ''}
                {selectedProduct.barcode && selectedProduct.sku ? ' · ' : ''}
                {selectedProduct.sku ? `SKU: ${selectedProduct.sku}` : ''}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-2 max-w-lg">
              <div>
                <p className="text-[11px] text-carbon-500">Precio</p>
                <p className="text-lg font-extrabold text-carbon-950 tabular-nums">{formatMXN(pubPrice)}</p>
                <p className="text-[11px] text-carbon-400">
                  {!selectedProduct.chargeTaxes
                    ? 'Sin impuestos'
                    : `IVA ${selectedProduct.iva === 'none' ? 'N/A' : selectedProduct.iva === 'exempt' ? 'Exento' : `${selectedProduct.iva}%`}${
                        selectedProduct.ieps && selectedProduct.ieps !== 'none' ? ` · IEPS ${selectedProduct.ieps}%` : ''
                      }`}
                </p>
              </div>
              {canViewCost && (
                <div>
                  <p className="text-[11px] text-carbon-500">Costo</p>
                  <p className="text-lg font-extrabold text-carbon-950 tabular-nums">{formatMXN(selectedProduct.cost)}</p>
                  <p className="text-[11px] text-carbon-400">
                    {selectedProduct.costIncludesTax ? 'Incluyendo impuestos' : 'Sin impuestos'}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[11px] text-carbon-500">Existencias</p>
                <p className="text-lg font-extrabold text-carbon-950 tabular-nums">
                  {selectedProduct.trackStock ? totalStock : '—'}
                  {reserved > 0 && <span className="text-xs font-medium text-sky-600"> ({reserved} apartado)</span>}
                </p>
                <p className="text-[11px] text-carbon-400">{selectedProduct.unit}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1 text-xs text-carbon-600">
              {selectedProduct.sellInPos ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-carbon-100 text-carbon-700 font-medium">
                  Disponible en POS
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium">
                  Oculto en POS
                </span>
              )}
              {selectedProduct.showInCatalog && (
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-emerald-600" /> Se muestra en el catálogo en línea
                </span>
              )}
              {selectedProduct.requiresPrescription && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold">
                  Requiere receta médica
                </span>
              )}
              {selectedProduct.trackLots && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                  Lotes ({productPrefs.lotExitMode === 'auto' ? 'FEFO Auto' : 'Manual'})
                </span>
              )}
              {selectedProduct.allowManufacturing && productPrefs.showManufacturingSection && (
                <span className="inline-flex items-center gap-1.5">
                  <Factory className="h-3.5 w-3.5 text-sky-600" /> Se puede fabricar
                </span>
              )}
              {selectedProduct.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-amber-600" /> {selectedProduct.location}
                </span>
              )}
              {selectedProduct.satKey && (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-carbon-500">
                  SAT: {selectedProduct.satKey}
                </span>
              )}
            </div>

            {/* Variantes configuradas */}
            {selectedProduct.variants && selectedProduct.variants.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-carbon-400">Variantes</p>
                <div className="flex flex-wrap gap-2">
                  {selectedProduct.variants.map((v) => (
                    <div key={v.id} className="rounded-xl border border-carbon-200 bg-carbon-50 px-2.5 py-1 text-xs">
                      <span className="font-bold text-carbon-800">{v.attribute}:</span>{' '}
                      <span className="text-carbon-600">{v.values.join(', ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Componentes del Kit o Receta de Fabricación */}
            {selectedProduct.type === 'kit' && selectedProduct.kitItems && selectedProduct.kitItems.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-carbon-400">
                  Componentes del Kit ({selectedProduct.kitBillingMode === 'single' ? 'Factura como unidad' : 'Factura por separado'})
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedProduct.kitItems.map((ki) => {
                    const comp = products.find((x) => x.id === ki.productId);
                    return (
                      <span key={ki.productId} className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-medium text-emerald-900">
                        {ki.quantity}× {comp?.name ?? 'Producto'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
            {selectedProduct.allowManufacturing && selectedProduct.manufacturingRecipe && selectedProduct.manufacturingRecipe.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-carbon-400">Receta de Fabricación</p>
                <div className="flex flex-wrap gap-2">
                  {selectedProduct.manufacturingRecipe.map((ri) => {
                    const comp = products.find((x) => x.id === ri.productId);
                    return (
                      <span key={ri.productId} className="rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-xs font-medium text-sky-900">
                        {ri.quantity}× {comp?.name ?? 'Insumo'}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="shrink-0 flex flex-col items-center gap-2">
            <label className="group relative w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden border border-carbon-200/90 bg-carbon-50 shadow-xs flex items-center justify-center cursor-pointer">
              {selectedProduct.imageUrl ? (
                <img
                  src={selectedProduct.imageUrl}
                  alt={selectedProduct.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-carbon-400 p-4 text-center">
                  <ImagePlus className="h-9 w-9 text-emerald-600" />
                  <span className="text-xs font-semibold text-carbon-600">Subir foto del producto</span>
                </div>
              )}

              <div className="absolute inset-0 bg-carbon-950/0 group-hover:bg-carbon-950/45 transition-colors flex items-end justify-center p-2.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 text-carbon-950 text-[11px] font-bold shadow-sm opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <ImagePlus className="h-3.5 w-3.5 text-emerald-600" />
                  {selectedProduct.imageUrl ? 'Cambiar imagen' : 'Añadir imagen'}
                </span>
              </div>

              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const res = await uploadPublicAsset(organizationId, 'products', file);
                  if (!res.ok || !res.url) {
                    onNotify(res.error || 'No se pudo subir la imagen.');
                    return;
                  }
                  updateProduct(selectedProduct.id, { imageUrl: res.url });
                  onNotify(`Imagen de "${selectedProduct.name}" actualizada.`);
                }}
              />
            </label>

            {selectedProduct.imageUrl && (
              <button
                type="button"
                onClick={() => {
                  updateProduct(selectedProduct.id, { imageUrl: undefined });
                  onNotify(`Imagen de "${selectedProduct.name}" eliminada.`);
                }}
                className="text-[11px] font-semibold text-carbon-400 hover:text-rose-600 transition-colors cursor-pointer"
              >
                Quitar imagen
              </button>
            )}
          </div>
        </div>

        {/* Existencias por Sucursal */}
        {selectedProduct.trackStock && (
          <div className="premium-card rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100 font-display text-sm font-bold text-carbon-950">
              Existencias por Sucursal
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-semibold">Ubicación</th>
                    <th className="text-left px-5 py-2.5 font-semibold">Existencias</th>
                    <th className="text-right px-5 py-2.5 font-semibold">Cantidad Mínima</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {selectedProduct.stockByBranch.map((b) => (
                    <tr key={b.branch}>
                      <td className="px-5 py-3 font-semibold text-carbon-900">{b.branch}</td>
                      <td className="px-5 py-3 tabular-nums">
                        <span className="font-bold text-carbon-950">{b.quantity}</span>
                        {b.reserved > 0 && (
                          <span className="ml-2 text-sky-600 font-medium">({b.reserved} apartado)</span>
                        )}
                        {b.quantity <= b.minStock && (
                          <span className="ml-2 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">
                            Requiere reposición
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-carbon-500">{b.minStock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Listas de precios */}
        <div className="premium-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100 font-display text-sm font-bold text-carbon-950">
            Listas de Precios
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-carbon-50 text-carbon-500">
                <tr>
                  <th className="text-left px-5 py-2.5 font-semibold">Lista de Precios</th>
                  <th className="text-right px-5 py-2.5 font-semibold">Precio de Venta (Impuestos Incluidos)</th>
                  <th className="text-right px-5 py-2.5 font-semibold">Margen</th>
                  <th className="text-right px-5 py-2.5 font-semibold">Ganancia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-100">
                {selectedProduct.priceLists.map((pl) => {
                  const { margin, profit } = computeMarginAndProfit(pl.price, selectedProduct.cost, {
                    chargeTaxes: selectedProduct.chargeTaxes,
                    iva: selectedProduct.iva,
                    ieps: selectedProduct.ieps,
                    costIncludesTax: selectedProduct.costIncludesTax,
                  });
                  return (
                    <tr key={pl.id}>
                      <td className="px-5 py-3 font-semibold text-carbon-900">{pl.name}</td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums">{formatMXN(pl.price)}</td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums text-emerald-700">{margin}%</td>
                      <td className="px-5 py-3 text-right font-semibold tabular-nums text-carbon-800">{formatMXN(profit)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Últimos Movimientos */}
        <div className="premium-card rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center justify-between gap-3">
            <span className="font-display text-sm font-bold text-carbon-950">Últimos Movimientos</span>
            <button
              type="button"
              onClick={() => {
                setKardexFilter(selectedProduct.name);
                setView('kardex');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-carbon-200 bg-white text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Ver Todos los Movimientos
            </button>
          </div>
          {productMovements.length === 0 ? (
            <p className="py-8 text-center text-xs text-carbon-400">Sin movimientos registrados aún para este artículo.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-semibold">Fecha</th>
                    <th className="text-left px-5 py-2.5 font-semibold">Movimiento</th>
                    <th className="text-right px-5 py-2.5 font-semibold">Stock Anterior</th>
                    <th className="text-center px-5 py-2.5 font-semibold">Tipo</th>
                    <th className="text-right px-5 py-2.5 font-semibold">Cantidad</th>
                    <th className="text-right px-5 py-2.5 font-semibold">Nuevo Stock</th>
                    <th className="text-left px-5 py-2.5 font-semibold">Ubicación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {productMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-5 py-3 text-carbon-600 whitespace-nowrap">{formatShortDate(m.date)}</td>
                      <td className="px-5 py-3 font-medium text-carbon-900">{m.reference}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-carbon-500">{m.previousStock}</td>
                      <td className="px-5 py-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            m.type === 'entrada' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {m.type === 'entrada' ? '↑ Entrada' : '↓ Salida'}
                        </span>
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-bold tabular-nums ${
                          m.quantity >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums text-carbon-950">{m.newStock}</td>
                      <td className="px-5 py-3 text-carbon-600">{m.branch}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modals de detalle */}
        <ConfirmModal
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="¿Eliminar producto?"
          message={(() => {
            if (!deleteTarget) return '';
            const totalQty = getProductTotalStock(deleteTarget);
            const usedInKits = products.filter(
              (p) =>
                p.id !== deleteTarget.id &&
                ((p.kitItems ?? []).some((k) => k.productId === deleteTarget.id) ||
                  (p.manufacturingRecipe ?? []).some((r) => r.productId === deleteTarget.id))
            );
            const warnings: string[] = [];
            if (totalQty > 0) warnings.push(`tiene ${totalQty} ${deleteTarget.unit} en existencias`);
            if (usedInKits.length > 0)
              warnings.push(`es componente de ${usedInKits.length} kit(s)/receta(s): ${usedInKits.map((k) => k.name).join(', ')}`);
            return warnings.length > 0
              ? `⚠️ Atención: "${deleteTarget.name}" ${warnings.join(' y ')}. Si lo eliminas se quitará de los kits/recetas donde participa y no se podrá deshacer.`
              : `Se eliminará "${deleteTarget.name}" de tu catálogo. Esta acción no se puede deshacer.`;
          })()}
          confirmLabel="Eliminar"
          tone="danger"
          onConfirm={() => {
            if (!deleteTarget) return;
            deleteProduct(deleteTarget.id);
            onNotify(`Producto "${deleteTarget.name}" eliminado.`);
            setSelectedProductId(null);
            setView('list');
          }}
        />

        <ResponsiveModal
          open={Boolean(catalogPreview)}
          onClose={() => setCatalogPreview(null)}
          title="Vista previa en Catálogo en Línea"
          maxWidth="max-w-sm"
        >
          {catalogPreview && (
            <div className="space-y-4 text-center">
              <div className="flex justify-center">
                <ProductAvatar product={catalogPreview} size="lg" />
              </div>
              <div>
                <span className="text-[11px] uppercase tracking-wider text-emerald-600 font-bold">
                  {catalogPreview.category}
                </span>
                <h3 className="font-display text-lg font-bold text-carbon-950 mt-0.5">{catalogPreview.name}</h3>
                {catalogPreview.description && (
                  <p className="text-xs text-carbon-500 mt-1">{catalogPreview.description}</p>
                )}
              </div>
              <p className="text-2xl font-extrabold text-carbon-950 tabular-nums">
                {formatMXN(getProductPublicPrice(catalogPreview))}
              </p>
              <div className="rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold py-2.5 px-4">
                {catalogPreview.showInCatalog &&
                productPrefs.categoryMeta[catalogPreview.category]?.showInCatalog !== false
                  ? 'Disponible en tu catálogo compartible por WhatsApp'
                  : !catalogPreview.showInCatalog
                    ? 'Oculto actualmente en tu catálogo en línea'
                    : `La categoría "${catalogPreview.category}" está oculta en el catálogo en línea`}
              </div>
            </div>
          )}
        </ResponsiveModal>
      </div>
    );
  }

  /* ---------------- Vista Principal: Lista de Productos (Página 1) ---------------- */
  const toggleSelectAll = () => {
    if (selectedIds.length === filteredProducts.length) setSelectedIds([]);
    else setSelectedIds(filteredProducts.map((p) => p.id));
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      {/* Header + acciones */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">Productos</h1>
          <p className="text-xs text-carbon-500">
            {products.length} artículos en catálogo · Productos físicos, servicios y kits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLabelsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <Barcode className="h-3.5 w-3.5 text-carbon-500" />
            <span className="hidden sm:inline">Crear Etiquetas</span>
            <span className="sm:hidden">Etiquetas</span>
          </button>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-carbon-500" />
            <span className="hidden md:inline">Descargar Productos</span>
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-carbon-500" />
            <span className="hidden md:inline">Importar Productos</span>
          </button>

          {/* Split Dropdown: Agregar Producto (3 apartados de Página 1) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setAddMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 transition-colors shadow-sm cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Agregar Producto
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${addMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {addMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setAddMenuOpen(false)} />
                <div className="absolute right-0 mt-2 w-72 z-40 rounded-2xl bg-white shadow-2xl shadow-carbon-950/15 ring-1 ring-carbon-950/10 p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setQuickCreateType('producto');
                      setQuickCreateOpen(true);
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <span className="h-8 w-8 rounded-lg bg-carbon-100 text-carbon-800 flex items-center justify-center shrink-0">
                      <Tag className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nuevo Producto</span>
                      <span className="block text-[11px] text-carbon-500">Añade un producto físico a tu negocio</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setQuickCreateType('servicio');
                      setQuickCreateOpen(true);
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <Wrench className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nuevo Servicio</span>
                      <span className="block text-[11px] text-carbon-500">Ofrece un servicio a tus clientes</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      setEditorMode('create');
                      setEditorDraft({ type: 'kit' });
                      setView('editor');
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <span className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <Layers className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nuevo Kit de Productos</span>
                      <span className="block text-[11px] text-carbon-500">
                        Combina uno o más productos en un kit y asígnale un precio
                      </span>
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Barra de búsqueda, Filtros, Sucursal y Ordenar */}
      <div className="premium-card rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, SKU o código de barras…"
            className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2 text-xs text-carbon-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterDrawerOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              activeFiltersCount > 0
                ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                : 'border-carbon-200 bg-white text-carbon-700 hover:bg-carbon-50'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filtrar
            {activeFiltersCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px]">
                {activeFiltersCount}
              </span>
            )}
          </button>

          <div className="relative flex items-center">
            <Building2 className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
            <select
              value={branch}
              onChange={(e) => setBranch(e.target.value as 'all' | BranchName)}
              className="rounded-xl border border-carbon-200 bg-white pl-8 pr-7 py-2 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              <option value="all">Todas las Ubicaciones</option>
              {branchList.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="relative flex items-center">
            <ArrowUpDown className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="rounded-xl border border-carbon-200 bg-white pl-8 pr-7 py-2 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              <option value="name_asc">Nombre (A - Z)</option>
              <option value="name_desc">Nombre (Z - A)</option>
              <option value="sku_asc">SKU (A - Z)</option>
              <option value="sku_desc">SKU (Z - A)</option>
              <option value="cat_asc">Categoría (A - Z)</option>
              <option value="cat_desc">Categoría (Z - A)</option>
              <option value="stock_asc">Menos Stock</option>
              <option value="stock_desc">Mayor Stock</option>
              <option value="created_asc">Creación (antiguos primero)</option>
              <option value="created_desc">Creación (recientes primero)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Barra de acciones en lote */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl carbon-surface text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">
            <span className="text-emerald-400 tabular-nums">{selectedIds.length}</span> producto(s) seleccionado(s)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLabelsOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 font-semibold cursor-pointer"
            >
              Crear Etiquetas
            </button>
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 font-semibold cursor-pointer"
            >
              Descargar
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2 py-1.5 text-carbon-400 hover:text-white cursor-pointer"
            >
              Limpiar
            </button>
          </div>
        </div>
      )}

      {/* Tabla Desktop + Cards Móvil */}
      <div className="premium-card rounded-2xl overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <Package className="h-8 w-8 text-carbon-300 mx-auto" />
            <p className="text-sm font-bold text-carbon-800">No encontramos productos</p>
            <p className="text-xs text-carbon-500">Prueba cambiando los filtros o crea un nuevo producto.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="w-10 px-4 py-3 text-left">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === filteredProducts.length && filteredProducts.length > 0}
                        onChange={toggleSelectAll}
                        className="accent-emerald-600 cursor-pointer"
                      />
                    </th>
                    <th className="text-left px-3 py-3 font-semibold">Producto</th>
                    <th className="text-left px-3 py-3 font-semibold">Stock</th>
                    <th className="text-left px-3 py-3 font-semibold">Categoría</th>
                    <th className="text-right px-5 py-3 font-semibold">Precio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {filteredProducts.map((p) => {
                    const st = getProductTotalStock(p, branch);
                    const min = getProductMinStock(p, branch);
                    const isLow = p.trackStock && st <= min;
                    return (
                      <tr
                        key={p.id}
                        className="hover:bg-carbon-50/80 transition-colors group"
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(p.id)}
                            onChange={() => toggleSelectOne(p.id)}
                            className="accent-emerald-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProductId(p.id);
                              setView('detail');
                            }}
                            className="flex items-center gap-3 text-left cursor-pointer"
                          >
                            <ProductAvatar product={p} />
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-carbon-950 group-hover:text-emerald-700 transition-colors truncate">
                                {p.name}
                              </span>
                              <span className="block text-[11px] text-carbon-400 font-mono">
                                {p.sku}
                                {p.type !== 'producto' && ` · ${p.type.toUpperCase()}`}
                              </span>
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          {p.type === 'servicio' ? (
                            <span className="px-2.5 py-1 rounded-full bg-carbon-100 text-carbon-600 text-[11px] font-semibold">
                              Servicio
                            </span>
                          ) : p.type === 'kit' ? (
                            <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 text-[11px] font-semibold tabular-nums">
                              Kit · {getProductAvailableStock(p, branch === 'all' ? undefined : branch, products)} disp. ({p.kitItems?.length ?? 0} ítems)
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums ${
                                st <= 0
                                  ? 'bg-rose-50 text-rose-700'
                                  : isLow
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {st} {p.unit.toLowerCase()}s
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-carbon-600">{p.category}</td>
                        <td className="px-5 py-3 text-right font-extrabold text-carbon-950 tabular-nums">
                          {formatMXN(getProductPublicPrice(p))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-carbon-100">
              {filteredProducts.map((p) => {
                const st = getProductTotalStock(p, branch);
                const min = getProductMinStock(p, branch);
                const isLow = p.trackStock && st <= min;
                return (
                  <div
                    key={p.id}
                    onClick={() => {
                      setSelectedProductId(p.id);
                      setView('detail');
                    }}
                    className="p-4 flex items-center gap-3 active:bg-carbon-50 cursor-pointer"
                  >
                    <ProductAvatar product={p} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-carbon-950 truncate">{p.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-[11px] text-carbon-500">{p.category}</span>
                        <span className="text-carbon-300">·</span>
                        {p.type === 'producto' ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                              st <= 0
                                ? 'bg-rose-50 text-rose-700'
                                : isLow
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {st} uds
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-carbon-100 text-carbon-600 text-[10px] font-bold capitalize">
                            {p.type}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold text-carbon-950 tabular-nums">
                        {formatMXN(getProductPublicPrice(p))}
                      </p>
                      <ChevronRight className="h-4 w-4 text-carbon-300 ml-auto mt-0.5" />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Filter Drawer (Páginas 14–15) */}
      <FilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        activeCount={activeFiltersCount}
        onClear={() => setFilters(emptyFilters)}
      >
        <div className="bg-white rounded-2xl p-4 space-y-3 border border-carbon-950/[0.06]">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Categorías</label>
            <select
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            >
              <option value="">Todas las Categorías</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Marcas</label>
            <select
              value={filters.brand}
              onChange={(e) => setFilters((f) => ({ ...f, brand: e.target.value }))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            >
              <option value="">Todas las Marcas</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(
          [
            {
              title: 'Tipo',
              key: 'type' as const,
              opts: [
                { v: 'producto', l: 'Producto' },
                { v: 'servicio', l: 'Servicio' },
                { v: 'kit', l: 'Kit' },
              ],
            },
            {
              title: 'Código de Barras',
              key: 'barcode' as const,
              opts: [
                { v: 'with', l: 'Con código' },
                { v: 'without', l: 'Sin código' },
              ],
            },
            {
              title: 'Catálogo en Línea',
              key: 'catalog' as const,
              opts: [
                { v: 'visible', l: 'Visible' },
                { v: 'hidden', l: 'No visible' },
              ],
            },
            {
              title: 'Punto de Venta',
              key: 'pos' as const,
              opts: [
                { v: 'visible', l: 'Visible' },
                { v: 'hidden', l: 'No visible' },
              ],
            },
            {
              title: 'Receta',
              key: 'prescription' as const,
              opts: [
                { v: 'yes', l: 'Requiere' },
                { v: 'no', l: 'No requiere' },
              ],
            },
            ...(productPrefs.showManufacturingSection
              ? [
                  {
                    title: 'Fabricación',
                    key: 'manufacturing' as const,
                    opts: [
                      { v: 'yes', l: 'Fabricable' },
                      { v: 'no', l: 'No fabricable' },
                    ],
                  },
                ]
              : []),
            {
              title: 'Existencias',
              key: 'stockState' as const,
              opts: [
                { v: 'in_stock', l: 'Con stock' },
                { v: 'out_of_stock', l: 'Sin stock' },
                { v: 'low_stock', l: 'Requiere reposición' },
              ],
            },
          ] as const
        ).map((group) => (
          <div key={group.key} className="bg-white rounded-2xl p-4 border border-carbon-950/[0.06] space-y-2.5">
            <p className="text-xs font-bold text-carbon-900">{group.title}</p>
            <div className="flex flex-wrap gap-2">
              {group.opts.map((o) => {
                const active = filters[group.key] === o.v;
                return (
                  <button
                    key={o.v}
                    type="button"
                    onClick={() =>
                      setFilters((f) => ({
                        ...f,
                        [group.key]: active ? '' : o.v,
                      }))
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      active
                        ? 'bg-carbon-950 text-white border-carbon-950'
                        : 'bg-white text-carbon-700 border-carbon-200 hover:bg-carbon-50'
                    }`}
                  >
                    {active && <Check className="h-3 w-3 inline mr-1" />}
                    {o.l}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </FilterDrawer>

      {/* Modals */}
      <QuickCreateProductModal
        open={quickCreateOpen}
        initialType={quickCreateType}
        onClose={() => setQuickCreateOpen(false)}
        onGoToFullEditor={(draft) => {
          setEditorMode('create');
          setEditorDraft(draft);
          setView('editor');
        }}
        onCreated={(p) => onNotify(`"${p.name}" agregado a tu catálogo.`)}
      />

      <LabelPrintWizardModal
        open={labelsOpen}
        onClose={() => setLabelsOpen(false)}
        allProducts={products}
        selectedIds={selectedIds}
        filteredProducts={filteredProducts}
      />

      <ExportProductsModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        allProducts={products}
        selectedIds={selectedIds}
        filteredProducts={filteredProducts}
        onExported={onNotify}
      />

      <ImportProductsModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onOpenExport={() => setExportOpen(true)}
        onImported={onNotify}
      />
    </div>
  );
}
