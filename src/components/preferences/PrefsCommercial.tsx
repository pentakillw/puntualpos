import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Box,
  Building2,
  ChevronDown,
  ChevronRight,
  Edit3,
  Factory,
  HelpCircle,
  ImagePlus,
  Layers,
  MoreHorizontal,
  Package,
  Plus,
  Rocket,
  Search,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  SAT_UNITS_CATALOG,
  usePreferences,
  type PriceListDefinition,
  type QuantityPriceTier,
  type QuoteValidityPreset,
  type SaleNumberingSeries,
} from '../../data/preferencesStore';
import { getProductPublicPrice, useInventory } from '../../data/inventoryStore';
import { useBusiness } from '../../data/businessStore';
import { useAuth } from '../../data/authStore';
import { uploadPublicAsset } from '../../lib/supabaseStorage';
import { ProductAvatar } from '../inventory/ui';
import type { PrefSectionProps } from './PrefsGeneralAndTeam';

/* ================================================================== */
/* 1. VENTAS                                                          */
/* ================================================================== */

export function SalesPrefsView({ onNotify }: PrefSectionProps) {
  const {
    branches,
    salesConfig,
    updateSalesConfig,
    addSaleNumbering,
    updateSaleNumbering,
    deleteSaleNumbering,
    setDefaultSaleNumbering,
  } = usePreferences();

  const [collapsedBranches, setCollapsedBranches] = useState<Record<string, boolean>>({});
  const [menuId, setMenuId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'none' | 'create' | 'edit'>('none');
  const [modalBranch, setModalBranch] = useState(branches[0]?.name ?? 'Sucursal Principal');

  useEffect(() => {
    if (branches.length > 0 && !branches.some((b) => b.name === modalBranch)) {
      setModalBranch(branches[0].name);
    }
  }, [branches, modalBranch]);
  const [editingSeries, setEditingSeries] = useState<SaleNumberingSeries | null>(null);
  const [fName, setFName] = useState('');
  const [fSerie, setFSerie] = useState('');
  const [fNext, setFNext] = useState('1');

  const openCreate = (branchName: string) => {
    setModalBranch(branchName);
    setEditingSeries(null);
    setFName('');
    setFSerie('');
    setFNext('1');
    setModalMode('create');
  };

  const openEdit = (s: SaleNumberingSeries) => {
    setMenuId(null);
    setModalBranch(s.branchName);
    setEditingSeries(s);
    setFName(s.name);
    setFSerie(s.serie);
    setFNext(String(s.nextNumber));
    setModalMode('edit');
  };

  const saveNumbering = (e: React.FormEvent) => {
    e.preventDefault();
    const nextNum = Math.max(1, parseInt(fNext, 10) || 1);
    if (!fName.trim()) return;
    if (modalMode === 'edit' && editingSeries) {
      updateSaleNumbering(editingSeries.id, {
        name: fName.trim(),
        serie: fSerie.trim().toUpperCase(),
        nextNumber: nextNum,
      });
      onNotify(`Numeración "${fName.trim()}" actualizada.`);
    } else {
      addSaleNumbering({
        branchName: modalBranch,
        name: fName.trim(),
        serie: fSerie.trim().toUpperCase(),
        nextNumber: nextNum,
        isDefault: false,
      });
      onNotify(`Numeración "${fName.trim()}" agregada a ${modalBranch}.`);
    }
    setModalMode('none');
  };

  const nextInt = Math.max(1, parseInt(fNext, 10) || 1);
  const prefix = fSerie.trim() ? `${fSerie.trim().toUpperCase()}-` : '#';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Ventas</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Controla la numeración de folios por sucursal, ventas sin stock y margen mínimo.
        </p>
      </div>

      {/* Numeración de Ventas */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Numeración de Ventas</h3>
        </div>
        <div className="p-5 space-y-4">
          {branches.map((b) => {
            const list = salesConfig.numberings.filter((n) => n.branchName === b.name);
            const isCollapsed = collapsedBranches[b.name];
            return (
              <div key={b.id} className="rounded-xl border border-carbon-200/80 overflow-visible">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedBranches((prev) => ({ ...prev, [b.name]: !prev[b.name] }))
                  }
                  className="w-full px-4 py-3 bg-carbon-50/70 flex items-center justify-between text-left cursor-pointer rounded-t-xl"
                >
                  <span className="flex items-center gap-2.5 text-xs font-bold text-carbon-900">
                    <span className="h-7 w-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                      <Building2 className="h-3.5 w-3.5" />
                    </span>
                    {b.name}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-carbon-400 transition-transform ${isCollapsed ? '' : 'rotate-180'}`}
                  />
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-carbon-100">
                    <div className="grid grid-cols-12 px-4 py-2 text-[11px] font-semibold text-carbon-500 bg-white">
                      <span className="col-span-5">Nombre</span>
                      <span className="col-span-3 flex items-center gap-1">
                        Serie <HelpCircle className="h-3 w-3 text-carbon-400" />
                      </span>
                      <span className="col-span-3 flex items-center gap-1">
                        Siguiente Número <HelpCircle className="h-3 w-3 text-carbon-400" />
                      </span>
                      <span className="col-span-1" />
                    </div>

                    {list.map((n) => (
                      <div key={n.id} className="grid grid-cols-12 items-center px-4 py-3 text-xs bg-white">
                        <div className="col-span-5 flex items-center gap-2">
                          <span className="font-semibold text-carbon-900">{n.name}</span>
                          {n.isDefault && (
                            <span className="px-2 py-0.5 rounded-full bg-carbon-100 text-carbon-600 text-[10px] font-semibold">
                              Predeterminada
                            </span>
                          )}
                        </div>
                        <span className="col-span-3 text-carbon-600 font-mono">{n.serie || '-'}</span>
                        <span className="col-span-3 text-carbon-800 font-mono font-semibold">{n.nextNumber}</span>
                        <div className="col-span-1 text-right relative">
                          <button
                            type="button"
                            onClick={() => setMenuId(menuId === n.id ? null : n.id)}
                            className="p-1 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                          {menuId === n.id && (
                            <div className="absolute right-0 mt-1 w-48 rounded-xl bg-white border border-carbon-200 shadow-lg py-1 z-20 text-left">
                              <button
                                type="button"
                                onClick={() => openEdit(n)}
                                className="w-full px-3 py-2 text-xs font-medium text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                              >
                                Editar numeración
                              </button>
                              {!n.isDefault && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDefaultSaleNumbering(n.id);
                                      setMenuId(null);
                                      onNotify(`"${n.name}" ahora es la numeración predeterminada de ${b.name}.`);
                                    }}
                                    className="w-full px-3 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                  >
                                    Usar como predeterminada
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteSaleNumbering(n.id);
                                      setMenuId(null);
                                      onNotify(`Numeración "${n.name}" eliminada.`);
                                    }}
                                    className="w-full px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    Eliminar
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => openCreate(b.name)}
                      className="w-full px-4 py-2.5 text-left text-xs font-semibold text-sky-600 hover:bg-sky-50/50 flex items-center gap-1.5 cursor-pointer rounded-b-xl"
                    >
                      <Plus className="h-3.5 w-3.5" /> Agregar Numeración
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Ventas sin Stock */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Ventas sin Stock</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer hover:bg-carbon-50/50">
          <input
            type="checkbox"
            checked={salesConfig.allowOutOfStockSales}
            onChange={(e) => {
              updateSalesConfig({ allowOutOfStockSales: e.target.checked });
              onNotify(
                e.target.checked
                  ? 'Ahora se permite vender productos con stock agotado en POS.'
                  : 'Se restringió la venta de productos sin stock en POS.'
              );
            }}
            className="accent-emerald-600 rounded"
          />
          <span>Permitir vender productos con stock agotado</span>
        </label>
      </div>

      {/* Margen de Ganancia */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Margen de Ganancia</h3>
        </div>
        <div className="p-5 space-y-3">
          <label className="flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="checkbox"
              checked={salesConfig.enforceMinMargin}
              onChange={(e) => {
                updateSalesConfig({ enforceMinMargin: e.target.checked });
                onNotify('Configuración de margen mínimo actualizada.');
              }}
              className="accent-emerald-600 rounded"
            />
            <span>Establecer un margen mínimo de ganancia por producto</span>
          </label>
          {salesConfig.enforceMinMargin && (
            <div className="pl-7 flex items-center gap-2">
              <span className="text-xs text-carbon-600">Margen mínimo:</span>
              <div className="flex items-center rounded-xl border border-carbon-200 overflow-hidden w-28">
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={salesConfig.minMarginPercent}
                  onChange={(e) =>
                    updateSalesConfig({ minMarginPercent: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-3 py-1.5 text-xs font-semibold text-carbon-900 focus:outline-none"
                />
                <span className="px-2.5 py-1.5 bg-carbon-50 border-l border-carbon-200 text-xs font-bold text-carbon-500">
                  %
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Crear / Editar Numeración */}
      {modalMode !== 'none' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={saveNumbering}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">
                {modalMode === 'edit' ? 'Editar Numeración' : 'Agregar Numeración'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode('none')}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-carbon-50 border border-carbon-100 p-3.5 flex items-center gap-3">
                <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Building2 className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-bold text-carbon-900">{modalBranch}</p>
                  <p className="text-[11px] text-carbon-500 font-mono">
                    Siguientes Ventas: {prefix}
                    {nextInt}, {prefix}
                    {nextInt + 1}, {prefix}
                    {nextInt + 2}...
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre</label>
                <input
                  type="text"
                  required
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder="Ej: Efectivo"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Serie</label>
                <input
                  type="text"
                  value={fSerie}
                  onChange={(e) => setFSerie(e.target.value)}
                  placeholder="Ej: F"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Siguiente Número</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={fNext}
                  onChange={(e) => setFNext(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalMode('none')}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!fName.trim()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {modalMode === 'edit' ? 'Guardar' : 'Crear'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 2. COTIZACIONES                                                    */
/* ================================================================== */

const VALIDITY_OPTIONS: { value: QuoteValidityPreset; label: string }[] = [
  { value: '1d', label: '1 día' },
  { value: '3d', label: '3 días' },
  { value: '7d', label: '7 días' },
  { value: '15d', label: '15 días' },
  { value: '30d', label: '30 días' },
  { value: 'none', label: 'Sin vencimiento' },
  { value: 'custom', label: 'Personalizado' },
];

export function QuotesPrefsView({ onNotify }: PrefSectionProps) {
  const { quotesConfig, updateQuotesConfig } = usePreferences();

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Cotizaciones</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Valores predeterminados aplicados automáticamente al crear nuevas cotizaciones.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Impuestos en Cotizaciones</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer hover:bg-carbon-50/50">
          <input
            type="checkbox"
            checked={quotesConfig.breakdownTaxes}
            onChange={(e) => {
              updateQuotesConfig({ breakdownTaxes: e.target.checked });
              onNotify('Desglose de impuestos en cotizaciones actualizado.');
            }}
            className="accent-emerald-600 rounded"
          />
          <span>Desglosar Impuestos en Cotizaciones</span>
        </label>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Stock en las Cotizaciones</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer hover:bg-carbon-50/50">
          <input
            type="checkbox"
            checked={quotesConfig.alertLowStock}
            onChange={(e) => {
              updateQuotesConfig({ alertLowStock: e.target.checked });
              onNotify('Alerta de stock en cotizaciones actualizada.');
            }}
            className="accent-emerald-600 rounded"
          />
          <span>Alertar al cotizar productos con stock insuficiente</span>
        </label>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Vigencia</h3>
        </div>
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs font-medium text-carbon-800">Vigencia predeterminada</span>
          <div className="flex items-center gap-2">
            <select
              value={quotesConfig.defaultValidity}
              onChange={(e) => {
                updateQuotesConfig({ defaultValidity: e.target.value as QuoteValidityPreset });
                onNotify('Vigencia predeterminada de cotizaciones guardada.');
              }}
              className="w-48 rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium text-carbon-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              {VALIDITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {quotesConfig.defaultValidity === 'custom' && (
              <div className="flex items-center rounded-xl border border-carbon-200 overflow-hidden w-28">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={quotesConfig.customValidityDays}
                  onChange={(e) =>
                    updateQuotesConfig({ customValidityDays: Math.max(1, Number(e.target.value) || 1) })
                  }
                  className="w-full px-2.5 py-2 text-xs focus:outline-none"
                />
                <span className="px-2 py-2 bg-carbon-50 border-l border-carbon-200 text-[11px] text-carbon-500">
                  días
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center gap-1.5">
          <h3 className="text-xs font-bold text-carbon-900">Nota Predeterminada</h3>
          <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
        </div>
        <div className="p-5 space-y-2">
          <textarea
            rows={3}
            value={quotesConfig.defaultNote}
            onChange={(e) => updateQuotesConfig({ defaultNote: e.target.value })}
            placeholder="Ingresar nota predeterminada"
            className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
          <p className="text-[11px] text-carbon-400">Se mostrará a tus clientes en todas tus cotizaciones.</p>
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 3. PRODUCTOS (6 Sub-secciones)                                     */
/* ================================================================== */

type ProductPrefSub = 'menu' | 'categories' | 'brands' | 'units' | 'lots' | 'stock' | 'manufacturing';

export function ProductsPrefsView({ onNotify }: PrefSectionProps) {
  const {
    products,
    categories,
    brands,
    allUnits,
    addCategory,
    renameCategory,
    deleteCategory,
    addBrand,
    renameBrand,
    deleteBrand,
    addCustomUnit,
    removeUnit,
  } = useInventory();
  const { organizationId } = useAuth();
  const { branches, productPrefs, updateProductPrefs, setCategoryMeta, renameCategoryMeta, deleteCategoryMeta } = usePreferences();

  const [subView, setSubView] = useState<ProductPrefSub>('menu');

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catShowCatalog, setCatShowCatalog] = useState(true);
  const [catImg, setCatImg] = useState<string | undefined>(undefined);
  const catImgRef = useRef<HTMLInputElement>(null);

  // Brand modal
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<string | null>(null);
  const [brandName, setBrandName] = useState('');

  // Unit modal
  const [unitModalOpen, setUnitModalOpen] = useState(false);
  const [unitSearch, setUnitSearch] = useState('');

  // Stock draft
  const [allowNegDraft, setAllowNegDraft] = useState(productPrefs.allowNegativeStock);
  const [alertNegDraft, setAlertNegDraft] = useState(productPrefs.alertNegativeStock);

  useEffect(() => {
    setAllowNegDraft(productPrefs.allowNegativeStock);
    setAlertNegDraft(productPrefs.alertNegativeStock);
  }, [productPrefs.allowNegativeStock, productPrefs.alertNegativeStock]);

  const openCatModal = (existing: string | null) => {
    setEditingCat(existing);
    setCatName(existing ?? '');
    const meta = existing ? productPrefs.categoryMeta[existing] : undefined;
    setCatShowCatalog(meta?.showInCatalog ?? true);
    setCatImg(meta?.imageUrl);
    setCatModalOpen(true);
  };

  const saveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = catName.trim();
    if (!clean) return;
    if (editingCat) {
      renameCategory(editingCat, clean);
      if (editingCat !== clean) renameCategoryMeta(editingCat, clean);
    } else {
      addCategory(clean);
    }
    setCategoryMeta(clean, { showInCatalog: catShowCatalog, imageUrl: catImg });
    onNotify(editingCat ? `Categoría "${clean}" actualizada.` : `Categoría "${clean}" creada.`);
    setCatModalOpen(false);
  };

  const openBrandModal = (existing: string | null) => {
    setEditingBrand(existing);
    setBrandName(existing ?? '');
    setBrandModalOpen(true);
  };

  const saveBrand = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = brandName.trim();
    if (!clean) return;
    if (editingBrand) {
      renameBrand(editingBrand, clean);
      onNotify(`Marca "${clean}" actualizada.`);
    } else {
      addBrand(clean);
      onNotify(`Marca "${clean}" creada.`);
    }
    setBrandModalOpen(false);
  };

  if (subView === 'categories') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('menu')}
              className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">Categorías de Productos</h2>
          </div>
          <button
            type="button"
            onClick={() => openCatModal(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Agregar Categoría
          </button>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-carbon-50/80 border-b border-carbon-100 text-carbon-500 font-semibold">
              <tr>
                <th className="px-5 py-3">Categoría</th>
                <th className="px-5 py-3">Cantidad de Productos</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {categories.map((cat) => {
                const count = products.filter((p) => p.category === cat).length;
                const meta = productPrefs.categoryMeta[cat];
                return (
                  <tr key={cat} className="hover:bg-carbon-50/50">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        {meta?.imageUrl ? (
                          <img src={meta.imageUrl} alt={cat} className="h-8 w-8 rounded-lg object-cover ring-1 ring-carbon-200" />
                        ) : (
                          <span className="h-8 w-8 rounded-lg bg-carbon-100 text-carbon-400 flex items-center justify-center">
                            <ImagePlus className="h-4 w-4" />
                          </span>
                        )}
                        <span className="font-semibold text-carbon-900">{cat}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-carbon-600">{count}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openCatModal(cat)}
                          className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteCategory(cat);
                            deleteCategoryMeta(cat);
                            onNotify(`Categoría "${cat}" eliminada.`);
                          }}
                          className="p-1 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button
            type="button"
            onClick={() => openCatModal(null)}
            className="w-full px-5 py-3 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/60 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Agregar Categoría
          </button>
        </div>

        {catModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
            <form
              onSubmit={saveCategory}
              className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-carbon-950">
                  {editingCat ? 'Editar Categoría' : 'Crear Categoría'}
                </h3>
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <input
                  ref={catImgRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (organizationId) {
                      const uploaded = await uploadPublicAsset(organizationId, 'categories', file);
                      if (uploaded.ok && uploaded.url) {
                        setCatImg(uploaded.url);
                        return;
                      }
                    }
                    const reader = new FileReader();
                    reader.onload = () => setCatImg(String(reader.result));
                    reader.readAsDataURL(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => catImgRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-carbon-300 bg-canvas/50 hover:bg-carbon-50 py-6 flex flex-col items-center justify-center gap-2 cursor-pointer"
                >
                  {catImg ? (
                    <img src={catImg} alt="Preview" className="h-14 w-14 rounded-xl object-cover" />
                  ) : (
                    <ImagePlus className="h-6 w-6 text-sky-600" />
                  )}
                  <span className="text-xs font-semibold text-sky-600">
                    {catImg ? 'Cambiar Imagen' : 'Añadir Imagen'}
                  </span>
                </button>

                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre de la Categoría</label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Indicar nombre"
                    className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={catShowCatalog}
                    onChange={(e) => setCatShowCatalog(e.target.checked)}
                    className="accent-emerald-600 rounded"
                  />
                  <span>Mostrar en el Catálogo en Línea</span>
                </label>
              </div>
              <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!catName.trim()}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {editingCat ? 'Guardar' : 'Crear Categoría'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (subView === 'brands') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('menu')}
              className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">Marcas</h2>
          </div>
          <button
            type="button"
            onClick={() => openBrandModal(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Agregar Marca
          </button>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-carbon-50/80 border-b border-carbon-100 text-carbon-500 font-semibold">
              <tr>
                <th className="px-5 py-3">Marca</th>
                <th className="px-5 py-3">Cantidad de Productos</th>
                <th className="px-5 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {brands.map((brand) => {
                const count = products.filter((p) => p.brand === brand).length;
                return (
                  <tr key={brand} className="hover:bg-carbon-50/50">
                    <td className="px-5 py-3.5 font-semibold text-carbon-900">{brand}</td>
                    <td className="px-5 py-3.5 font-mono text-carbon-600">{count}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openBrandModal(brand)}
                          className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            deleteBrand(brand);
                            onNotify(`Marca "${brand}" eliminada.`);
                          }}
                          className="p-1 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {brandModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
            <form
              onSubmit={saveBrand}
              className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-carbon-950">
                  {editingBrand ? 'Editar Marca' : 'Crear Marca'}
                </h3>
                <button
                  type="button"
                  onClick={() => setBrandModalOpen(false)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-6">
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre de la Marca</label>
                <input
                  type="text"
                  required
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Indicar nombre"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBrandModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!brandName.trim()}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  {editingBrand ? 'Guardar' : 'Crear Marca'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (subView === 'units') {
    const filteredSat = SAT_UNITS_CATALOG.filter((u) => {
      const q = unitSearch.trim().toLowerCase();
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.code.toLowerCase().includes(q);
    });

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('menu')}
              className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h2 className="font-display text-xl font-bold text-carbon-950">Unidades de Medida</h2>
              <p className="text-xs text-carbon-500">
                Configura las unidades de medida que deseas utilizar en PuntualPOS.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setUnitSearch('');
              setUnitModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" /> Agregar Nueva
          </button>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3 border-b border-carbon-100 text-xs font-bold text-carbon-600">Unidad de Medida</div>
          <div className="divide-y divide-carbon-100">
            {allUnits.map((u) => {
              const sat = SAT_UNITS_CATALOG.find((s) => s.name.toLowerCase() === u.toLowerCase());
              return (
                <div key={u} className="px-5 py-3.5 flex items-center justify-between text-xs hover:bg-carbon-50/50">
                  <span className="font-semibold text-carbon-900">
                    {u} {sat && <span className="text-carbon-400 font-mono font-normal">({sat.code})</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      removeUnit(u);
                      onNotify(`Unidad "${u}" removida.`);
                    }}
                    className="p-1 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Eliminar unidad"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {unitModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-carbon-950">Añadir Unidad de Medida</h3>
                <button
                  type="button"
                  onClick={() => setUnitModalOpen(false)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <input
                  type="text"
                  autoFocus
                  value={unitSearch}
                  onChange={(e) => setUnitSearch(e.target.value)}
                  placeholder="Buscar por nombre o clave SAT (ej. H87, Tonelada, Caja)..."
                  className="w-full rounded-xl border border-sky-400 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                />
                <div className="max-h-72 overflow-y-auto divide-y divide-carbon-100">
                  {filteredSat.map((u) => (
                    <button
                      key={u.code}
                      type="button"
                      onClick={() => {
                        addCustomUnit(u.name);
                        onNotify(`Unidad "${u.name} (${u.code})" agregada.`);
                        setUnitModalOpen(false);
                      }}
                      className="w-full py-3 px-2 flex items-center gap-3 hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <span className="h-8 w-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                        <Box className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-carbon-900">{u.name}</p>
                        <p className="text-[11px] font-mono text-carbon-400">{u.code}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (subView === 'lots') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Lotes y Caducidades</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Manejo de Lotes</h3>
          </div>
          <div className="divide-y divide-carbon-100">
            <label className="p-5 flex items-start gap-3 cursor-pointer hover:bg-carbon-50/50">
              <input
                type="radio"
                name="lotExit"
                checked={productPrefs.lotExitMode === 'manual'}
                onChange={() => {
                  updateProductPrefs({ lotExitMode: 'manual' });
                  onNotify('Modo de salida de lotes: Manual.');
                }}
                className="mt-1 accent-emerald-600"
              />
              <div>
                <p className="text-sm font-semibold text-carbon-900">Salida Manual</p>
                <p className="text-xs text-carbon-500">
                  En cada venta deberás seleccionar el lote del producto que estás vendiendo.
                </p>
              </div>
            </label>

            <label className="p-5 flex items-start gap-3 cursor-pointer hover:bg-carbon-50/50">
              <input
                type="radio"
                name="lotExit"
                checked={productPrefs.lotExitMode === 'auto'}
                onChange={() => {
                  updateProductPrefs({ lotExitMode: 'auto' });
                  onNotify('Modo de salida de lotes: Automática (FEFO).');
                }}
                className="mt-1 accent-emerald-600"
              />
              <div>
                <p className="text-sm font-semibold text-carbon-900">Salida Automática</p>
                <p className="text-xs text-carbon-500">
                  En cada venta el lote más pronto a expirar se seleccionará automáticamente.
                </p>
              </div>
            </label>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Otras Opciones</h3>
          </div>
          <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer hover:bg-carbon-50/50">
            <input
              type="checkbox"
              checked={productPrefs.showLotsOnInvoices}
              onChange={(e) => {
                updateProductPrefs({ showLotsOnInvoices: e.target.checked });
                onNotify('Preferencia de lotes en facturas guardada.');
              }}
              className="accent-emerald-600 rounded"
            />
            <span>Mostrar lotes y caducidades en las facturas</span>
          </label>
        </div>
      </div>
    );
  }

  if (subView === 'stock') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Manejo de Stock</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Traspasos y Ajustes de Inventario</h3>
          </div>
          <div className="p-5 space-y-3">
            <label className="flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={allowNegDraft}
                onChange={(e) => setAllowNegDraft(e.target.checked)}
                className="accent-emerald-600 rounded"
              />
              <span>Permitir generar stock negativo</span>
            </label>
            {allowNegDraft && (
              <label className="flex items-center gap-3 pl-6 text-xs font-medium text-carbon-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertNegDraft}
                  onChange={(e) => setAlertNegDraft(e.target.checked)}
                  className="accent-emerald-600 rounded"
                />
                <span>Alertar al generar stock negativo</span>
              </label>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setAllowNegDraft(productPrefs.allowNegativeStock);
              setAlertNegDraft(productPrefs.alertNegativeStock);
              setSubView('menu');
            }}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              updateProductPrefs({ allowNegativeStock: allowNegDraft, alertNegativeStock: alertNegDraft });
              onNotify('Configuración de manejo de stock guardada.');
              setSubView('menu');
            }}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            Guardar
          </button>
        </div>
      </div>
    );
  }

  if (subView === 'manufacturing') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Fabricación</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-carbon-950">Adquiere el Complemento de Fabricación</h3>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
              $259 por mes
            </span>
          </div>
          <p className="text-xs text-carbon-500">
            Suscríbete a un Plan de PuntualPOS y adquiere el complemento para fabricar tus productos de forma simple y
            organizada.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNotify('Complemento de Fabricación activado en tu prueba gratuita.')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-carbon-100 hover:bg-carbon-200 text-carbon-800 text-xs font-bold cursor-pointer"
            >
              <Rocket className="h-3.5 w-3.5" /> Adquirir Complemento
            </button>
            <Link
              to="/precios"
              className="px-3.5 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700"
            >
              Ver Planes
            </Link>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">General</h3>
          </div>
          <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="checkbox"
              checked={productPrefs.showManufacturingSection}
              onChange={(e) => {
                updateProductPrefs({ showManufacturingSection: e.target.checked });
                onNotify(
                  e.target.checked
                    ? 'Sección de Fabricación visible en Inventario.'
                    : 'Sección de Fabricación ocultada del menú.'
                );
              }}
              className="accent-emerald-600 rounded"
            />
            <span>Mostrar sección de Fabricación</span>
          </label>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Ubicación</h3>
          </div>
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-carbon-800">Ubicación de Fabricación por Defecto</span>
            <select
              value={productPrefs.defaultManufacturingBranch}
              onChange={(e) => {
                updateProductPrefs({ defaultManufacturingBranch: e.target.value });
                onNotify(`Ubicación de fabricación predeterminada: ${e.target.value}.`);
              }}
              className="w-56 rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold text-carbon-800"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Insumos</h3>
          </div>
          <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="checkbox"
              checked={productPrefs.allowOutOfStockInputs}
              onChange={(e) => {
                updateProductPrefs({ allowOutOfStockInputs: e.target.checked });
                onNotify('Regla de consumo de insumos actualizada.');
              }}
              className="accent-emerald-600 rounded"
            />
            <span>Permitir consumir insumos con stock agotado</span>
          </label>
        </div>
      </div>
    );
  }

  const productMenuRows: { id: ProductPrefSub; label: string; icon: typeof Tag; count?: string }[] = [
    { id: 'categories', label: 'Categorías', icon: Tag, count: `${categories.length}` },
    { id: 'brands', label: 'Marcas', icon: Package, count: `${brands.length}` },
    { id: 'units', label: 'Unidades de Medida', icon: Box, count: `${allUnits.length}` },
    { id: 'lots', label: 'Lotes y Caducidades', icon: Layers },
    { id: 'stock', label: 'Manejo de Stock', icon: Package },
    { id: 'manufacturing', label: 'Fabricación', icon: Factory },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Productos</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Organiza categorías, marcas, unidades SAT, lotes, stock negativo y fabricación.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Productos</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {productMenuRows.map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => setSubView(row.id)}
                className="w-full px-5 py-4 flex items-center justify-between hover:bg-carbon-50/70 transition text-left cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-semibold text-carbon-900">{row.label}</span>
                </span>
                <span className="flex items-center gap-2 text-xs text-carbon-400">
                  {row.count && <span className="font-mono">{row.count}</span>}
                  <ChevronRight className="h-4 w-4" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 4. LISTAS DE PRECIOS                                               */
/* ================================================================== */

export function PriceListsPrefsView({ onNotify, onNavigateTab }: PrefSectionProps) {
  const {
    branches,
    priceListsPrefs,
    addPriceList,
    renamePriceList,
    deletePriceList,
    setPriceListQuantityTiers,
    updatePriceListsPrefs,
  } = usePreferences();
  const { products, setProductPriceForList } = useInventory();
  const { customers } = useBusiness();

  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  // Modal Precios por Cantidad
  const [qtyModalProductId, setQtyModalProductId] = useState<string | null>(null);
  const [tiersDraft, setTiersDraft] = useState<QuantityPriceTier[]>([]);

  const selectedList: PriceListDefinition | undefined = priceListsPrefs.lists.find((l) => l.id === selectedListId);

  const openQtyModal = (productId: string) => {
    if (!selectedList) return;
    const existing = selectedList.quantityTiers[productId] ?? [
      { id: `t-${Date.now()}-1`, minQty: 6, unitPrice: 0 },
    ];
    setTiersDraft(existing.map((t) => ({ ...t })));
    setQtyModalProductId(productId);
  };

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    const created = addPriceList(newListName.trim());
    onNotify(`Lista de precios "${created.name}" creada.`);
    setNewListName('');
    setCreateModalOpen(false);
    setSelectedListId(created.id);
  };

  if (selectedList) {
    const branchesUsing = branches.filter((b) => b.defaultPriceList === selectedList.name).length;
    const clientsUsing = customers.filter((c) => c.priceList === selectedList.name).length;
    const filteredProducts = products.filter((p) => {
      const q = prodSearch.trim().toLowerCase();
      if (!q) return true;
      return `${p.name} ${p.sku} ${p.barcode}`.toLowerCase().includes(q);
    });
    const modalProduct = qtyModalProductId ? products.find((p) => p.id === qtyModalProductId) : null;

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedListId(null)}
              className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">Detalle de la Lista</h2>
          </div>
          {!selectedList.isDefault && (
            <button
              type="button"
              onClick={() => {
                deletePriceList(selectedList.id);
                onNotify(`Lista "${selectedList.name}" eliminada.`);
                setSelectedListId(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-rose-50 hover:text-rose-600 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Eliminar
            </button>
          )}
        </div>

        {/* Nombre */}
        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-5 flex items-center justify-between gap-3">
          <div className="flex-1">
            <p className="text-[11px] font-semibold text-carbon-400">Nombre</p>
            {renaming ? (
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  className="rounded-xl border border-carbon-200 px-3 py-1.5 text-sm font-bold"
                />
                <button
                  type="button"
                  onClick={() => {
                    renamePriceList(selectedList.id, renameDraft);
                    setRenaming(false);
                    onNotify('Nombre de lista actualizado.');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            ) : (
              <p className="text-base font-bold text-carbon-950 mt-0.5">{selectedList.name}</p>
            )}
          </div>
          {!selectedList.isDefault && !renaming && (
            <button
              type="button"
              onClick={() => {
                setRenameDraft(selectedList.name);
                setRenaming(true);
              }}
              className="p-2 rounded-xl border border-carbon-200 text-carbon-500 hover:text-carbon-900 cursor-pointer"
            >
              <Edit3 className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Tarjetas resumen Sucursales / Clientes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onNavigateTab?.('sucursales')}
            className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-4 flex items-center justify-between hover:border-emerald-400 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <Building2 className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-carbon-950">{branchesUsing} Sucursales</p>
                <p className="text-[11px] text-carbon-500">Con esta lista predeterminada</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-carbon-400" />
          </button>

          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <User className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-carbon-950">{clientsUsing} Clientes</p>
                <p className="text-[11px] text-carbon-500">Con esta lista asignada</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-carbon-400" />
          </div>
        </div>

        {/* Productos y precios */}
        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-carbon-100">
            <div className="relative">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder="Buscar producto"
                className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <div className="grid grid-cols-12 px-5 py-2.5 bg-carbon-50/70 border-b border-carbon-100 text-[11px] font-semibold text-carbon-500">
            <span className="col-span-7">Productos</span>
            <span className="col-span-5">Precio de Venta (Impuestos Incluidos)</span>
          </div>

          <div className="divide-y divide-carbon-100 max-h-[420px] overflow-y-auto">
            {filteredProducts.map((p) => {
              const entry = p.priceLists.find((pl) => pl.name === selectedList.name);
              const priceVal = entry ? entry.price : getProductPublicPrice(p);
              const tierCount = selectedList.quantityTiers[p.id]?.length ?? 0;

              return (
                <div key={p.id} className="grid grid-cols-12 items-center px-5 py-3 gap-2 hover:bg-carbon-50/40">
                  <div className="col-span-7 flex items-center gap-3 min-w-0">
                    <ProductAvatar product={p} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-carbon-900 truncate">{p.name}</p>
                      {tierCount > 0 && (
                        <span className="text-[10px] font-semibold text-emerald-700">
                          {tierCount} {tierCount === 1 ? 'escala' : 'escalas'} por cantidad
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="col-span-5 flex items-center gap-2">
                    <div className="flex items-center rounded-xl border border-carbon-200 bg-white overflow-hidden flex-1">
                      <span className="px-2.5 py-1.5 text-xs text-carbon-400">$</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={priceVal}
                        onChange={(e) =>
                          setProductPriceForList(p.id, selectedList.name, Number(e.target.value) || 0)
                        }
                        className="w-full py-1.5 pr-2 text-xs font-mono font-semibold text-carbon-900 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => openQtyModal(p.id)}
                      title="Precios por cantidad"
                      className="h-8 w-8 rounded-xl border border-carbon-200 hover:border-emerald-500 hover:text-emerald-700 flex items-center justify-center text-carbon-500 shrink-0 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Modal Precios por Cantidad */}
        {modalProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
            <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-carbon-950">Precios por Cantidad</h3>
                <button
                  type="button"
                  onClick={() => setQtyModalProductId(null)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="rounded-xl bg-carbon-50 border border-carbon-100 p-3 flex items-center gap-3">
                  <ProductAvatar product={modalProduct} size="sm" />
                  <span className="text-xs font-bold text-carbon-900">{modalProduct.name}</span>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold text-carbon-500">
                    <span className="col-span-5">Cantidad</span>
                    <span className="col-span-6">Precio</span>
                    <span className="col-span-1" />
                  </div>
                  {tiersDraft.map((t) => (
                    <div key={t.id} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-5 flex items-center rounded-xl border border-carbon-200 overflow-hidden">
                        <input
                          type="number"
                          min={1}
                          value={t.minQty}
                          onChange={(e) =>
                            setTiersDraft((prev) =>
                              prev.map((x) =>
                                x.id === t.id ? { ...x, minQty: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          className="w-full px-3 py-2 text-xs font-mono focus:outline-none"
                        />
                        <span className="px-2.5 py-2 bg-carbon-50 text-[11px] text-carbon-500 shrink-0">o más</span>
                      </div>
                      <div className="col-span-6 flex items-center rounded-xl border border-carbon-200 overflow-hidden">
                        <span className="px-2.5 py-2 text-xs text-carbon-400">$</span>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={t.unitPrice}
                          onChange={(e) =>
                            setTiersDraft((prev) =>
                              prev.map((x) =>
                                x.id === t.id ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) } : x
                              )
                            )
                          }
                          className="w-full py-2 text-xs font-mono focus:outline-none"
                        />
                        <span className="px-2.5 py-2 bg-carbon-50 text-[11px] text-carbon-500 shrink-0">
                          por Unidad
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTiersDraft((prev) => prev.filter((x) => x.id !== t.id))}
                        className="col-span-1 p-1.5 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer flex justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setTiersDraft((prev) => [
                        ...prev,
                        { id: `t-${Date.now()}`, minQty: (prev[prev.length - 1]?.minQty ?? 0) + 5, unitPrice: 0 },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-carbon-200 hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Agregar
                  </button>
                </div>
              </div>

              <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setQtyModalProductId(null)}
                  className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPriceListQuantityTiers(selectedList.id, modalProduct.id, tiersDraft);
                    onNotify(`Precios por cantidad guardados para "${modalProduct.name}".`);
                    setQtyModalProductId(null);
                  }}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Listas de Precios</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Configura las listas de precios que deseas ofrecerle a tus clientes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Lista
        </button>
      </div>

      {/* Listas */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Listas de Precios</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {priceListsPrefs.lists.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setSelectedListId(l.id)}
              className="w-full px-5 py-4 flex items-center justify-between hover:bg-carbon-50/70 text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-carbon-900">
                {l.name} {l.isDefault && <span className="text-xs font-normal text-carbon-400">(Por defecto)</span>}
              </span>
              <ChevronRight className="h-4 w-4 text-carbon-400" />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-sky-600 hover:bg-sky-50/50 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Nuevo
        </button>
      </div>

      {/* Listas Predeterminadas por Sucursal */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-visible">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Listas Predeterminadas</h3>
        </div>
        <div className="p-5 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-carbon-800">Listas Predeterminadas por Sucursal</span>
          <div className="relative">
            <button
              type="button"
              onClick={() => setBranchDropdownOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Editar <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {branchDropdownOpen && (
              <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white border border-carbon-200 shadow-xl py-1 z-20">
                {branches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setBranchDropdownOpen(false);
                      onNavigateTab?.('sucursales', { editBranchId: b.id });
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-carbon-800 hover:bg-carbon-50 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Building2 className="h-3.5 w-3.5 text-carbon-400" />
                      {b.name}
                    </span>
                    <span className="text-[10px] text-carbon-400">{b.defaultPriceList}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Precios Personalizados */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Precios Personalizados</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
          <input
            type="checkbox"
            checked={priceListsPrefs.allowCustomPrices}
            onChange={(e) => {
              updatePriceListsPrefs({ allowCustomPrices: e.target.checked });
              onNotify('Preferencia de precios personalizados guardada.');
            }}
            className="accent-emerald-600 rounded"
          />
          <span>Permitir ofrecer un precio personalizado de los productos</span>
        </label>
      </div>

      {/* Modal Crear Tipo de Precio */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateList}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-carbon-950">Crear Tipo de Precio</h3>
                <p className="text-xs text-carbon-500">Podrás utilizarlo en todos tus productos</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6">
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre</label>
              <input
                type="text"
                required
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="Mayorista"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!newListName.trim()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Crear
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 5. CLIENTES                                                        */
/* ================================================================== */

export function CustomersPrefsView({ onNotify }: PrefSectionProps) {
  const { customerPrefs, updateCustomerPrefs } = usePreferences();
  const [creditMode, setCreditMode] = useState(customerPrefs.creditMode);
  const [limit, setLimit] = useState(String(customerPrefs.defaultCreditLimit));
  const [creditDays, setCreditDays] = useState(String(customerPrefs.defaultCreditDays ?? 15));
  const [restrictOverdue, setRestrictOverdue] = useState(customerPrefs.restrictOverdueCredit);
  const [qrTickets, setQrTickets] = useState(customerPrefs.showPortalQrInTickets);
  const [qrPdfs, setQrPdfs] = useState(customerPrefs.showPortalQrInPdfs);

  useEffect(() => {
    setCreditMode(customerPrefs.creditMode);
    setLimit(String(customerPrefs.defaultCreditLimit));
    setCreditDays(String(customerPrefs.defaultCreditDays ?? 15));
    setRestrictOverdue(customerPrefs.restrictOverdueCredit);
    setQrTickets(customerPrefs.showPortalQrInTickets);
    setQrPdfs(customerPrefs.showPortalQrInPdfs);
  }, [
    customerPrefs.creditMode,
    customerPrefs.defaultCreditLimit,
    customerPrefs.defaultCreditDays,
    customerPrefs.restrictOverdueCredit,
    customerPrefs.showPortalQrInTickets,
    customerPrefs.showPortalQrInPdfs,
  ]);

  const handleSave = () => {
    updateCustomerPrefs({
      creditMode,
      defaultCreditLimit: Math.max(0, Number(limit) || 0),
      defaultCreditDays: Math.max(1, Math.min(365, Number(creditDays) || 15)),
      restrictOverdueCredit: restrictOverdue,
      showPortalQrInTickets: qrTickets,
      showPortalQrInPdfs: qrPdfs,
    });
    onNotify('Preferencias de Clientes guardadas y aplicadas a nuevas altas y cobros a crédito.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Clientes</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Define límites de crédito predeterminados, restricciones por deuda vencida y QR del Portal de Clientes.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center gap-1.5">
          <h3 className="text-xs font-bold text-carbon-900">Crédito Predeterminado para Clientes</h3>
          <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
        </div>
        <div className="p-5 space-y-3">
          <label className="flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="radio"
              name="creditMode"
              checked={creditMode === 'unlimited'}
              onChange={() => setCreditMode('unlimited')}
              className="accent-emerald-600"
            />
            <span>Sin limitar</span>
          </label>
          <div className="space-y-2.5">
            <label className="flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="radio"
                name="creditMode"
                checked={creditMode === 'fixed'}
                onChange={() => setCreditMode('fixed')}
                className="accent-emerald-600"
              />
              <span>Limitar por monto fijo</span>
            </label>
            {creditMode === 'fixed' && (
              <div className="pl-7 max-w-xs">
                <label className="block text-[11px] font-semibold text-carbon-600 mb-1">Límite</label>
                <div className="flex items-center rounded-xl border border-carbon-200 overflow-hidden">
                  <span className="px-3 py-2 text-xs text-carbon-400">$</span>
                  <input
                    type="number"
                    min={0}
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                    className="w-full py-2 pr-3 text-xs font-mono focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
          <div className="pt-2 border-t border-carbon-100 max-w-xs">
            <label className="block text-[11px] font-semibold text-carbon-700 mb-1">
              Plazo de crédito predeterminado (días)
            </label>
            <div className="flex items-center rounded-xl border border-carbon-200 overflow-hidden bg-white">
              <input
                type="number"
                min={1}
                max={365}
                value={creditDays}
                onChange={(e) => setCreditDays(e.target.value)}
                className="w-full py-2 pl-3 pr-2 text-xs font-mono focus:outline-none"
              />
              <span className="px-3 py-2 text-xs text-carbon-400">días</span>
            </div>
            <p className="text-[10px] text-carbon-400 mt-1">
              Se usa como vencimiento inicial al vender a crédito o asignar deuda en pedidos.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Deuda Pendiente</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
          <input
            type="checkbox"
            checked={restrictOverdue}
            onChange={(e) => setRestrictOverdue(e.target.checked)}
            className="accent-emerald-600 rounded"
          />
          <span className="flex items-center gap-1.5">
            Restringir vender a crédito a clientes con deuda vencida
            <span title="Si lo prendes, los clientes que tengan saldo vencido no podrán realizar compras a crédito.">
              <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
            </span>
          </span>
        </label>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Portal de Clientes</h3>
        </div>
        <div className="p-5 space-y-3">
          <label className="flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="checkbox"
              checked={qrTickets}
              onChange={(e) => setQrTickets(e.target.checked)}
              className="accent-emerald-600 rounded"
            />
            <span>Mostrar un QR hacia el Portal de Clientes en los Tickets</span>
          </label>
          <label className="flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
            <input
              type="checkbox"
              checked={qrPdfs}
              onChange={(e) => setQrPdfs(e.target.checked)}
              className="accent-emerald-600 rounded"
            />
            <span>Mostrar un QR hacia el Portal de Clientes en los PDFs</span>
          </label>
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setCreditMode(customerPrefs.creditMode);
            setLimit(String(customerPrefs.defaultCreditLimit));
            setRestrictOverdue(customerPrefs.restrictOverdueCredit);
            setQrTickets(customerPrefs.showPortalQrInTickets);
            setQrPdfs(customerPrefs.showPortalQrInPdfs);
          }}
          className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
        >
          Guardar
        </button>
      </div>
    </div>
  );
}
