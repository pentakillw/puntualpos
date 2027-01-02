import { supabase } from './supabase';
import {
  enqueueMutation,
  initSyncEngine,
  isRetryableSupabaseError,
  registerOutboxExecutor,
} from './syncEngine';
import type {
  BranchName,
  InventoryProduct,
  ManufacturingOrder,
  PaymentRecord,
  PurchaseOrExpense,
  StockAdjustment,
  StockMovement,
  StockTransfer,
  Supplier,
} from '../data/inventoryStore';
import type {
  BankAccount,
  BankStatementEntry,
  BranchFiscalConfig,
  CashCut,
  Customer,
  InvoiceRecord,
  MoneyMovement,
  PaymentMethodConfig,
  Promotion,
  QuoteRecord,
  SalePayment,
  SaleRecord,
} from '../data/businessStore';
import type {
  BranchLocation,
  CashRegisterConfig,
  PriceListDefinition,
  SaleNumberingSeries,
  StandaloneSeller,
  WarehouseLocation,
} from '../data/preferencesStore';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (val?: string | null): val is string => Boolean(val && UUID_RE.test(val));

export function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/* ------------------------------------------------------------------ */
/* Caché de IDs de Sucursales y Listas de Precios por Organización     */
/* ------------------------------------------------------------------ */

const branchIdCache = new Map<string, Map<string, string>>();
const priceListIdCache = new Map<string, Map<string, string>>();

export async function getBranchMap(orgId: string): Promise<Map<string, string>> {
  if (!supabase) return new Map();
  const cached = branchIdCache.get(orgId);
  if (cached && cached.size > 0) return cached;
  const { data } = await supabase
    .from('branches')
    .select('id, name')
    .eq('organization_id', orgId);
  const map = new Map<string, string>();
  for (const row of data ?? []) {
    map.set(row.name, row.id);
  }
  branchIdCache.set(orgId, map);
  return map;
}

export async function resolveBranchId(orgId: string, branchName: string): Promise<string | null> {
  const map = await getBranchMap(orgId);
  const exact = map.get(branchName);
  if (exact) return exact;
  const first = map.values().next().value;
  return first ?? null;
}

export async function getPriceListMap(orgId: string): Promise<Map<string, string>> {
  if (!supabase) return new Map();
  const cached = priceListIdCache.get(orgId);
  if (cached && cached.size > 0) return cached;
  const { data } = await supabase
    .from('price_lists')
    .select('id, name')
    .eq('organization_id', orgId);
  const map = new Map<string, string>();
  for (const row of data ?? []) {
    map.set(row.name, row.id);
  }
  priceListIdCache.set(orgId, map);
  return map;
}

export function clearOrgCaches(orgId?: string) {
  if (orgId) {
    branchIdCache.delete(orgId);
    priceListIdCache.delete(orgId);
  } else {
    branchIdCache.clear();
    priceListIdCache.clear();
  }
}

/* ------------------------------------------------------------------ */
/* 1. ORGANIZACIÓN Y PREFERENCIAS (Sucursales, Almacenes, Cajas, etc.) */
/* ------------------------------------------------------------------ */

export async function syncOrganizationPatch(
  orgId: string,
  patch: Record<string, unknown>
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  if (!patch || Object.keys(patch).length === 0) return { ok: true };
  const { error } = await supabase.from('organizations').update(patch).eq('id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error actualizando organización en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncBranchUpsert(orgId: string, b: BranchLocation): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  const plMap = await getPriceListMap(orgId);
  const defaultPlId = plMap.get(b.defaultPriceList) ?? plMap.values().next().value ?? null;
  const { error } = await supabase.from('branches').upsert({
    id: b.id,
    organization_id: orgId,
    name: b.name,
    is_default: b.isDefault,
    default_price_list_id: defaultPlId,
    street: b.street,
    ext_number: b.extNumber,
    postal_code: b.postalCode,
    country: b.country,
    email: b.email,
    phone: b.phone,
  });
  if (error) {
    console.error('[PuntualPOS] Error guardando sucursal en Supabase:', error);
    return { ok: false, error: error.message };
  }
  clearOrgCaches(orgId);
  return { ok: true };
}

export async function syncBranchDelete(orgId: string, branchId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  if (!isUuid(branchId)) {
    console.warn('[PuntualPOS] ID de sucursal no es UUID, omitiendo DELETE en Supabase:', branchId);
    return { ok: true };
  }
  const { error } = await supabase
    .from('branches')
    .delete()
    .eq('id', branchId)
    .eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando sucursal en Supabase:', error);
    return { ok: false, error: error.message };
  }
  clearOrgCaches(orgId);
  return { ok: true };
}

export async function syncBranchFiscalUpdate(
  orgId: string,
  branchName: string,
  cfg: Partial<BranchFiscalConfig>
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const brId = await resolveBranchId(orgId, branchName);
  if (!brId) return { ok: false, error: 'Sucursal no encontrada' };
  const { error } = await supabase
    .from('branches')
    .update({
      ...(cfg.rfc !== undefined ? { rfc: cfg.rfc } : {}),
      ...(cfg.razonSocial !== undefined ? { razon_social: cfg.razonSocial } : {}),
      ...(cfg.taxRegime !== undefined ? { tax_regime: cfg.taxRegime } : {}),
      ...(cfg.postalCode !== undefined ? { fiscal_postal_code: cfg.postalCode } : {}),
      ...(cfg.csdLoaded !== undefined ? { csd_loaded: cfg.csdLoaded } : {}),
    })
    .eq('id', brId)
    .eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error guardando datos fiscales de sucursal:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncWarehouseUpsert(orgId: string, w: WarehouseLocation): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  const { error } = await supabase.from('warehouses').upsert({
    id: w.id,
    organization_id: orgId,
    name: w.name,
    street: w.street,
    ext_number: w.extNumber,
    postal_code: w.postalCode,
    country: w.country,
  });
  if (error) {
    console.error('[PuntualPOS] Error guardando almacén en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncWarehouseDelete(orgId: string, id: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  if (!isUuid(id)) {
    console.warn('[PuntualPOS] ID de almacén no es UUID, omitiendo DELETE en Supabase:', id);
    return { ok: true };
  }
  const { error } = await supabase.from('warehouses').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando almacén en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncStandaloneSellerUpsert(
  orgId: string,
  s: StandaloneSeller,
  skipOutboxOnFail = false
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  try {
    const brMap = await getBranchMap(orgId);
    const assignedBranchIds = (s.assignedBranches ?? [])
      .map((name) => brMap.get(name))
      .filter((id): id is string => Boolean(id && isUuid(id)));
    const { error } = await supabase.from('standalone_sellers').upsert({
      id: s.id,
      organization_id: orgId,
      first_name: s.firstName,
      last_name: s.lastName,
      assigned_branch_ids: assignedBranchIds,
    });
    if (error) {
      console.error('[PuntualPOS] Error guardando vendedor en Supabase:', error);
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_standalone_seller',
          label: `Vendedor: ${s.firstName}`,
          entityId: s.id,
          payload: { seller: s },
        });
      }
      return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red guardando vendedor';
    if (!skipOutboxOnFail) {
      await enqueueMutation({
        orgId,
        operation: 'upsert_standalone_seller',
        label: `Vendedor: ${s.firstName}`,
        entityId: s.id,
        payload: { seller: s },
      });
    }
    return { ok: false, retryable: true, error: msg };
  }
}

export async function syncStandaloneSellerDelete(
  orgId: string,
  id: string,
  skipOutboxOnFail = false
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase || !isUuid(id)) return { ok: true };
  try {
    const { error } = await supabase.from('standalone_sellers').delete().eq('id', id).eq('organization_id', orgId);
    if (error) {
      console.error('[PuntualPOS] Error eliminando vendedor en Supabase:', error);
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'delete_standalone_seller',
          label: 'Eliminar vendedor',
          entityId: id,
          payload: { id },
        });
      }
      return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red eliminando vendedor';
    if (!skipOutboxOnFail) {
      await enqueueMutation({
        orgId,
        operation: 'delete_standalone_seller',
        label: 'Eliminar vendedor',
        entityId: id,
        payload: { id },
      });
    }
    return { ok: false, retryable: true, error: msg };
  }
}

export async function syncCashRegisterUpsert(
  orgId: string,
  reg: CashRegisterConfig,
  skipOutboxOnFail = false
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  try {
    const brId = await resolveBranchId(orgId, reg.branchName);
    if (!brId) {
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_cash_register',
          label: `Caja: ${reg.name}`,
          entityId: reg.id,
          payload: { reg },
        });
      }
      return { ok: false, retryable: true, error: 'Sucursal no sincronizada todavía' };
    }
    const { error } = await supabase.from('cash_registers').upsert({
      id: reg.id,
      organization_id: orgId,
      branch_id: brId,
      name: reg.name,
      is_default: reg.isDefault,
    });
    if (error) {
      console.error('[PuntualPOS] Error guardando caja en Supabase:', error);
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_cash_register',
          label: `Caja: ${reg.name}`,
          entityId: reg.id,
          payload: { reg },
        });
      }
      return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red guardando caja';
    if (!skipOutboxOnFail) {
      await enqueueMutation({
        orgId,
        operation: 'upsert_cash_register',
        label: `Caja: ${reg.name}`,
        entityId: reg.id,
        payload: { reg },
      });
    }
    return { ok: false, retryable: true, error: msg };
  }
}

export async function syncCashRegisterDelete(
  orgId: string,
  id: string,
  skipOutboxOnFail = false
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase || !isUuid(id)) return { ok: true };
  try {
    const { error } = await supabase.from('cash_registers').delete().eq('id', id).eq('organization_id', orgId);
    if (error) {
      console.error('[PuntualPOS] Error eliminando caja en Supabase:', error);
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'delete_cash_register',
          label: 'Eliminar caja',
          entityId: id,
          payload: { id },
        });
      }
      return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red eliminando caja';
    if (!skipOutboxOnFail) {
      await enqueueMutation({
        orgId,
        operation: 'delete_cash_register',
        label: 'Eliminar caja',
        entityId: id,
        payload: { id },
      });
    }
    return { ok: false, retryable: true, error: msg };
  }
}

export async function syncSaleNumberingUpsert(orgId: string, num: SaleNumberingSeries) {
  if (!supabase) return;
  const brId = await resolveBranchId(orgId, num.branchName);
  if (!brId) return;
  const { error } = await supabase.from('sale_numbering_series').upsert({
    id: num.id,
    organization_id: orgId,
    branch_id: brId,
    name: num.name,
    serie: num.serie,
    next_number: num.nextNumber,
    is_default: num.isDefault,
  });
  if (error) console.error('[PuntualPOS] Error guardando numeración en Supabase:', error);
}

export async function syncSaleNumberingDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('sale_numbering_series').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando numeración en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncPriceListUpsert(orgId: string, pl: PriceListDefinition) {
  if (!supabase) return;
  const { error } = await supabase.from('price_lists').upsert({
    id: pl.id,
    organization_id: orgId,
    name: pl.name,
    is_default: pl.isDefault,
  });
  if (error) console.error('[PuntualPOS] Error guardando lista de precios en Supabase:', error);
  clearOrgCaches(orgId);
}

export async function syncPriceListDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('price_lists').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando lista de precios en Supabase:', error);
    return { ok: false, error: error.message };
  }
  clearOrgCaches(orgId);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* 2. INVENTARIO: PRODUCTOS, STOCK, TRASPASOS, AJUSTES, COMPRAS        */
/* ------------------------------------------------------------------ */

export type SyncResult = { ok: boolean; error?: string };

export async function fetchInventorySnapshot(orgId: string): Promise<{
  products: InventoryProduct[];
  movements: StockMovement[];
  transfers: StockTransfer[];
  adjustments: StockAdjustment[];
  manufacturingOrders: ManufacturingOrder[];
  suppliers: Supplier[];
  purchases: PurchaseOrExpense[];
  customCategories: string[];
  customBrands: string[];
  customUnits: string[];
  hiddenUnits: string[];
} | null> {
  if (!supabase) return null;
  const [
    { data: branchesData, error: brErr },
    { data: priceListsData },
    { data: productsData, error: prodErr },
    { data: pricesData },
    { data: stockData },
    { data: movementsData },
    { data: transfersData },
    { data: adjustmentsData },
    { data: mfgData },
    { data: suppliersData },
    { data: purchasesData },
    { data: categoriesData },
    { data: brandsData },
    { data: unitsData },
    { data: recipesData },
  ] = await Promise.all([
    supabase.from('branches').select('id, name').eq('organization_id', orgId),
    supabase.from('price_lists').select('id, name').eq('organization_id', orgId),
    supabase.from('products').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
    supabase.from('product_prices').select('*').eq('organization_id', orgId),
    supabase.from('branch_stock').select('*').eq('organization_id', orgId),
    supabase.from('stock_movements').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
    supabase.from('stock_transfers').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
    supabase.from('stock_adjustments').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
    supabase.from('manufacturing_orders').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
    supabase.from('suppliers').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
    supabase.from('purchases').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
    supabase.from('categories').select('name').eq('organization_id', orgId),
    supabase.from('brands').select('name').eq('organization_id', orgId),
    supabase.from('units').select('name, is_hidden').eq('organization_id', orgId),
    supabase.from('product_recipes').select('*').eq('organization_id', orgId),
  ]);

  // Cargar lotes de forma tolerante por si product_lots aún no ha sido creada en el proyecto
  const lotsResult = await supabase
    .from('product_lots')
    .select('*')
    .eq('organization_id', orgId)
    .order('expires_at', { ascending: true });
  const lotsData = lotsResult.error ? [] : (lotsResult.data ?? []);

  if (brErr || prodErr) {
    console.error('[PuntualPOS] Error cargando inventario desde Supabase:', brErr || prodErr);
    return null;
  }

  // Filtrar estrictamente tablas hijas por los IDs padre de esta organización
  const transferIds = (transfersData ?? []).map((t) => t.id);
  const adjustmentIds = (adjustmentsData ?? []).map((a) => a.id);
  const mfgIds = (mfgData ?? []).map((o) => o.id);
  const purchaseIds = (purchasesData ?? []).map((p) => p.id);

  const [
    { data: transferItemsData },
    { data: adjustmentItemsData },
    { data: mfgInputsData },
    { data: purchaseItemsData },
    { data: purchasePaymentsData },
  ] = await Promise.all([
    transferIds.length > 0
      ? supabase.from('stock_transfer_items').select('*').in('transfer_id', transferIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    adjustmentIds.length > 0
      ? supabase.from('stock_adjustment_items').select('*').in('adjustment_id', adjustmentIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    mfgIds.length > 0
      ? supabase.from('manufacturing_order_inputs').select('*').in('order_id', mfgIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    purchaseIds.length > 0
      ? supabase.from('purchase_items').select('*').in('purchase_id', purchaseIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    purchaseIds.length > 0
      ? supabase.from('purchase_payments').select('*').in('purchase_id', purchaseIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
  ]);

  const brNameById = new Map<string, string>();
  const brIdByName = new Map<string, string>();
  for (const b of branchesData ?? []) {
    brNameById.set(b.id, b.name);
    brIdByName.set(b.name, b.id);
  }
  branchIdCache.set(orgId, brIdByName);

  const plNameById = new Map<string, string>();
  const plIdByName = new Map<string, string>();
  for (const pl of priceListsData ?? []) {
    plNameById.set(pl.id, pl.name);
    plIdByName.set(pl.name, pl.id);
  }
  priceListIdCache.set(orgId, plIdByName);

  const defaultBranchName = ((branchesData ?? [])[0]?.name ?? 'Sucursal Centro') as BranchName;

  const products: InventoryProduct[] = (productsData ?? []).map((p) => {
    const prodPrices = (pricesData ?? [])
      .filter((pp) => pp.product_id === p.id)
      .map((pp) => ({
        id: pp.price_list_id,
        name: plNameById.get(pp.price_list_id) ?? 'Público',
        price: Number(pp.price) || 0,
      }));
    const prodStock = (stockData ?? [])
      .filter((bs) => bs.product_id === p.id)
      .map((bs) => ({
        branch: (brNameById.get(bs.branch_id) ?? defaultBranchName) as BranchName,
        quantity: Number(bs.quantity) || 0,
        reserved: Number(bs.reserved) || 0,
        minStock: bs.min_stock != null ? Number(bs.min_stock) : 3,
      }));

    const kitRecipes = (recipesData ?? [])
      .filter((r) => r.product_id === p.id && r.kind === 'kit')
      .map((r) => ({ productId: r.component_product_id, quantity: Number(r.quantity) || 1 }));
    const mfgRecipes = (recipesData ?? [])
      .filter((r) => r.product_id === p.id && r.kind === 'manufacturing')
      .map((r) => ({ productId: r.component_product_id, quantity: Number(r.quantity) || 1 }));

    return {
      id: p.id,
      type: p.type,
      name: p.name,
      sku: p.sku || '',
      barcode: p.barcode || '',
      category: p.category || 'General',
      brand: p.brand || 'Sin marca',
      unit: p.unit || 'Unidad',
      unitSatKey: p.unit_sat_key || undefined,
      location: p.location || undefined,
      description: p.description || undefined,
      accent: p.accent || 'bg-emerald-600',
      imageUrl: p.image_url || undefined,
      sellInPos: Boolean(p.sell_in_pos),
      showInCatalog: Boolean(p.show_in_catalog),
      requiresPrescription: Boolean(p.requires_prescription),
      trackStock: Boolean(p.track_stock),
      trackLots: Boolean(p.track_lots),
      allowManufacturing: Boolean(p.allow_manufacturing),
      chargeTaxes: Boolean(p.charge_taxes),
      iva: p.iva || '16',
      ieps: p.ieps || 'none',
      cost: Number(p.cost) || 0,
      costIncludesTax: Boolean(p.cost_includes_tax),
      priceLists: prodPrices.length > 0 ? prodPrices : [{ id: 'pl-pub', name: 'Público', price: 0 }],
      satKey: p.sat_key || undefined,
      stockByBranch:
        prodStock.length > 0
          ? prodStock
          : (branchesData ?? []).map((b) => ({
              branch: b.name as BranchName,
              quantity: 0,
              reserved: 0,
              minStock: 3,
            })),
      variants: Array.isArray(p.variants) && p.variants.length > 0 ? p.variants : undefined,
      lots: (lotsData ?? [])
        .filter((l: Record<string, any>) => l.product_id === p.id)
        .map((l: Record<string, any>) => ({
          id: l.id,
          lotNumber: l.lot_number,
          expiresAt: l.expires_at || undefined,
          quantity: Number(l.quantity) || 0,
          branch: (brNameById.get(l.branch_id) ?? defaultBranchName) as BranchName,
          cost: Number(l.cost) || 0,
          notes: l.notes || undefined,
        })),
      kitItems: kitRecipes.length > 0 ? kitRecipes : undefined,
      manufacturingRecipe: mfgRecipes.length > 0 ? mfgRecipes : undefined,
      kitBillingMode: p.kit_billing_mode || undefined,
      createdAt: p.created_at,
    };
  });

  const movements: StockMovement[] = (movementsData ?? []).map((m) => ({
    id: m.id,
    date: m.created_at,
    productId: m.product_id,
    productName: m.product_name,
    reference: m.reference,
    referenceType: m.reference_type,
    previousStock: Number(m.previous_stock) || 0,
    type: m.type,
    quantity: Number(m.quantity) || 0,
    newStock: Number(m.new_stock) || 0,
    branch: (brNameById.get(m.branch_id) ?? defaultBranchName) as BranchName,
    user: m.user_name || 'Sistema',
  }));

  const transfers: StockTransfer[] = (transfersData ?? []).map((t) => ({
    id: t.id,
    number: t.number,
    origin: (brNameById.get(t.origin_branch_id) ?? defaultBranchName) as BranchName,
    destination: (brNameById.get(t.destination_branch_id) ?? defaultBranchName) as BranchName,
    createdAt: t.created_at,
    sentAt: t.sent_at || undefined,
    receivedAt: t.received_at || undefined,
    sentBy: t.sent_by || '',
    receivedBy: t.received_by || undefined,
    status: t.status,
    notes: t.notes || undefined,
    history: Array.isArray(t.history) ? t.history : [],
    items: (transferItemsData ?? [])
      .filter((it) => it.transfer_id === t.id)
      .map((it) => ({
        productId: it.product_id,
        productName: it.product_name,
        sentQty: Number(it.sent_qty) || 0,
        receivedQty: Number(it.received_qty) || 0,
      })),
  }));

  const adjustments: StockAdjustment[] = (adjustmentsData ?? []).map((a) => ({
    id: a.id,
    number: a.number,
    kind: a.kind,
    date: a.created_at,
    branch: (brNameById.get(a.branch_id) ?? defaultBranchName) as BranchName,
    reason: a.reason || '',
    status: a.status,
    user: a.user_name || '',
    notes: a.notes || undefined,
    history: Array.isArray(a.history) ? a.history : [],
    items: (adjustmentItemsData ?? [])
      .filter((it) => it.adjustment_id === a.id)
      .map((it) => ({
        productId: it.product_id,
        productName: it.product_name,
        unitPrice: Number(it.unit_price) || 0,
        unitCost: Number(it.unit_cost) || 0,
        systemQty: Number(it.system_qty) || 0,
        deltaOrCountedQty: Number(it.delta_or_counted_qty) || 0,
      })),
  }));

  const manufacturingOrders: ManufacturingOrder[] = (mfgData ?? []).map((o) => ({
    id: o.id,
    number: o.number,
    productId: o.product_id,
    productName: o.product_name,
    productBarcode: o.product_barcode || '',
    quantityToProduce: Number(o.quantity_to_produce) || 1,
    producedQuantity: Number(o.produced_quantity) || 0,
    branch: (brNameById.get(o.branch_id) ?? defaultBranchName) as BranchName,
    status: o.status,
    createdAt: o.created_at,
    startedAt: o.started_at || undefined,
    finishedAt: o.finished_at || undefined,
    notes: o.notes || undefined,
    history: Array.isArray(o.history) ? o.history : [],
    inputs: (mfgInputsData ?? [])
      .filter((inp) => inp.order_id === o.id)
      .map((inp) => ({
        productId: inp.product_id,
        productName: inp.product_name,
        unitQty: Number(inp.unit_qty) || 1,
      })),
  }));

  const suppliers: Supplier[] = (suppliersData ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    contactName: s.contact_name || '',
    phone: s.phone || '',
    email: s.email || '',
    rfc: s.rfc || undefined,
    createdAt: s.created_at,
  }));

  const purchases: PurchaseOrExpense[] = (purchasesData ?? []).map((p) => ({
    id: p.id,
    code: p.code,
    number: p.number,
    kind: p.kind,
    date: p.created_at,
    registeredBy: p.registered_by || '',
    supplierId: p.supplier_id || undefined,
    supplierName: p.supplier_name || 'Sin proveedor',
    branch: (brNameById.get(p.branch_id) ?? defaultBranchName) as BranchName,
    status: p.status,
    dueDate: p.due_date || undefined,
    folioFiscal: p.folio_fiscal || undefined,
    xmlFileName: p.xml_file_name || undefined,
    pdfFileName: p.pdf_file_name || undefined,
    notes: p.notes || undefined,
    concept: p.concept || undefined,
    expenseAmount: p.expense_amount != null ? Number(p.expense_amount) : undefined,
    expenseIncludesTax: p.expense_includes_tax ?? undefined,
    expenseIva: p.expense_iva || undefined,
    expenseIeps: p.expense_ieps || undefined,
    subtotal: Number(p.subtotal) || 0,
    discountTotal: Number(p.discount_total) || 0,
    ivaTotal: Number(p.iva_total) || 0,
    iepsTotal: Number(p.ieps_total) || 0,
    total: Number(p.total) || 0,
    paidAmount: Number(p.paid_amount) || 0,
    items: (purchaseItemsData ?? [])
      .filter((it) => it.purchase_id === p.id)
      .map((it) => ({
        id: it.id,
        productId: it.product_id || it.id,
        productName: it.product_name,
        quantity: Number(it.quantity) || 1,
        unit: it.unit || 'Unidad',
        unitCost: Number(it.unit_cost) || 0,
        costIncludesTax: Boolean(it.cost_includes_tax),
        discountType: it.discount_type || 'percent',
        discountValue: Number(it.discount_value) || 0,
        applyTaxes: Boolean(it.apply_taxes),
        iva: it.iva || '16',
        ieps: it.ieps || 'none',
      })),
    payments: (purchasePaymentsData ?? [])
      .filter((pay) => pay.purchase_id === p.id)
      .map((pay) => ({
        id: pay.id,
        date: pay.paid_at,
        amount: Number(pay.amount) || 0,
        method: pay.method,
        useRegisterCash: Boolean(pay.use_register_cash),
        note: pay.note || undefined,
      })),
  }));

  const customCategories = (categoriesData ?? []).map((c) => c.name as string).filter(Boolean);
  const customBrands = (brandsData ?? []).map((b) => b.name as string).filter(Boolean);
  const customUnits = (unitsData ?? []).filter((u) => !u.is_hidden).map((u) => u.name as string).filter(Boolean);
  const hiddenUnits = (unitsData ?? []).filter((u) => u.is_hidden).map((u) => u.name as string).filter(Boolean);

  return {
    products,
    movements,
    transfers,
    adjustments,
    manufacturingOrders,
    suppliers,
    purchases,
    customCategories,
    customBrands,
    customUnits,
    hiddenUnits,
  };
}

export async function syncProductUpsert(
  orgId: string,
  p: InventoryProduct,
  options?: { includeInitialStock?: boolean; syncStockQuantities?: boolean; idempotencyKey?: string; userName?: string }
): Promise<string | null> {
  if (!supabase) return null;

  // Vía rápida atómica (1 solo viaje HTTP): rpc_upsert_product_full
  try {
    const recipes: { kind: 'kit' | 'manufacturing'; componentProductId: string; quantity: number }[] = [];
    if (p.type === 'kit' && Array.isArray(p.kitItems)) {
      p.kitItems.forEach((k) => recipes.push({ kind: 'kit', componentProductId: k.productId, quantity: k.quantity }));
    }
    if (p.allowManufacturing && Array.isArray(p.manufacturingRecipe)) {
      p.manufacturingRecipe.forEach((r) =>
        recipes.push({ kind: 'manufacturing', componentProductId: r.productId, quantity: r.quantity })
      );
    }

    const { data: rpcData, error: rpcErr } = await supabase.rpc('rpc_upsert_product_full', {
      p_org_id: orgId,
      p_product: {
        id: isUuid(p.id) ? p.id : null,
        type: p.type,
        name: p.name,
        sku: p.sku ?? '',
        barcode: p.barcode ?? '',
        category: p.category ?? 'General',
        brand: p.brand ?? 'Sin marca',
        unit: p.unit ?? 'Unidad',
        unitSatKey: p.unitSatKey ?? null,
        location: p.location ?? null,
        description: p.description ?? null,
        accent: p.accent,
        imageUrl: p.imageUrl ?? null,
        sellInPos: p.sellInPos,
        showInCatalog: p.showInCatalog,
        requiresPrescription: p.requiresPrescription,
        trackStock: p.trackStock,
        trackLots: p.trackLots,
        allowManufacturing: p.allowManufacturing,
        chargeTaxes: p.chargeTaxes,
        iva: p.iva,
        ieps: p.ieps,
        cost: p.cost,
        costIncludesTax: p.costIncludesTax,
        satKey: p.satKey?.trim() || null,
        variants: p.variants ?? [],
        kitBillingMode: p.kitBillingMode ?? 'separate',
      },
      p_price_lists: p.priceLists.map((pl) => ({ name: pl.name, price: pl.price })),
      p_stock_by_branch: p.stockByBranch.map((s) => ({
        branch: s.branch,
        quantity: s.quantity,
        minStock: s.minStock,
      })),
      p_recipes: recipes,
      p_lots: Array.isArray(p.lots) ? p.lots : null,
      p_include_initial_stock: Boolean(options?.includeInitialStock),
      p_sync_stock_quantities: Boolean(options?.syncStockQuantities),
      p_user_name: options?.userName || 'Sistema',
      p_idempotency_key: options?.idempotencyKey ?? null,
    });

    if (!rpcErr && rpcData?.productId) {
      return String(rpcData.productId);
    }
    if (rpcErr && !rpcErr.message?.toLowerCase().includes('could not find the function')) {
      console.error('[PuntualPOS] Error en rpc_upsert_product_full:', rpcErr.message);
      return null;
    }
  } catch (e) {
    console.warn('[PuntualPOS] Fallback a syncProductUpsert legacy:', e);
  }

  const payload = {
    ...(isUuid(p.id) ? { id: p.id } : {}),
    organization_id: orgId,
    type: p.type,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    category: p.category,
    brand: p.brand,
    unit: p.unit,
    location: p.location ?? null,
    description: p.description ?? null,
    accent: p.accent,
    image_url: p.imageUrl ?? null,
    sell_in_pos: p.sellInPos,
    show_in_catalog: p.showInCatalog,
    requires_prescription: p.requiresPrescription,
    track_stock: p.trackStock,
    track_lots: p.trackLots,
    allow_manufacturing: p.allowManufacturing,
    charge_taxes: p.chargeTaxes,
    iva: p.iva,
    ieps: p.ieps,
    cost: p.cost,
    cost_includes_tax: p.costIncludesTax,
    sat_key: p.satKey?.trim() || '01010101 - Producto comercial',
    variants: p.variants ?? [],
    kit_billing_mode: p.kitBillingMode ?? 'separate',
  };

  const { data, error } = await supabase.from('products').upsert(payload).select('id').single();
  if (error || !data?.id) {
    console.error('[PuntualPOS] Error guardando producto en Supabase:', error);
    return null;
  }
  const productId = data.id as string;

  const [plMap, brMap] = await Promise.all([getPriceListMap(orgId), getBranchMap(orgId)]);

  // Sincronizar precios por lista: si la lista no existe en price_lists, crearla para no perder el precio
  const savedPriceListIds: string[] = [];
  for (let idx = 0; idx < p.priceLists.length; idx++) {
    const pl = p.priceLists[idx];
    let plId = plMap.get(pl.name) ?? (isUuid(pl.id) ? pl.id : undefined);
    if (!plId && pl.name.trim()) {
      const { data: createdPl } = await supabase
        .from('price_lists')
        .insert({ organization_id: orgId, name: pl.name.trim(), is_default: idx === 0 && plMap.size === 0 })
        .select('id')
        .maybeSingle();
      if (createdPl?.id) {
        plId = createdPl.id as string;
        plMap.set(pl.name.trim(), plId);
      }
    }
    if (!plId && idx === 0) {
      plId = plMap.values().next().value;
    }
    if (plId && !savedPriceListIds.includes(plId)) {
      savedPriceListIds.push(plId);
      const { error: priceErr } = await supabase.from('product_prices').upsert(
        {
          organization_id: orgId,
          product_id: productId,
          price_list_id: plId,
          price: pl.price,
        },
        { onConflict: 'product_id,price_list_id' }
      );
      if (priceErr) console.error('[PuntualPOS] Error guardando precio de producto:', priceErr);
    }
  }
  // Limpiar precios de listas que fueron eliminadas del producto
  if (savedPriceListIds.length > 0) {
    const { data: existingPrices } = await supabase
      .from('product_prices')
      .select('price_list_id')
      .eq('organization_id', orgId)
      .eq('product_id', productId);
    const toRemove = (existingPrices ?? [])
      .map((r) => r.price_list_id as string)
      .filter((id) => !savedPriceListIds.includes(id));
    if (toRemove.length > 0) {
      await supabase
        .from('product_prices')
        .delete()
        .eq('organization_id', orgId)
        .eq('product_id', productId)
        .in('price_list_id', toRemove);
    }
  }

  // Sincronizar stock por sucursal:
  // - Al crear (includeInitialStock): insertar stock inicial + movimiento Kardex inicial
  // - Al editar stock explícitamente (syncStockQuantities): actualizar quantity y min_stock
  // - Al editar otros campos: actualizar/asegurar min_stock sin sobreescribir quantity
  if (options?.includeInitialStock) {
    for (const bs of p.stockByBranch) {
      const brId = brMap.get(bs.branch);
      if (brId) {
        const { error: bsErr } = await supabase.from('branch_stock').upsert(
          {
            organization_id: orgId,
            product_id: productId,
            branch_id: brId,
            quantity: bs.quantity,
            reserved: bs.reserved,
            min_stock: bs.minStock,
          },
          { onConflict: 'product_id,branch_id' }
        );
        if (bsErr) console.error('[PuntualPOS] Error guardando stock inicial:', bsErr);
        if (p.trackStock && p.type === 'producto' && bs.quantity !== 0) {
          await supabase.from('stock_movements').insert({
            organization_id: orgId,
            product_id: productId,
            product_name: p.name,
            branch_id: brId,
            reference: 'Inventario inicial',
            reference_type: 'entrada',
            previous_stock: 0,
            type: bs.quantity >= 0 ? 'entrada' : 'salida',
            quantity: bs.quantity,
            new_stock: bs.quantity,
            user_name: 'Sistema',
          });
        }
      }
    }
  } else if (options?.syncStockQuantities) {
    for (const bs of p.stockByBranch) {
      const brId = brMap.get(bs.branch);
      if (brId) {
        const { error: bsErr } = await supabase.from('branch_stock').upsert(
          {
            organization_id: orgId,
            product_id: productId,
            branch_id: brId,
            quantity: bs.quantity,
            reserved: bs.reserved,
            min_stock: bs.minStock,
          },
          { onConflict: 'product_id,branch_id' }
        );
        if (bsErr) console.error('[PuntualPOS] Error actualizando stock en edición:', bsErr);
      }
    }
  } else {
    for (const bs of p.stockByBranch) {
      const brId = brMap.get(bs.branch);
      if (brId) {
        const { data: existingRow } = await supabase
          .from('branch_stock')
          .select('id')
          .eq('organization_id', orgId)
          .eq('product_id', productId)
          .eq('branch_id', brId)
          .maybeSingle();
        if (existingRow?.id) {
          await supabase
            .from('branch_stock')
            .update({ min_stock: bs.minStock })
            .eq('id', existingRow.id);
        } else {
          await supabase.from('branch_stock').insert({
            organization_id: orgId,
            product_id: productId,
            branch_id: brId,
            quantity: bs.quantity,
            reserved: bs.reserved,
            min_stock: bs.minStock,
          });
        }
      }
    }
  }

  // Sincronizar siempre recetas de Kits y Fabricación en product_recipes (limpia recetas si se desactiva fabricación)
  const { error: delRecipeErr } = await supabase
    .from('product_recipes')
    .delete()
    .eq('organization_id', orgId)
    .eq('product_id', productId);
  if (delRecipeErr) console.error('[PuntualPOS] Error limpiando recetas de producto:', delRecipeErr);

  const recipeRows = [
    ...(p.type === 'kit' ? p.kitItems ?? [] : [])
      .filter((it) => isUuid(it.productId) && it.quantity > 0)
      .map((it) => ({
        organization_id: orgId,
        product_id: productId,
        component_product_id: it.productId,
        kind: 'kit',
        quantity: it.quantity,
      })),
    ...(p.allowManufacturing ? p.manufacturingRecipe ?? [] : [])
      .filter((it) => isUuid(it.productId) && it.quantity > 0)
      .map((it) => ({
        organization_id: orgId,
        product_id: productId,
        component_product_id: it.productId,
        kind: 'manufacturing',
        quantity: it.quantity,
      })),
  ];

  if (recipeRows.length > 0) {
    const { error: insRecipeErr } = await supabase.from('product_recipes').insert(recipeRows);
    if (insRecipeErr) console.error('[PuntualPOS] Error guardando recetas de producto:', insRecipeErr);
  }

  return productId;
}

export async function syncProductDelete(orgId: string, productId: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  if (!isUuid(productId)) return { ok: true };
  const { error } = await supabase.from('products').delete().eq('id', productId).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando producto en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncCategoryUpsert(
  orgId: string,
  name: string,
  meta?: { imageUrl?: string; showInCatalog?: boolean }
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const payload: Record<string, unknown> = { organization_id: orgId, name };
  if (meta?.imageUrl !== undefined) payload.image_url = meta.imageUrl || null;
  if (meta?.showInCatalog !== undefined) payload.show_in_catalog = meta.showInCatalog;
  const { error } = await supabase
    .from('categories')
    .upsert(payload, { onConflict: 'organization_id,name' });
  if (error) {
    console.error('[PuntualPOS] Error guardando categoría en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncCategoryRename(orgId: string, oldName: string, newName: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { data: oldRow } = await supabase
    .from('categories')
    .select('image_url, show_in_catalog')
    .eq('organization_id', orgId)
    .eq('name', oldName)
    .maybeSingle();

  const { error: upsertErr } = await supabase
    .from('categories')
    .upsert(
      {
        organization_id: orgId,
        name: newName,
        image_url: oldRow?.image_url ?? null,
        show_in_catalog: oldRow?.show_in_catalog ?? true,
      },
      { onConflict: 'organization_id,name' }
    );
  if (upsertErr) {
    console.error('[PuntualPOS] Error renombrando categoría (upsert):', upsertErr);
    return { ok: false, error: upsertErr.message };
  }
  await supabase.from('categories').delete().eq('organization_id', orgId).eq('name', oldName);
  const { error } = await supabase
    .from('products')
    .update({ category: newName })
    .eq('organization_id', orgId)
    .eq('category', oldName);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncCategoryDelete(orgId: string, name: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase.from('categories').delete().eq('organization_id', orgId).eq('name', name);
  await supabase
    .from('products')
    .update({ category: 'General' })
    .eq('organization_id', orgId)
    .eq('category', name);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncBrandUpsert(orgId: string, name: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase
    .from('brands')
    .upsert({ organization_id: orgId, name }, { onConflict: 'organization_id,name' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncBrandRename(orgId: string, oldName: string, newName: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  await supabase.from('brands').delete().eq('organization_id', orgId).eq('name', oldName);
  await supabase.from('brands').upsert({ organization_id: orgId, name: newName }, { onConflict: 'organization_id,name' });
  const { error } = await supabase
    .from('products')
    .update({ brand: newName })
    .eq('organization_id', orgId)
    .eq('brand', oldName);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncBrandDelete(orgId: string, name: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase.from('brands').delete().eq('organization_id', orgId).eq('name', name);
  await supabase
    .from('products')
    .update({ brand: 'Sin marca' })
    .eq('organization_id', orgId)
    .eq('brand', name);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncUnitUpsert(orgId: string, name: string, isHidden = false): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase
    .from('units')
    .upsert({ organization_id: orgId, name, is_hidden: isHidden }, { onConflict: 'organization_id,name' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncUnitDelete(orgId: string, name: string): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase.from('units').delete().eq('organization_id', orgId).eq('name', name);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncSupplierUpsert(orgId: string, s: Supplier): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase.from('suppliers').upsert({
    ...(isUuid(s.id) ? { id: s.id } : {}),
    organization_id: orgId,
    name: s.name,
    contact_name: s.contactName,
    phone: s.phone,
    email: s.email,
    rfc: s.rfc ?? null,
  });
  if (error) {
    console.error('[PuntualPOS] Error guardando proveedor en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncPurchaseUpsert(orgId: string, p: PurchaseOrExpense): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const brId = await resolveBranchId(orgId, p.branch);
  if (!brId) return { ok: false, error: 'Sucursal no encontrada para la compra/gasto' };
  const { data, error } = await supabase
    .from('purchases')
    .upsert({
      id: p.id,
      organization_id: orgId,
      code: p.code,
      number: p.number,
      kind: p.kind,
      supplier_id: isUuid(p.supplierId) ? p.supplierId : null,
      supplier_name: p.supplierName,
      branch_id: brId,
      status: p.status,
      registered_by: p.registeredBy,
      due_date: p.dueDate ?? null,
      folio_fiscal: p.folioFiscal ?? null,
      xml_file_name: p.xmlFileName ?? null,
      pdf_file_name: p.pdfFileName ?? null,
      notes: p.notes ?? null,
      concept: p.concept ?? null,
      expense_amount: p.expenseAmount ?? null,
      expense_includes_tax: p.expenseIncludesTax ?? true,
      expense_iva: p.expenseIva ?? '16',
      expense_ieps: p.expenseIeps ?? 'none',
      subtotal: p.subtotal,
      discount_total: p.discountTotal,
      iva_total: p.ivaTotal,
      ieps_total: p.iepsTotal,
      total: p.total,
      paid_amount: p.paidAmount,
    })
    .select('id')
    .single();
  if (error || !data?.id) {
    console.error('[PuntualPOS] Error guardando compra/gasto en Supabase:', error);
    return { ok: false, error: error?.message ?? 'No se pudo guardar la compra/gasto' };
  }

  const { error: delErr } = await supabase.from('purchase_items').delete().eq('purchase_id', p.id);
  if (delErr) {
    return { ok: false, error: delErr.message };
  }
  if (p.items.length > 0) {
    const { error: insErr } = await supabase.from('purchase_items').insert(
      p.items.map((it) => ({
        purchase_id: p.id,
        product_id: isUuid(it.productId) ? it.productId : null,
        product_name: it.productName,
        quantity: it.quantity,
        unit: it.unit,
        unit_cost: it.unitCost,
        cost_includes_tax: it.costIncludesTax,
        discount_type: it.discountType,
        discount_value: it.discountValue,
        apply_taxes: it.applyTaxes,
        iva: it.iva,
        ieps: it.ieps,
      }))
    );
    if (insErr) {
      return { ok: false, error: insErr.message };
    }
  }
  return { ok: true };
}

export async function syncPurchasePaymentInsert(purchaseId: string, pay: PaymentRecord, newPaidAmount: number, newStatus: string) {
  if (!supabase || !isUuid(purchaseId)) return;
  await supabase.from('purchase_payments').insert({
    purchase_id: purchaseId,
    amount: pay.amount,
    method: pay.method,
    use_register_cash: pay.useRegisterCash,
    note: pay.note ?? null,
  });
  await supabase
    .from('purchases')
    .update({ paid_amount: newPaidAmount, status: newStatus })
    .eq('id', purchaseId);
}

export async function syncPurchaseDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('purchases').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando compra/gasto en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncTransferUpsert(
  orgId: string,
  t: StockTransfer,
  skipOutboxOnFail = false
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  try {
    const [origId, destId] = await Promise.all([
      resolveBranchId(orgId, t.origin),
      resolveBranchId(orgId, t.destination),
    ]);
    if (!origId || !destId) {
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_transfer',
          label: `Traspaso #${t.number}`,
          entityId: t.id,
          payload: { transfer: t },
        });
      }
      return { ok: false, retryable: true, error: 'Sucursales no resueltas todavía' };
    }
    const { error } = await supabase.from('stock_transfers').upsert({
      id: t.id,
      organization_id: orgId,
      number: t.number,
      origin_branch_id: origId,
      destination_branch_id: destId,
      status: t.status,
      sent_by: t.sentBy,
      received_by: t.receivedBy ?? null,
      notes: t.notes ?? null,
      history: t.history,
      sent_at: t.sentAt ?? null,
      received_at: t.receivedAt ?? null,
    });
    if (error) {
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_transfer',
          label: `Traspaso #${t.number}`,
          entityId: t.id,
          payload: { transfer: t },
        });
      }
      return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
    }
    await supabase.from('stock_transfer_items').delete().eq('transfer_id', t.id);
    const validItems = t.items.filter((it) => isUuid(it.productId));
    if (validItems.length > 0) {
      await supabase.from('stock_transfer_items').insert(
        validItems.map((it) => ({
          transfer_id: t.id,
          product_id: it.productId,
          product_name: it.productName,
          sent_qty: it.sentQty,
          received_qty: it.receivedQty,
        }))
      );
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red guardando traspaso';
    if (!skipOutboxOnFail) {
      await enqueueMutation({
        orgId,
        operation: 'upsert_transfer',
        label: `Traspaso #${t.number}`,
        entityId: t.id,
        payload: { transfer: t },
      });
    }
    return { ok: false, retryable: true, error: msg };
  }
}

export async function syncTransferDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('stock_transfers').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando traspaso en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncAdjustmentUpsert(
  orgId: string,
  a: StockAdjustment,
  skipOutboxOnFail = false
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  try {
    const brId = await resolveBranchId(orgId, a.branch);
    if (!brId) {
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_adjustment',
          label: `Ajuste #${a.number}`,
          entityId: a.id,
          payload: { adjustment: a },
        });
      }
      return { ok: false, retryable: true, error: 'Sucursal no resuelta todavía' };
    }
    const { error } = await supabase.from('stock_adjustments').upsert({
      id: a.id,
      organization_id: orgId,
      number: a.number,
      kind: a.kind,
      branch_id: brId,
      reason: a.reason,
      status: a.status,
      user_name: a.user,
      notes: a.notes ?? null,
      history: a.history,
    });
    if (error) {
      if (!skipOutboxOnFail) {
        await enqueueMutation({
          orgId,
          operation: 'upsert_adjustment',
          label: `Ajuste #${a.number}`,
          entityId: a.id,
          payload: { adjustment: a },
        });
      }
      return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
    }
    await supabase.from('stock_adjustment_items').delete().eq('adjustment_id', a.id);
    const validItems = a.items.filter((it) => isUuid(it.productId));
    if (validItems.length > 0) {
      await supabase.from('stock_adjustment_items').insert(
        validItems.map((it) => ({
          adjustment_id: a.id,
          product_id: it.productId,
          product_name: it.productName,
          unit_price: it.unitPrice,
          unit_cost: it.unitCost,
          system_qty: it.systemQty,
          delta_or_counted_qty: it.deltaOrCountedQty,
        }))
      );
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de red guardando ajuste';
    if (!skipOutboxOnFail) {
      await enqueueMutation({
        orgId,
        operation: 'upsert_adjustment',
        label: `Ajuste #${a.number}`,
        entityId: a.id,
        payload: { adjustment: a },
      });
    }
    return { ok: false, retryable: true, error: msg };
  }
}

export async function syncAdjustmentDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('stock_adjustments').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando ajuste en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncManufacturingUpsert(orgId: string, o: ManufacturingOrder) {
  if (!supabase || !isUuid(o.productId)) return;
  const brId = await resolveBranchId(orgId, o.branch);
  if (!brId) return;
  await supabase.from('manufacturing_orders').upsert({
    id: o.id,
    organization_id: orgId,
    number: o.number,
    product_id: o.productId,
    product_name: o.productName,
    product_barcode: o.productBarcode,
    branch_id: brId,
    quantity_to_produce: o.quantityToProduce,
    produced_quantity: o.producedQuantity,
    status: o.status,
    notes: o.notes ?? null,
    history: o.history,
    started_at: o.startedAt ?? null,
    finished_at: o.finishedAt ?? null,
  });
  await supabase.from('manufacturing_order_inputs').delete().eq('order_id', o.id);
  const validInputs = o.inputs.filter((inp) => isUuid(inp.productId));
  if (validInputs.length > 0) {
    await supabase.from('manufacturing_order_inputs').insert(
      validInputs.map((inp) => ({
        order_id: o.id,
        product_id: inp.productId,
        product_name: inp.productName,
        unit_qty: inp.unitQty,
      }))
    );
  }
}

export async function syncManufacturingDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('manufacturing_orders').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando orden de fabricación en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* 3. NEGOCIO: CLIENTES, VENTAS, COTIZACIONES, PROMOS, CAJA, BANCOS    */
/* ------------------------------------------------------------------ */

export async function fetchBusinessSnapshot(orgId: string): Promise<{
  customers: Customer[];
  sales: SaleRecord[];
  quotes: QuoteRecord[];
  promotions: Promotion[];
  moneyMovements: MoneyMovement[];
  cashCuts: CashCut[];
  invoices: InvoiceRecord[];
  bankAccounts: BankAccount[];
  paymentMethods: PaymentMethodConfig[];
  bankStatements: BankStatementEntry[];
  branchFiscalConfigs: BranchFiscalConfig[];
} | null> {
  if (!supabase) return null;

  const [
    { data: branchesData, error: brErr },
    { data: customersData, error: custErr },
    { data: salesData, error: salesErr },
    { data: quotesData },
    { data: promosData },
    { data: movsData },
    { data: cutsData },
    { data: invoicesData },
    { data: bankAccountsData },
    { data: payMethodsData },
    { data: statementsData },
    { data: priceListsData },
  ] = await Promise.all([
    supabase.from('branches').select('id, name, rfc, razon_social, tax_regime, fiscal_postal_code, csd_loaded').eq('organization_id', orgId),
    supabase.from('customers').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
    supabase.from('sales').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
    supabase.from('quotes').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
    supabase.from('promotions').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }),
    supabase.from('money_movements').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(300),
    supabase.from('cash_cuts').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(100),
    supabase.from('invoices').select('*').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(200),
    supabase.from('bank_accounts').select('*').eq('organization_id', orgId),
    supabase.from('payment_methods').select('*').eq('organization_id', orgId),
    supabase.from('bank_statements').select('*').eq('organization_id', orgId).order('date', { ascending: false }),
    supabase.from('price_lists').select('id, name').eq('organization_id', orgId),
  ]);

  if (brErr || custErr || salesErr) {
    console.error('[PuntualPOS] Error cargando datos de negocio desde Supabase:', brErr || custErr || salesErr);
    return null;
  }

  // Filtrar estrictamente tablas hijas por los IDs padre de esta organización
  const saleIds = (salesData ?? []).map((s) => s.id);
  const quoteIds = (quotesData ?? []).map((q) => q.id);

  const [{ data: saleItemsData }, { data: salePaymentsData }, { data: quoteItemsData }] = await Promise.all([
    saleIds.length > 0
      ? supabase.from('sale_items').select('*').in('sale_id', saleIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    saleIds.length > 0
      ? supabase.from('sale_payments').select('*').in('sale_id', saleIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
    quoteIds.length > 0
      ? supabase.from('quote_items').select('*').in('quote_id', quoteIds)
      : Promise.resolve({ data: [] as Record<string, any>[] }),
  ]);

  const brNameById = new Map<string, string>();
  for (const b of branchesData ?? []) brNameById.set(b.id, b.name);
  const plNameById = new Map<string, string>();
  for (const pl of priceListsData ?? []) plNameById.set(pl.id, pl.name);
  const defaultBranchName = ((branchesData ?? [])[0]?.name ?? 'Sucursal Centro') as BranchName;

  const branchFiscalConfigs: BranchFiscalConfig[] = (branchesData ?? []).map((b) => ({
    branch: b.name as BranchName,
    rfc: b.rfc || '',
    razonSocial: b.razon_social || '',
    taxRegime: b.tax_regime || '601 - General de Ley Personas Morales',
    postalCode: b.fiscal_postal_code || '',
    csdLoaded: Boolean(b.csd_loaded),
  }));

  const customers: Customer[] = (customersData ?? []).map((c) => ({
    id: c.id,
    firstName: c.first_name,
    lastName: c.last_name || '',
    phone: c.phone || '',
    email: c.email || '',
    priceList: c.price_list_id ? plNameById.get(c.price_list_id) ?? '' : '',
    address: c.address || undefined,
    comments: c.comments || undefined,
    creditLimit: c.credit_limit != null ? Number(c.credit_limit) : undefined,
    walletEnabled: Boolean(c.wallet_enabled),
    walletBalance: Number(c.wallet_balance) || 0,
    billing: c.billing || undefined,
    lastReminderAt: c.last_reminder_at || undefined,
    createdAt: c.created_at,
  }));

  const sales: SaleRecord[] = (salesData ?? []).map((s) => ({
    id: s.id,
    number: s.number,
    folio: s.folio || undefined,
    branch: (brNameById.get(s.branch_id) ?? defaultBranchName) as BranchName,
    date: s.created_at,
    dueDate: s.due_date || undefined,
    customerId: s.customer_id || undefined,
    customerName: s.customer_name || 'Público en General',
    paymentStatus: s.payment_status,
    deliveryStatus: s.delivery_status,
    deliveryMethod: s.delivery_method || 'retiro',
    deliveryAddress: s.delivery_address || undefined,
    channel: s.channel,
    cashier: s.cashier_name || '',
    seller: s.seller_name || undefined,
    paymentMethod: s.payment_method || 'Efectivo',
    items: (saleItemsData ?? [])
      .filter((it) => it.sale_id === s.id)
      .map((it) => ({
        productId: it.product_id || it.id,
        productName: it.product_name,
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.unit_price) || 0,
        unitCost: Number(it.unit_cost) || 0,
      })),
    subtotal: Number(s.subtotal) || 0,
    discount: Number(s.discount) || 0,
    total: Number(s.total) || 0,
    paidAmount: Number(s.paid_amount) || 0,
    payments: (salePaymentsData ?? [])
      .filter((p) => p.sale_id === s.id)
      .map((p) => ({
        id: p.id,
        date: p.paid_at,
        amount: Number(p.amount) || 0,
        method: p.method,
        register: p.register_name || 'Caja Principal',
        proofFileName: p.proof_file_name || undefined,
        fromPortal: Boolean(p.from_portal),
      })),
    invoiceId: s.invoice_id || undefined,
    notes: s.notes || undefined,
    history: Array.isArray(s.history) ? s.history : undefined,
  }));

  const quotes: QuoteRecord[] = (quotesData ?? []).map((q) => ({
    id: q.id,
    number: q.number,
    branch: (brNameById.get(q.branch_id) ?? defaultBranchName) as BranchName,
    createdAt: q.created_at,
    validFrom: q.valid_from,
    validUntil: q.valid_until || undefined,
    createdBy: q.created_by || '',
    seller: q.seller_name || undefined,
    customerId: q.customer_id || undefined,
    customerName: q.customer_name || undefined,
    deliveryAddress: q.delivery_address || undefined,
    defaultNote: q.default_note || undefined,
    additionalNote: q.additional_note || undefined,
    status: q.status,
    convertedSaleId: q.converted_sale_id || undefined,
    items: (quoteItemsData ?? [])
      .filter((it) => it.quote_id === q.id)
      .map((it) => ({
        productId: it.product_id || it.id,
        productName: it.product_name,
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.unit_price) || 0,
        unitCost: Number(it.unit_cost) || 0,
      })),
    subtotal: Number(q.subtotal) || 0,
    discount: Number(q.discount) || 0,
    total: Number(q.total) || 0,
    history: Array.isArray(q.history) ? q.history : [],
  }));

  const promotions: Promotion[] = (promosData ?? []).map((p) => {
    const adv = (p.advanced_rules ?? {}) as Record<string, any>;
    return {
      id: p.id,
      title: p.title,
      type: p.type,
      applyMode: p.apply_mode,
      status: p.status,
      discountKind: p.discount_kind || undefined,
      discountValue: p.discount_value != null ? Number(p.discount_value) : undefined,
      minOrderAmount: p.min_order_amount != null ? Number(p.min_order_amount) : undefined,
      bundleRule: p.bundle_rule || undefined,
      buyQty: adv.buyQty != null ? Number(adv.buyQty) : undefined,
      buyProductIds: Array.isArray(adv.buyProductIds) ? adv.buyProductIds : undefined,
      getQty: adv.getQty != null ? Number(adv.getQty) : undefined,
      getDiscountType: adv.getDiscountType || undefined,
      getProductIds: Array.isArray(adv.getProductIds) ? adv.getProductIds : undefined,
      appliesTo: p.applies_to || undefined,
      targetIds: Array.isArray(p.target_ids) ? p.target_ids : undefined,
      limitDates: Boolean(p.limit_dates),
      startDate: p.start_date || undefined,
      endDate: p.end_date || undefined,
      limitClients: Boolean(p.limit_clients),
      clientScope: p.client_scope || undefined,
      clientIds: Array.isArray(p.client_ids) ? p.client_ids : undefined,
      limitBranches: Boolean(p.limit_branches),
      branches: Array.isArray(p.branch_ids)
        ? (p.branch_ids.map((id: string) => brNameById.get(id)).filter(Boolean) as BranchName[])
        : undefined,
      limitPriceLists: Boolean(p.limit_price_lists),
      priceLists: Array.isArray(p.price_list_ids)
        ? (p.price_list_ids.map((id: string) => plNameById.get(id)).filter(Boolean) as string[])
        : undefined,
      limitWeekdays: Boolean(p.limit_weekdays),
      weekdays: Array.isArray(p.weekdays) ? p.weekdays : undefined,
      createdBy: p.created_by || '',
      createdAt: p.created_at,
    };
  });

  const moneyMovements: MoneyMovement[] = (movsData ?? []).map((m) => ({
    id: m.id,
    date: m.created_at,
    concept: m.concept,
    method: m.method,
    type: m.type,
    category: m.category,
    amount: Number(m.amount) || 0,
    register: m.register_name || 'Caja Principal',
    branch: (brNameById.get(m.branch_id) ?? defaultBranchName) as BranchName,
    user: m.user_name || '',
    cutId: m.cut_id || undefined,
  }));

  const cashCuts: CashCut[] = (cutsData ?? []).map((c) => ({
    id: c.id,
    date: c.created_at,
    register: c.register_name || 'Caja Principal',
    branch: (brNameById.get(c.branch_id) ?? defaultBranchName) as BranchName,
    user: c.user_name || '',
    expectedTotal: Number(c.expected_total) || 0,
    countedTotal: Number(c.counted_total) || 0,
    differenceTotal: Number(c.difference_total) || 0,
    initialCash: Number(c.initial_cash) || 0,
    withdrawnAtCut: Number(c.withdrawn_at_cut) || 0,
    remainingCash: Number(c.remaining_cash) || 0,
    comments: c.comments || undefined,
    lines: Array.isArray(c.lines) ? c.lines : [],
  }));

  const invoices: InvoiceRecord[] = (invoicesData ?? []).map((i) => ({
    id: i.id,
    folio: i.folio,
    uuid: i.uuid_sat,
    date: i.created_at,
    branch: (brNameById.get(i.branch_id) ?? defaultBranchName) as BranchName,
    customerId: i.customer_id || undefined,
    customerName: i.customer_name,
    customerRfc: i.customer_rfc,
    type: i.type,
    saleIds: Array.isArray(i.sale_ids) ? i.sale_ids : [],
    cfdiUse: i.cfdi_use,
    paymentMethod: i.payment_method,
    status: i.status,
    total: Number(i.total) || 0,
    footerNote: i.footer_note || undefined,
    periodLabel: i.period_label || undefined,
  }));

  const bankAccounts: BankAccount[] = (bankAccountsData ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    kind: b.kind,
    bankName: b.bank_name,
    clabe: b.clabe || undefined,
    last4: b.last4 || undefined,
  }));

  const paymentMethods: PaymentMethodConfig[] = (payMethodsData ?? []).map((pm) => ({
    id: pm.id,
    name: pm.name,
    satForm: pm.sat_form,
    allowedUsage: pm.allowed_usage,
    enabled: Boolean(pm.enabled),
    bankAccountId: pm.bank_account_id || undefined,
    isSystem: Boolean(pm.is_system),
  }));

  const bankStatements: BankStatementEntry[] = (statementsData ?? []).map((st) => ({
    id: st.id,
    accountId: st.account_id,
    monthKey: st.month_key,
    date: st.date,
    description: st.description,
    amount: Number(st.amount) || 0,
    reconciled: Boolean(st.reconciled),
    linkedMovementId: st.linked_movement_id || undefined,
  }));

  return {
    customers,
    sales,
    quotes,
    promotions,
    moneyMovements,
    cashCuts,
    invoices,
    bankAccounts,
    paymentMethods,
    bankStatements,
    branchFiscalConfigs,
  };
}

export async function syncCustomerUpsert(orgId: string, c: Customer): Promise<string | null> {
  if (!supabase) return null;
  const plMap = c.priceList ? await getPriceListMap(orgId) : new Map<string, string>();
  const priceListId = c.priceList ? plMap.get(c.priceList) ?? null : null;
  const { data, error } = await supabase
    .from('customers')
    .upsert({
      id: c.id,
      organization_id: orgId,
      first_name: c.firstName,
      last_name: c.lastName,
      phone: c.phone,
      email: c.email,
      price_list_id: priceListId,
      address: c.address ?? null,
      comments: c.comments ?? null,
      credit_limit: c.creditLimit ?? null,
      wallet_enabled: c.walletEnabled,
      wallet_balance: c.walletBalance,
      billing: c.billing ?? null,
      last_reminder_at: c.lastReminderAt ?? null,
    })
    .select('id')
    .single();
  if (error) {
    console.error('[PuntualPOS] Error guardando cliente en Supabase:', error);
    return null;
  }
  return (data?.id as string) ?? null;
}

export async function syncCustomerDelete(orgId: string, customerId: string): Promise<SyncResult> {
  if (!supabase || !isUuid(customerId)) return { ok: true };
  const { error } = await supabase.from('customers').delete().eq('id', customerId).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando cliente en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncSaleCreate(orgId: string, sale: SaleRecord): Promise<string | null> {
  if (!supabase) return null;
  const branchId = await resolveBranchId(orgId, sale.branch);
  if (!branchId) return null;

  const { data: inserted, error } = await supabase
    .from('sales')
    .insert({
      id: sale.id,
      organization_id: orgId,
      number: sale.number,
      folio: sale.folio ?? null,
      branch_id: branchId,
      customer_id: isUuid(sale.customerId) ? sale.customerId : null,
      customer_name: sale.customerName,
      payment_status: sale.paymentStatus,
      delivery_status: sale.deliveryStatus,
      delivery_method: sale.deliveryMethod ?? 'retiro',
      delivery_address: sale.deliveryAddress ?? null,
      channel: sale.channel,
      cashier_name: sale.cashier,
      seller_name: sale.seller ?? null,
      payment_method: sale.paymentMethod,
      subtotal: sale.subtotal,
      discount: sale.discount,
      total: sale.total,
      paid_amount: sale.paidAmount,
      due_date: sale.dueDate ?? null,
      invoice_id: isUuid(sale.invoiceId) ? sale.invoiceId : null,
      notes: sale.notes ?? null,
      history: sale.history ?? [],
    })
    .select('id')
    .single();

  if (error || !inserted?.id) return null;
  const saleId = inserted.id as string;

  if (sale.items.length > 0) {
    await supabase.from('sale_items').insert(
      sale.items.map((it) => ({
        sale_id: saleId,
        product_id: isUuid(it.productId) ? it.productId : null,
        product_name: it.productName,
        quantity: it.quantity,
        unit_price: it.unitPrice,
        unit_cost: it.unitCost,
      }))
    );
  }

  if (sale.payments.length > 0) {
    await supabase.from('sale_payments').insert(
      sale.payments.map((p) => ({
        sale_id: saleId,
        amount: p.amount,
        method: p.method,
        register_name: p.register,
        proof_file_name: p.proofFileName ?? null,
        from_portal: Boolean(p.fromPortal),
      }))
    );
    await supabase.from('money_movements').insert(
      sale.payments
        .filter((p) => p.amount > 0)
        .map((p) => ({
          organization_id: orgId,
          branch_id: branchId,
          register_name: p.register,
          sale_id: saleId,
          concept: `Venta #${sale.number}`,
          method: p.method,
          type: 'entrada',
          category: 'venta',
          amount: p.amount,
          user_name: sale.cashier,
        }))
    );
  }

  return saleId;
}

export async function syncSaleUpdate(orgId: string, sale: SaleRecord): Promise<SyncResult> {
  if (!supabase || !isUuid(sale.id)) return { ok: true };
  const { data: updatedRows, error } = await supabase
    .from('sales')
    .update({
      customer_id: isUuid(sale.customerId) ? sale.customerId : null,
      customer_name: sale.customerName,
      payment_status: sale.paymentStatus,
      delivery_status: sale.deliveryStatus,
      delivery_method: sale.deliveryMethod ?? 'retiro',
      delivery_address: sale.deliveryAddress ?? null,
      seller_name: sale.seller ?? null,
      payment_method: sale.paymentMethod,
      subtotal: sale.subtotal,
      discount: sale.discount,
      total: sale.total,
      paid_amount: sale.paidAmount,
      due_date: sale.dueDate ?? null,
      invoice_id: isUuid(sale.invoiceId) ? sale.invoiceId : null,
      notes: sale.notes ?? null,
      history: sale.history ?? [],
    })
    .eq('id', sale.id)
    .eq('organization_id', orgId)
    .select('id');
  if (error) {
    console.error('[PuntualPOS] Error actualizando venta en Supabase:', error);
    return { ok: false, error: error.message };
  }
  if (!updatedRows || updatedRows.length === 0) {
    return { ok: false, error: 'La venta aún no existe en la nube; sincroniza primero la creación de la venta' };
  }

  const { error: delErr } = await supabase.from('sale_items').delete().eq('sale_id', sale.id);
  if (delErr) return { ok: false, error: delErr.message };
  if (sale.items.length > 0) {
    const { error: insErr } = await supabase.from('sale_items').insert(
      sale.items.map((it) => ({
        sale_id: sale.id,
        product_id: isUuid(it.productId) ? it.productId : null,
        product_name: it.productName,
        quantity: it.quantity,
        unit_price: it.unitPrice,
        unit_cost: it.unitCost,
      }))
    );
    if (insErr) return { ok: false, error: insErr.message };
  }
  return { ok: true };
}

export async function syncSalePaymentInsert(
  orgId: string,
  sale: SaleRecord,
  pay: SalePayment,
  mov: MoneyMovement
) {
  if (!supabase || !isUuid(sale.id)) return;
  const branchId = await resolveBranchId(orgId, sale.branch);
  await supabase.from('sale_payments').insert({
    sale_id: sale.id,
    amount: pay.amount,
    method: pay.method,
    register_name: pay.register,
    proof_file_name: pay.proofFileName ?? null,
    from_portal: Boolean(pay.fromPortal),
  });
  await supabase
    .from('sales')
    .update({
      paid_amount: sale.paidAmount,
      payment_status: sale.paymentStatus,
      history: sale.history ?? [],
    })
    .eq('id', sale.id)
    .eq('organization_id', orgId);
  if (branchId) {
    await supabase.from('money_movements').insert({
      organization_id: orgId,
      branch_id: branchId,
      register_name: mov.register,
      sale_id: sale.id,
      concept: mov.concept,
      method: mov.method,
      type: mov.type,
      category: mov.category,
      amount: mov.amount,
      user_name: mov.user,
    });
  }
}

export async function syncSaleDelete(orgId: string, saleId: string): Promise<SyncResult> {
  if (!supabase || !isUuid(saleId)) return { ok: true };
  const { error } = await supabase.from('sales').delete().eq('id', saleId).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando venta en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncQuoteUpsert(orgId: string, q: QuoteRecord): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const brId = await resolveBranchId(orgId, q.branch);
  if (!brId) return { ok: false, error: 'Sucursal no encontrada para la cotización' };
  const { error } = await supabase.from('quotes').upsert({
    id: q.id,
    organization_id: orgId,
    number: q.number,
    branch_id: brId,
    customer_id: isUuid(q.customerId) ? q.customerId : null,
    customer_name: q.customerName ?? null,
    created_by: q.createdBy,
    seller_name: q.seller ?? null,
    valid_from: q.validFrom,
    valid_until: q.validUntil ?? null,
    delivery_address: q.deliveryAddress ?? null,
    default_note: q.defaultNote ?? null,
    additional_note: q.additionalNote ?? null,
    status: q.status,
    converted_sale_id: isUuid(q.convertedSaleId) ? q.convertedSaleId : null,
    subtotal: q.subtotal,
    discount: q.discount,
    total: q.total,
    history: q.history,
  });
  if (error) {
    console.error('[PuntualPOS] Error guardando cotización en Supabase:', error);
    return { ok: false, error: error.message };
  }
  const { error: delErr } = await supabase.from('quote_items').delete().eq('quote_id', q.id);
  if (delErr) return { ok: false, error: delErr.message };
  if (q.items.length > 0) {
    const { error: insErr } = await supabase.from('quote_items').insert(
      q.items.map((it) => ({
        quote_id: q.id,
        product_id: isUuid(it.productId) ? it.productId : null,
        product_name: it.productName,
        quantity: it.quantity,
        unit_price: it.unitPrice,
        unit_cost: it.unitCost,
      }))
    );
    if (insErr) return { ok: false, error: insErr.message };
  }
  return { ok: true };
}

export async function syncQuoteDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('quotes').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando cotización en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncPromotionUpsert(orgId: string, p: Promotion): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const [brMap, plMap] = await Promise.all([getBranchMap(orgId), getPriceListMap(orgId)]);
  const branchIds = (p.branches ?? []).map((b) => brMap.get(b)).filter((id): id is string => Boolean(id && isUuid(id)));
  const priceListIds = (p.priceLists ?? []).map((pl) => plMap.get(pl)).filter((id): id is string => Boolean(id && isUuid(id)));
  const advancedRules =
    p.type === 'advanced'
      ? {
          buyQty: p.buyQty,
          buyProductIds: p.buyProductIds ?? [],
          getQty: p.getQty,
          getDiscountType: p.getDiscountType,
          getProductIds: p.getProductIds ?? [],
        }
      : {};
  const { error } = await supabase.from('promotions').upsert({
    id: p.id,
    organization_id: orgId,
    title: p.title,
    type: p.type,
    apply_mode: p.applyMode,
    status: p.status,
    discount_kind: p.discountKind ?? null,
    discount_value: p.discountValue ?? null,
    min_order_amount: p.minOrderAmount ?? null,
    bundle_rule: p.bundleRule ?? null,
    advanced_rules: advancedRules,
    applies_to: p.appliesTo ?? null,
    target_ids: p.targetIds ?? [],
    limit_dates: p.limitDates,
    start_date: p.startDate ?? null,
    end_date: p.endDate ?? null,
    limit_clients: p.limitClients,
    client_scope: p.clientScope ?? null,
    client_ids: (p.clientIds ?? []).filter(isUuid),
    limit_branches: p.limitBranches,
    branch_ids: branchIds,
    limit_price_lists: p.limitPriceLists,
    price_list_ids: priceListIds,
    limit_weekdays: p.limitWeekdays,
    weekdays: p.weekdays ?? [],
    created_by: p.createdBy,
  });
  if (error) {
    console.error('[PuntualPOS] Error guardando promoción en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncPromotionDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('promotions').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando promoción en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncCashMovementInsert(orgId: string, mov: MoneyMovement): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, mov.branch);
  if (!branchId) return { ok: false, error: 'Sucursal no encontrada para el movimiento de caja' };
  const row = {
    ...(isUuid(mov.id) ? { id: mov.id } : {}),
    organization_id: orgId,
    branch_id: branchId,
    register_name: mov.register,
    concept: mov.concept,
    method: mov.method,
    type: mov.type,
    category: mov.category,
    amount: mov.amount,
    user_name: mov.user,
  };
  const { error } = isUuid(mov.id)
    ? await supabase.from('money_movements').upsert(row, { onConflict: 'id', ignoreDuplicates: true })
    : await supabase.from('money_movements').insert(row);
  if (error) {
    console.error('[PuntualPOS] Error registrando movimiento de dinero en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncCashCutInsert(orgId: string, cut: CashCut, extraMovements: MoneyMovement[] = []) {
  if (!supabase) return;
  const branchId = await resolveBranchId(orgId, cut.branch);
  if (!branchId) return;
  const { data, error } = await supabase
    .from('cash_cuts')
    .insert({
      id: cut.id,
      organization_id: orgId,
      branch_id: branchId,
      register_name: cut.register,
      user_name: cut.user,
      expected_total: cut.expectedTotal,
      counted_total: cut.countedTotal,
      difference_total: cut.differenceTotal,
      initial_cash: cut.initialCash,
      withdrawn_at_cut: cut.withdrawnAtCut,
      remaining_cash: cut.remainingCash,
      comments: cut.comments ?? null,
      lines: cut.lines,
    })
    .select('id')
    .single();

  if (error) {
    console.error('[PuntualPOS] Error guardando corte de caja en Supabase:', error);
    return;
  }

  if (data?.id) {
    await supabase
      .from('money_movements')
      .update({ cut_id: data.id })
      .eq('organization_id', orgId)
      .eq('branch_id', branchId)
      .eq('register_name', cut.register || 'Caja Principal')
      .is('cut_id', null);

    if (extraMovements.length > 0) {
      await supabase.from('money_movements').insert(
        extraMovements.map((m) => ({
          organization_id: orgId,
          branch_id: branchId,
          register_name: m.register,
          cut_id: m.cutId ?? null,
          concept: m.concept,
          method: m.method,
          type: m.type,
          category: m.category,
          amount: m.amount,
          user_name: m.user,
        }))
      );
    }
  }
}

export async function syncCashCutDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('cash_cuts').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando corte de caja en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncInvoiceInsert(orgId: string, inv: InvoiceRecord) {
  if (!supabase) return;
  const branchId = await resolveBranchId(orgId, inv.branch);
  if (!branchId) return;
  await supabase.from('invoices').insert({
    id: inv.id,
    organization_id: orgId,
    branch_id: branchId,
    customer_id: isUuid(inv.customerId) ? inv.customerId : null,
    folio: inv.folio,
    uuid_sat: inv.uuid,
    customer_name: inv.customerName,
    customer_rfc: inv.customerRfc,
    type: inv.type,
    sale_ids: inv.saleIds.filter(isUuid),
    cfdi_use: inv.cfdiUse,
    payment_method: inv.paymentMethod,
    status: inv.status,
    total: inv.total,
    footer_note: inv.footerNote ?? null,
    period_label: inv.periodLabel ?? null,
  });
  for (const sId of inv.saleIds.filter(isUuid)) {
    await supabase.from('sales').update({ invoice_id: inv.id }).eq('id', sId).eq('organization_id', orgId);
  }
}

export async function syncInvoiceCancel(orgId: string, id: string) {
  if (!supabase || !isUuid(id)) return;
  const { data: edgeRes, error: edgeErr } = await supabase.functions.invoke('stamp-cfdi', {
    body: { action: 'cancel', organizationId: orgId, invoiceId: id, motive: '02' },
  });
  if (!edgeErr && edgeRes?.ok) return;
  // Fallback directo en BD si la Edge Function stamp-cfdi aún no está desplegada
  await supabase.from('invoices').update({ status: 'Cancelada' }).eq('id', id).eq('organization_id', orgId);
  await supabase.from('sales').update({ invoice_id: null }).eq('invoice_id', id).eq('organization_id', orgId);
}

export async function syncBankAccountUpsert(orgId: string, a: BankAccount) {
  if (!supabase) return;
  await supabase.from('bank_accounts').upsert({
    id: a.id,
    organization_id: orgId,
    name: a.name,
    kind: a.kind,
    bank_name: a.bankName,
    clabe: a.clabe ?? null,
    last4: a.last4 ?? null,
  });
}

export async function syncBankAccountDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('bank_accounts').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando cuenta bancaria en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncPaymentMethodUpsert(orgId: string, pm: PaymentMethodConfig) {
  if (!supabase) return;
  await supabase.from('payment_methods').upsert({
    id: pm.id,
    organization_id: orgId,
    name: pm.name,
    sat_form: pm.satForm,
    allowed_usage: pm.allowedUsage,
    enabled: pm.enabled,
    bank_account_id: isUuid(pm.bankAccountId) ? pm.bankAccountId : null,
    is_system: Boolean(pm.isSystem),
  });
}

export async function syncPaymentMethodDelete(orgId: string, id: string): Promise<SyncResult> {
  if (!supabase || !isUuid(id)) return { ok: true };
  const { error } = await supabase.from('payment_methods').delete().eq('id', id).eq('organization_id', orgId);
  if (error) {
    console.error('[PuntualPOS] Error eliminando método de pago en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncBankStatementsInsert(orgId: string, entries: BankStatementEntry[]) {
  if (!supabase || entries.length === 0) return;
  await supabase.from('bank_statements').insert(
    entries.map((e) => ({
      id: e.id,
      organization_id: orgId,
      account_id: e.accountId,
      month_key: e.monthKey,
      date: e.date,
      description: e.description,
      amount: e.amount,
      reconciled: e.reconciled,
    }))
  );
}

export async function syncBankStatementToggle(orgId: string, id: string, reconciled: boolean) {
  if (!supabase || !isUuid(id)) return;
  await supabase.from('bank_statements').update({ reconciled }).eq('id', id).eq('organization_id', orgId);
}

/* ------------------------------------------------------------------ */
/* 4. RPCs ATÓMICAS ACID + OUTBOX PERSISTENTE (RESILIENCIA TOTAL)      */
/* ------------------------------------------------------------------ */

export async function syncOrganizationConfigPatch(
  orgId: string,
  column: string,
  patch: Record<string, unknown>
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { error } = await supabase.rpc('rpc_patch_organization_config', {
    p_org_id: orgId,
    p_column: column,
    p_patch: patch,
  });
  if (error) {
    // Fallback si aún no se ha ejecutado resilience_upgrade.sql en la BD
    if (error.message?.toLowerCase().includes('could not find the function')) {
      const { error: fbErr } = await supabase
        .from('organizations')
        .update({ [column]: patch })
        .eq('id', orgId);
      if (fbErr) return { ok: false, error: fbErr.message };
      return { ok: true };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export interface AtomicPosSalePayload {
  saleId: string;
  branchName: string;
  registerName?: string;
  customerId?: string;
  customerName: string;
  paymentStatus: string;
  deliveryStatus: string;
  deliveryMethod: string;
  deliveryAddress?: string;
  channel: string;
  cashierName: string;
  sellerName?: string;
  paymentMethod: string;
  subtotal: number;
  discount: number;
  total: number;
  paidAmount: number;
  dueDate?: string;
  notes?: string;
  wantsInvoice: boolean;
  items: {
    productId: string;
    productName: string;
    variantLabel?: string;
    lotNumber?: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    taxAmount?: number;
    ivaRate?: number;
    iepsRate?: number;
    satKey?: string;
  }[];
  payments: { amount: number; method: string; registerName: string }[];
  allowOfflineOversell?: boolean;
  prescriptionData?: { doctorName: string; licenseNumber: string; folio: string } | null;
  shiftId?: string | null;
}

export async function executeAtomicPosSale(
  orgId: string,
  payload: AtomicPosSalePayload,
  idempotencyKey: string
): Promise<{
  ok: boolean;
  retryable?: boolean;
  error?: string;
  data?: {
    saleId: string;
    saleNumber: number;
    folio: string;
    invoiceId?: string | null;
    invoiceFolio?: string | null;
    invoiceUuid?: string | null;
    stockWarnings?: unknown[];
  };
}> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, payload.branchName);
  if (!branchId) return { ok: false, retryable: true, error: 'Sucursal no resuelta aún' };

  const { data, error } = await supabase.rpc('rpc_complete_pos_sale_v2', {
    p_org_id: orgId,
    p_branch_id: branchId,
    p_register_id: null,
    p_customer_id: isUuid(payload.customerId) ? payload.customerId : null,
    p_customer_name: payload.customerName,
    p_payment_status: payload.paymentStatus,
    p_delivery_status: payload.deliveryStatus,
    p_delivery_method: payload.deliveryMethod || 'retiro',
    p_delivery_address: payload.deliveryAddress ?? null,
    p_channel: payload.channel || 'Punto de Venta',
    p_cashier_name: payload.cashierName,
    p_seller_name: payload.sellerName ?? null,
    p_payment_method: payload.paymentMethod,
    p_subtotal: payload.subtotal,
    p_discount: payload.discount,
    p_total: payload.total,
    p_paid_amount: payload.paidAmount,
    p_due_date: payload.dueDate ?? null,
    p_notes: payload.notes ?? null,
    p_wants_invoice: payload.wantsInvoice,
    p_items: payload.items,
    p_payments: payload.payments,
    p_idempotency_key: idempotencyKey,
    p_sale_id: isUuid(payload.saleId) ? payload.saleId : null,
    p_allow_offline_oversell: Boolean(payload.allowOfflineOversell),
    p_prescription_data: payload.prescriptionData ?? null,
    p_shift_id: isUuid(payload.shiftId) ? payload.shiftId : null,
  });

  if (error) {
    // Fallback a rpc_complete_pos_sale v1 si todavía no se ha ejecutado resilience_upgrade.sql
    if (error.message?.toLowerCase().includes('could not find the function')) {
      const { data: v1Data, error: v1Err } = await supabase.rpc('rpc_complete_pos_sale', {
        p_org_id: orgId,
        p_branch_id: branchId,
        p_register_id: null,
        p_customer_id: isUuid(payload.customerId) ? payload.customerId : null,
        p_customer_name: payload.customerName,
        p_payment_status: payload.paymentStatus,
        p_delivery_status: payload.deliveryStatus,
        p_delivery_method: payload.deliveryMethod || 'retiro',
        p_delivery_address: payload.deliveryAddress ?? null,
        p_channel: payload.channel || 'Punto de Venta',
        p_cashier_name: payload.cashierName,
        p_seller_name: payload.sellerName ?? null,
        p_payment_method: payload.paymentMethod,
        p_subtotal: payload.subtotal,
        p_discount: payload.discount,
        p_total: payload.total,
        p_paid_amount: payload.paidAmount,
        p_due_date: payload.dueDate ?? null,
        p_notes: payload.notes ?? null,
        p_wants_invoice: payload.wantsInvoice,
        p_items: payload.items,
        p_payments: payload.payments,
      });
      if (v1Err) {
        return { ok: false, retryable: isRetryableSupabaseError(v1Err), error: v1Err.message };
      }
      return { ok: true, data: v1Data };
    }
    return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
  }

  return { ok: true, data };
}

export async function executeAtomicStockDelta(
  orgId: string,
  params: {
    branchName: string;
    items: { productId: string; delta: number }[];
    reference: string;
    referenceType: string;
    userName: string;
  },
  idempotencyKey: string
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, params.branchName);
  if (!branchId) return { ok: false, retryable: true, error: 'Sucursal no resuelta' };

  const { error } = await supabase.rpc('rpc_adjust_stock', {
    p_org_id: orgId,
    p_branch_id: branchId,
    p_items: params.items.filter((it) => isUuid(it.productId) && it.delta !== 0),
    p_reference: params.reference,
    p_reference_type: params.referenceType,
    p_user_name: params.userName,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
  }
  return { ok: true };
}

export async function executeAtomicCashCut(
  orgId: string,
  cut: CashCut,
  idempotencyKey: string
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, cut.branch);
  if (!branchId) return { ok: false, retryable: true, error: 'Sucursal no resuelta' };

  const { error } = await supabase.rpc('rpc_create_cash_cut', {
    p_org_id: orgId,
    p_branch_id: branchId,
    p_register_name: cut.register || 'Caja Principal',
    p_user_name: cut.user,
    p_expected_total: cut.expectedTotal,
    p_counted_total: cut.countedTotal,
    p_difference_total: cut.differenceTotal,
    p_initial_cash: cut.initialCash,
    p_withdrawn_at_cut: cut.withdrawnAtCut,
    p_remaining_cash: cut.remainingCash,
    p_comments: cut.comments ?? null,
    p_lines: cut.lines,
    p_idempotency_key: idempotencyKey,
    p_cut_id: isUuid(cut.id) ? cut.id : null,
  });

  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      await syncCashCutInsert(orgId, cut, []);
      return { ok: true };
    }
    return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
  }
  return { ok: true };
}

export async function executeAtomicEmitInvoice(
  orgId: string,
  inv: InvoiceRecord,
  idempotencyKey: string
): Promise<{ ok: boolean; retryable?: boolean; error?: string; data?: { invoiceId: string; folio: string; uuid: string } }> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, inv.branch);
  if (!branchId) return { ok: false, retryable: true, error: 'Sucursal no resuelta' };

  // 1. Intentar timbrado vía Edge Function PAC (Facturapi / Sandbox)
  const { data: edgeRes, error: edgeErr } = await supabase.functions.invoke('stamp-cfdi', {
    body: {
      action: 'stamp',
      organizationId: orgId,
      branchId,
      customerId: isUuid(inv.customerId) ? inv.customerId : null,
      customerName: inv.customerName,
      customerRfc: inv.customerRfc,
      type: inv.type,
      saleIds: inv.saleIds.filter(isUuid),
      cfdiUse: inv.cfdiUse,
      paymentMethod: inv.paymentMethod,
      total: inv.total,
      footerNote: inv.footerNote ?? null,
      periodLabel: inv.periodLabel ?? null,
      idempotencyKey,
      invoiceId: isUuid(inv.id) ? inv.id : null,
    },
  });
  if (!edgeErr && edgeRes?.ok) {
    return { ok: true, data: edgeRes.data };
  }

  // 2. Fallback atómico directo a PostgreSQL RPC si la Edge Function aún no está desplegada
  const { data, error } = await supabase.rpc('rpc_emit_invoice', {
    p_org_id: orgId,
    p_branch_id: branchId,
    p_customer_id: isUuid(inv.customerId) ? inv.customerId : null,
    p_customer_name: inv.customerName,
    p_customer_rfc: inv.customerRfc,
    p_type: inv.type,
    p_sale_ids: inv.saleIds.filter(isUuid),
    p_cfdi_use: inv.cfdiUse,
    p_payment_method: inv.paymentMethod,
    p_status: inv.status,
    p_total: inv.total,
    p_footer_note: inv.footerNote ?? null,
    p_period_label: inv.periodLabel ?? null,
    p_idempotency_key: idempotencyKey,
    p_invoice_id: isUuid(inv.id) ? inv.id : null,
  });

  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      await syncInvoiceInsert(orgId, inv);
      return { ok: true };
    }
    return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
  }
  return { ok: true, data };
}

export async function executeAtomicSalePayment(
  orgId: string,
  params: {
    saleId: string;
    amount: number;
    method: string;
    registerName: string;
    userName: string;
    fromPortal?: boolean;
    proofFileName?: string;
  },
  idempotencyKey: string
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase || !isUuid(params.saleId)) return { ok: true };
  const { error } = await supabase.rpc('rpc_register_sale_payment', {
    p_org_id: orgId,
    p_sale_id: params.saleId,
    p_amount: params.amount,
    p_method: params.method,
    p_register_name: params.registerName || 'Caja Principal',
    p_user_name: params.userName,
    p_from_portal: Boolean(params.fromPortal),
    p_proof_file_name: params.proofFileName ?? null,
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
  }
  return { ok: true };
}

export async function rpcDeliverSaleOrder(
  orgId: string,
  params: { saleId: string; delivered: boolean; userName: string },
  idempotencyKey?: string
): Promise<{ ok: boolean; retryable?: boolean; error?: string }> {
  if (!supabase || !isUuid(params.saleId)) return { ok: true };
  const { error } = await supabase.rpc('rpc_deliver_sale_order', {
    p_org_id: orgId,
    p_sale_id: params.saleId,
    p_delivered: params.delivered,
    p_user_name: params.userName,
    p_idempotency_key: idempotencyKey ?? null,
  });
  if (error) {
    console.error('[PuntualPOS] Error en rpc_deliver_sale_order:', error);
    return { ok: false, retryable: isRetryableSupabaseError(error), error: error.message };
  }
  return { ok: true };
}

export async function rpcGetPublicCatalog(orgSlug: string) {
  if (!supabase) return { found: false, networkError: true as const };
  const { data, error } = await supabase.rpc('rpc_get_public_catalog', { p_org_slug: orgSlug });
  if (error) {
    console.error('[PuntualPOS] Error cargando catálogo público:', error);
    return { found: false, networkError: true as const };
  }
  return data as {
    found: boolean;
    networkError?: boolean;
    organization?: {
      id: string;
      name: string;
      slug: string;
      phone: string;
      logoUrl?: string | null;
      catalogConfig?: Record<string, unknown>;
      productPrefs?: Record<string, unknown>;
    };
    categories?: string[];
    products?: {
      id: string;
      name: string;
      sku: string;
      category: string;
      brand: string;
      unit: string;
      description?: string | null;
      accent?: string;
      imageUrl?: string | null;
      trackStock: boolean;
      type: string;
      requiresPrescription?: boolean;
      chargeTaxes?: boolean;
      iva?: string;
      ieps?: string;
      satKey?: string | null;
      variants?: unknown[];
      price: number;
      availableStock: number;
    }[];
  };
}

export async function rpcCreatePublicOrder(params: {
  orgSlug: string;
  buyerName: string;
  buyerPhone: string;
  buyerEmail: string;
  deliveryMethod: string;
  deliveryAddress?: string;
  paymentMethod: string;
  items: { productId: string; quantity: number; variantLabel?: string }[];
  idempotencyKey: string;
}): Promise<{
  ok: boolean;
  saleId?: string;
  customerId?: string;
  orderNumber?: number;
  total?: number;
  items?: { productId: string; productName: string; variantLabel?: string; quantity: number; unitPrice: number }[];
  error?: string;
}> {
  if (!supabase) return { ok: false, error: 'Supabase no configurado' };
  const { data, error } = await supabase.rpc('rpc_create_public_order_v2', {
    p_org_slug: params.orgSlug,
    p_buyer_name: params.buyerName,
    p_buyer_phone: params.buyerPhone,
    p_buyer_email: params.buyerEmail,
    p_delivery_method: params.deliveryMethod,
    p_payment_method: params.paymentMethod,
    p_items: params.items,
    p_idempotency_key: params.idempotencyKey,
    p_delivery_address: params.deliveryAddress?.trim() || null,
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      const { data: v1, error: v1Err } = await supabase.rpc('rpc_create_public_order', {
        p_org_slug: params.orgSlug,
        p_buyer_name: params.buyerName,
        p_buyer_phone: params.buyerPhone,
        p_buyer_email: params.buyerEmail,
        p_delivery_method: params.deliveryMethod,
        p_payment_method: params.paymentMethod,
        p_items: params.items,
      });
      if (v1Err) return { ok: false, error: v1Err.message };
      return { ok: true, saleId: v1?.saleId, customerId: v1?.customerId, orderNumber: v1?.orderNumber, total: v1?.total };
    }
    return { ok: false, error: error.message };
  }
  return {
    ok: true,
    saleId: data?.saleId,
    customerId: data?.customerId,
    orderNumber: data?.orderNumber,
    total: data?.total,
    items: Array.isArray(data?.items) ? data.items : undefined,
  };
}

export async function rpcPublicStoreLookupCustomer(orgSlug: string, email: string): Promise<{
  found: boolean;
  customer?: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    email: string;
    address?: string;
    priceList?: string;
    billing?: Record<string, any>;
  };
}> {
  if (!supabase || !orgSlug || !email.trim()) return { found: false };
  const { data, error } = await supabase.rpc('rpc_public_store_lookup_customer', {
    p_org_slug: orgSlug,
    p_email: email.trim().toLowerCase(),
  });
  if (error || !data?.found) return { found: false };
  return data;
}

export async function rpcGetClientPortal(portalToken: string) {
  if (!supabase || !isUuid(portalToken)) return null;
  const { data, error } = await supabase.rpc('rpc_get_client_portal', { p_portal_token: portalToken });
  if (error) {
    console.error('[PuntualPOS] Error cargando portal de cliente:', error);
    return null;
  }
  return data as {
    found: boolean;
    requiresAuth?: boolean;
    hasPassword?: boolean;
    organization?: Record<string, any>;
    customer?: Record<string, any>;
    sales?: Record<string, any>[];
    quotes?: Record<string, any>[];
  };
}

export async function rpcGetClientPortalMeta(portalToken: string) {
  if (!supabase || !isUuid(portalToken)) return null;
  const { data, error } = await supabase.rpc('rpc_get_client_portal_meta', { p_portal_token: portalToken });
  if (error) {
    // Fallback si la migración 20270103 aún no se ejecuta
    if (error.message?.toLowerCase().includes('could not find the function')) {
      return rpcGetClientPortal(portalToken);
    }
    console.error('[PuntualPOS] Error cargando metadatos del portal:', error);
    return null;
  }
  return data as {
    found: boolean;
    requiresAuth?: boolean;
    hasPassword?: boolean;
    organization?: Record<string, any>;
    customer?: Record<string, any>;
  };
}

export async function rpcClientPortalSetupPassword(params: {
  portalToken: string;
  email: string;
  passwordHash: string;
  setupToken?: string;
}): Promise<{ ok: boolean; error?: string; fallbackLocal?: boolean }> {
  if (!supabase || !isUuid(params.portalToken)) return { ok: true, fallbackLocal: true };
  const { data, error } = await supabase.rpc('rpc_client_portal_setup_password', {
    p_portal_token: params.portalToken,
    p_email: params.email.trim().toLowerCase(),
    p_password_hash: params.passwordHash,
    p_setup_token: params.setupToken || null,
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      return { ok: true, fallbackLocal: true };
    }
    return { ok: false, error: error.message };
  }
  return (data as { ok: boolean; error?: string }) ?? { ok: true };
}

export async function rpcClientPortalAuthenticate(params: {
  portalToken: string;
  email: string;
  passwordHash: string;
}): Promise<{
  found?: boolean;
  authenticated?: boolean;
  needsSetup?: boolean;
  error?: string;
  fallbackLocal?: boolean;
  organization?: Record<string, any>;
  customer?: Record<string, any>;
  sales?: Record<string, any>[];
  quotes?: Record<string, any>[];
}> {
  if (!supabase || !isUuid(params.portalToken)) return { fallbackLocal: true };
  const { data, error } = await supabase.rpc('rpc_client_portal_authenticate', {
    p_portal_token: params.portalToken,
    p_email: params.email.trim().toLowerCase(),
    p_password_hash: params.passwordHash,
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      return { fallbackLocal: true };
    }
    return { authenticated: false, error: error.message };
  }
  return (data as Record<string, any>) ?? { authenticated: false };
}

export async function rpcNotifyPortalPayment(params: {
  portalToken: string;
  amount: number;
  proofFileName?: string;
  proofUrl?: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; appliedTotal?: number; status?: string; error?: string }> {
  if (!supabase || !isUuid(params.portalToken)) return { ok: false, error: 'Token inválido' };
  const { data, error } = await supabase.rpc('rpc_notify_portal_payment', {
    p_portal_token: params.portalToken,
    p_amount: params.amount,
    p_proof_file_name: params.proofFileName ?? null,
    p_idempotency_key: params.idempotencyKey,
    p_proof_url: params.proofUrl ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    status: data?.status || 'pendiente_validacion',
    appliedTotal: Number(data?.appliedTotal) || 0,
  };
}

export async function rpcGetPublicSaleForInvoice(saleId: string): Promise<{
  found: boolean;
  organization?: Record<string, any>;
  sale?: Record<string, any>;
} | null> {
  if (!supabase || !isUuid(saleId)) return null;
  const { data, error } = await supabase.rpc('rpc_get_public_sale_for_invoice', { p_sale_id: saleId });
  if (error) return null;
  return data as { found: boolean; organization?: Record<string, any>; sale?: Record<string, any> };
}

export async function invokePortalSelfInvoice(params: {
  saleId: string;
  customer: {
    firstName: string;
    lastName?: string;
    email: string;
    phone?: string;
    razonSocial: string;
    rfc: string;
    postalCode: string;
    taxRegime: string;
    cfdiUse: string;
  };
}): Promise<{ ok: boolean; uuid?: string; folio?: string; error?: string }> {
  if (!supabase || !isUuid(params.saleId)) return { ok: false, error: 'Venta inválida.' };
  const { data, error } = await supabase.functions.invoke('stamp-cfdi', {
    body: {
      action: 'portal_self_invoice',
      saleId: params.saleId,
      customer: params.customer,
    },
  });
  if (error) return { ok: false, error: error.message };
  if (!data?.ok) return { ok: false, error: data?.error || 'No se pudo timbrar la autofactura.' };
  return { ok: true, uuid: data.uuid, folio: data.folio };
}

/* ------------------------------------------------------------------ */
/* Helpers de encolado persistente (IndexedDB Outbox)                  */
/* ------------------------------------------------------------------ */

let executorsRegistered = false;

export function ensureSyncExecutorsRegistered() {
  if (executorsRegistered) return;
  executorsRegistered = true;
  initSyncEngine();

  registerOutboxExecutor('complete_pos_sale', async (item) => {
    const res = await executeAtomicPosSale(
      item.orgId,
      item.payload as unknown as AtomicPosSalePayload,
      item.id
    );
    if (res.ok && Array.isArray(res.data?.stockWarnings) && res.data.stockWarnings.length > 0) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('puntualpos:stock-warning', { detail: { warnings: res.data.stockWarnings, label: item.label } })
        );
      }
    }
    return { ok: res.ok, retryable: res.retryable, error: res.error };
  });

  registerOutboxExecutor('deliver_sale_order', async (item) => {
    return rpcDeliverSaleOrder(
      item.orgId,
      item.payload as { saleId: string; delivered: boolean; userName: string },
      item.id
    );
  });

  registerOutboxExecutor('upsert_cash_register', async (item) => {
    const p = item.payload as { reg: CashRegisterConfig };
    return syncCashRegisterUpsert(item.orgId, p.reg, true);
  });

  registerOutboxExecutor('delete_cash_register', async (item) => {
    const p = item.payload as { id: string };
    return syncCashRegisterDelete(item.orgId, p.id, true);
  });

  registerOutboxExecutor('upsert_adjustment', async (item) => {
    const p = item.payload as { adjustment: StockAdjustment };
    return syncAdjustmentUpsert(item.orgId, p.adjustment, true);
  });

  registerOutboxExecutor('upsert_transfer', async (item) => {
    const p = item.payload as { transfer: StockTransfer };
    return syncTransferUpsert(item.orgId, p.transfer, true);
  });

  registerOutboxExecutor('upsert_standalone_seller', async (item) => {
    const p = item.payload as { seller: StandaloneSeller };
    return syncStandaloneSellerUpsert(item.orgId, p.seller, true);
  });

  registerOutboxExecutor('delete_standalone_seller', async (item) => {
    const p = item.payload as { id: string };
    return syncStandaloneSellerDelete(item.orgId, p.id, true);
  });

  registerOutboxExecutor('adjust_stock', async (item) => {
    return executeAtomicStockDelta(
      item.orgId,
      item.payload as {
        branchName: string;
        items: { productId: string; delta: number }[];
        reference: string;
        referenceType: string;
        userName: string;
      },
      item.id
    );
  });

  registerOutboxExecutor('create_cash_cut', async (item) => {
    return executeAtomicCashCut(item.orgId, item.payload.cut as CashCut, item.id);
  });

  registerOutboxExecutor('emit_invoice', async (item) => {
    const res = await executeAtomicEmitInvoice(item.orgId, item.payload.invoice as InvoiceRecord, item.id);
    return { ok: res.ok, retryable: res.retryable, error: res.error };
  });

  registerOutboxExecutor('register_sale_payment', async (item) => {
    return executeAtomicSalePayment(
      item.orgId,
      item.payload as {
        saleId: string;
        amount: number;
        method: string;
        registerName: string;
        userName: string;
        fromPortal?: boolean;
        proofFileName?: string;
      },
      item.id
    );
  });

  registerOutboxExecutor('org_config_patch', async (item) => {
    const res = await syncOrganizationConfigPatch(
      item.orgId,
      item.payload.column as string,
      item.payload.patch as Record<string, unknown>
    );
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('org_patch', async (item) => {
    const res = await syncOrganizationPatch(item.orgId, item.payload.patch as Record<string, unknown>);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('product_upsert', async (item) => {
    const id = await syncProductUpsert(
      item.orgId,
      item.payload.product as InventoryProduct,
      {
        includeInitialStock: Boolean(item.payload.includeInitialStock),
        syncStockQuantities: Boolean(item.payload.syncStockQuantities),
        idempotencyKey: item.id,
      }
    );
    return id ? { ok: true } : { ok: false, retryable: true, error: 'No se pudo guardar el producto' };
  });

  registerOutboxExecutor('customer_upsert', async (item) => {
    const id = await syncCustomerUpsert(item.orgId, item.payload.customer as Customer);
    return id ? { ok: true } : { ok: false, retryable: true, error: 'No se pudo guardar el cliente' };
  });

  registerOutboxExecutor('sale_update', async (item) => {
    const res = await syncSaleUpdate(item.orgId, item.payload.sale as SaleRecord);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('quote_upsert', async (item) => {
    const res = await syncQuoteUpsert(item.orgId, item.payload.quote as QuoteRecord);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('cash_movement_insert', async (item) => {
    const res = await syncCashMovementInsert(item.orgId, item.payload.movement as MoneyMovement);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('promotion_upsert', async (item) => {
    const res = await syncPromotionUpsert(item.orgId, item.payload.promotion as Promotion);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('supplier_upsert', async (item) => {
    const res = await syncSupplierUpsert(item.orgId, item.payload.supplier as Supplier);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });

  registerOutboxExecutor('purchase_upsert', async (item) => {
    const res = await syncPurchaseUpsert(item.orgId, item.payload.purchase as PurchaseOrExpense);
    return { ok: res.ok, retryable: !res.ok, error: res.error };
  });
}

export function queueAtomicPosSale(orgId: string, payload: AtomicPosSalePayload, label: string) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'complete_pos_sale',
    label,
    entityId: payload.saleId,
    payload: payload as unknown as Record<string, unknown>,
  });
}

export function queueDeliverSaleOrder(
  orgId: string,
  params: { saleId: string; delivered: boolean; userName: string },
  label: string
) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'deliver_sale_order',
    label,
    entityId: params.saleId,
    payload: params as unknown as Record<string, unknown>,
  });
}

export function queueAtomicStockDelta(
  orgId: string,
  params: {
    branchName: string;
    items: { productId: string; delta: number }[];
    reference: string;
    referenceType: string;
    userName: string;
  },
  label: string
) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'adjust_stock',
    label,
    payload: params as unknown as Record<string, unknown>,
  });
}

export function queueAtomicCashCut(orgId: string, cut: CashCut) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'create_cash_cut',
    label: `Corte de caja (${cut.branch} · ${cut.register})`,
    entityId: cut.id,
    payload: { cut },
  });
}

export function queueAtomicEmitInvoice(orgId: string, invoice: InvoiceRecord) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'emit_invoice',
    label: `Factura ${invoice.folio} (${invoice.customerName})`,
    entityId: invoice.id,
    payload: { invoice },
  });
}

export function queueAtomicSalePayment(
  orgId: string,
  params: {
    saleId: string;
    amount: number;
    method: string;
    registerName: string;
    userName: string;
    fromPortal?: boolean;
    proofFileName?: string;
  },
  label: string
) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'register_sale_payment',
    label,
    entityId: params.saleId,
    payload: params as unknown as Record<string, unknown>,
  });
}

export function queueOrgConfigPatch(
  orgId: string,
  column: string,
  patch: Record<string, unknown>,
  label: string
) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'org_config_patch',
    label,
    entityId: `${orgId}:${column}`,
    payload: { column, patch },
  });
}

export function queueOrgPatch(
  orgId: string,
  patch: Record<string, unknown>,
  label: string
) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'org_patch',
    label,
    entityId: `${orgId}:general`,
    payload: { patch },
  });
}

export async function syncPriceListQuantityTiers(
  orgId: string,
  priceListId: string,
  productId: string,
  tiers: { id: string; minQty: number; unitPrice: number }[],
  fallbackPrice?: number
): Promise<SyncResult> {
  if (!supabase || !isUuid(priceListId) || !isUuid(productId)) return { ok: true };
  // Preservar el precio existente para nunca insertar price = 0 accidentalmente
  const { data: existing } = await supabase
    .from('product_prices')
    .select('price')
    .eq('product_id', productId)
    .eq('price_list_id', priceListId)
    .maybeSingle();
  const safePrice =
    typeof existing?.price === 'number'
      ? existing.price
      : typeof fallbackPrice === 'number'
        ? fallbackPrice
        : tiers[0]?.unitPrice ?? 0;

  const { error } = await supabase.from('product_prices').upsert(
    {
      organization_id: orgId,
      product_id: productId,
      price_list_id: priceListId,
      price: safePrice,
      quantity_tiers: tiers,
    },
    { onConflict: 'product_id,price_list_id' }
  );
  if (error) {
    console.error('[PuntualPOS] Error guardando precios por volumen:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export function queueProductUpsert(
  orgId: string,
  product: InventoryProduct,
  includeInitialStock = false,
  syncStockQuantities = false
) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'product_upsert',
    label: includeInitialStock ? `Nuevo producto: ${product.name}` : `Producto: ${product.name}`,
    entityId: product.id,
    payload: { product, includeInitialStock, syncStockQuantities },
  });
}

export function queueCustomerUpsert(orgId: string, customer: Customer) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'customer_upsert',
    label: `Cliente: ${customer.firstName} ${customer.lastName}`.trim(),
    entityId: customer.id,
    payload: { customer },
  });
}

export function queueSaleUpdate(orgId: string, sale: SaleRecord) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'sale_update',
    label: `Actualización Venta #${sale.number}`,
    entityId: sale.id,
    payload: { sale },
  });
}

export function queueQuoteUpsert(orgId: string, quote: QuoteRecord) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'quote_upsert',
    label: `Cotización #${quote.number}`,
    entityId: quote.id,
    payload: { quote },
  });
}

export function queueCashMovementInsert(orgId: string, movement: MoneyMovement) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'cash_movement_insert',
    label: `${movement.type === 'entrada' ? 'Ingreso' : 'Retiro'}: ${movement.concept}`,
    entityId: movement.id,
    payload: { movement },
  });
}

export function queuePromotionUpsert(orgId: string, promotion: Promotion) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'promotion_upsert',
    label: `Promoción: ${promotion.title}`,
    entityId: promotion.id,
    payload: { promotion },
  });
}

export function queueSupplierUpsert(orgId: string, supplier: Supplier) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'supplier_upsert',
    label: `Proveedor: ${supplier.name}`,
    entityId: supplier.id,
    payload: { supplier },
  });
}

export function queuePurchaseUpsert(orgId: string, purchase: PurchaseOrExpense) {
  ensureSyncExecutorsRegistered();
  return enqueueMutation({
    orgId,
    operation: 'purchase_upsert',
    label: `${purchase.kind === 'compra' ? 'Compra' : 'Gasto'} ${purchase.code}`,
    entityId: purchase.id,
    payload: { purchase },
  });
}

/* ------------------------------------------------------------------ */
/* 5. CANCELACIÓN / DEVOLUCIÓN SEGURA, PAGINACIÓN Y EQUIPO REAL        */
/* ------------------------------------------------------------------ */

export async function rpcCancelOrReturnSale(
  orgId: string,
  params: {
    saleId: string;
    mode: 'delete' | 'return';
    userName: string;
    reason?: string;
    idempotencyKey?: string;
  }
): Promise<SyncResult> {
  if (!supabase || !isUuid(params.saleId)) return { ok: true };
  const { error } = await supabase.rpc('rpc_cancel_or_return_sale', {
    p_org_id: orgId,
    p_sale_id: params.saleId,
    p_mode: params.mode,
    p_user_name: params.userName,
    p_reason: params.reason ?? null,
    p_idempotency_key: params.idempotencyKey ?? newUuid(),
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function') && params.mode === 'delete') {
      return syncSaleDelete(orgId, params.saleId);
    }
    const cleanMsg = error.message
      .replace(/^SALE_HAS_ACTIVE_INVOICE:/i, '')
      .replace(/^SALE_IN_CLOSED_CUT:/i, '');
    return { ok: false, error: cleanMsg };
  }
  return { ok: true };
}

export async function fetchMoreSalesPage(
  orgId: string,
  offset: number,
  limit = 100
): Promise<{ sales: SaleRecord[]; hasMore: boolean }> {
  if (!supabase) return { sales: [], hasMore: false };
  const [{ data: branchesData }, { data: salesData, error }] = await Promise.all([
    supabase.from('branches').select('id, name').eq('organization_id', orgId),
    supabase
      .from('sales')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit),
  ]);
  if (error || !salesData || salesData.length === 0) {
    return { sales: [], hasMore: false };
  }
  const hasMore = salesData.length > limit;
  const pageRows = hasMore ? salesData.slice(0, limit) : salesData;
  const saleIds = pageRows.map((s) => s.id);
  const [{ data: saleItemsData }, { data: salePaymentsData }] = await Promise.all([
    supabase.from('sale_items').select('*').in('sale_id', saleIds),
    supabase.from('sale_payments').select('*').in('sale_id', saleIds),
  ]);

  const brNameById = new Map<string, string>();
  for (const b of branchesData ?? []) brNameById.set(b.id, b.name);
  const defaultBranchName = ((branchesData ?? [])[0]?.name ?? 'Sucursal Centro') as BranchName;

  const mapped: SaleRecord[] = pageRows.map((s) => ({
    id: s.id,
    number: s.number,
    folio: s.folio || undefined,
    branch: (brNameById.get(s.branch_id) ?? defaultBranchName) as BranchName,
    date: s.created_at,
    dueDate: s.due_date || undefined,
    customerId: s.customer_id || undefined,
    customerName: s.customer_name || 'Público en General',
    paymentStatus: s.payment_status,
    deliveryStatus: s.delivery_status,
    deliveryMethod: s.delivery_method || 'retiro',
    deliveryAddress: s.delivery_address || undefined,
    channel: s.channel,
    cashier: s.cashier_name || '',
    seller: s.seller_name || undefined,
    paymentMethod: s.payment_method || 'Efectivo',
    items: (saleItemsData ?? [])
      .filter((it) => it.sale_id === s.id)
      .map((it) => ({
        productId: it.product_id || it.id,
        productName: it.product_name,
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.unit_price) || 0,
        unitCost: Number(it.unit_cost) || 0,
      })),
    subtotal: Number(s.subtotal) || 0,
    discount: Number(s.discount) || 0,
    total: Number(s.total) || 0,
    paidAmount: Number(s.paid_amount) || 0,
    payments: (salePaymentsData ?? [])
      .filter((p) => p.sale_id === s.id)
      .map((p) => ({
        id: p.id,
        date: p.paid_at,
        amount: Number(p.amount) || 0,
        method: p.method,
        register: p.register_name || 'Caja Principal',
        proofFileName: p.proof_file_name || undefined,
        fromPortal: Boolean(p.from_portal),
      })),
    invoiceId: s.invoice_id || undefined,
    notes: s.notes || undefined,
    history: Array.isArray(s.history) ? s.history : undefined,
  }));

  return { sales: mapped, hasMore };
}

export async function rpcGetOrgMembersSafe(orgId: string): Promise<{
  data: Record<string, any>[] | null;
  error: { message: string } | null;
}> {
  if (!supabase) return { data: null, error: null };
  const { data, error } = await supabase.rpc('rpc_get_org_members_safe', { p_org_id: orgId });
  if (!error && Array.isArray(data)) {
    return { data: data as Record<string, any>[], error: null };
  }
  // Fallback sin pin_hash si la RPC aún no ha sido aplicada
  const fallback = await supabase
    .from('organization_members')
    .select(
      'id, user_id, role, permissions, is_seller, active, created_at, is_pin_master, max_discount_percent, assigned_branch_ids, assigned_register_ids, profiles(first_name, last_name, email, phone)'
    )
    .eq('organization_id', orgId)
    .eq('active', true);
  if (fallback.error && fallback.error.message?.toLowerCase().includes('column')) {
    const legacy = await supabase
      .from('organization_members')
      .select('id, user_id, role, permissions, is_seller, active, created_at, profiles(first_name, last_name, email, phone)')
      .eq('organization_id', orgId)
      .eq('active', true);
    return { data: (legacy.data as Record<string, any>[] | null) ?? null, error: legacy.error };
  }
  return { data: (fallback.data as Record<string, any>[] | null) ?? null, error: fallback.error };
}

export async function syncOrgMemberUpdate(
  orgId: string,
  userId: string,
  patch: {
    role?: 'propietario' | 'administrador' | 'limitado';
    permissions?: string[];
    isSeller?: boolean;
    active?: boolean;
    assignedBranchIds?: string[];
    assignedRegisterIds?: string[];
  }
): Promise<SyncResult> {
  if (!supabase || !isUuid(userId)) return { ok: true };

  // 1. Intentar RPC segura con soporte completo de sucursales/cajas asignadas
  const rpcRes = await supabase.rpc('rpc_update_org_member_access', {
    p_org_id: orgId,
    p_user_id: userId,
    p_role: patch.role ?? null,
    p_permissions: patch.permissions ?? null,
    p_is_seller: patch.isSeller ?? null,
    p_active: patch.active ?? null,
    p_assigned_branch_ids: patch.assignedBranchIds ?? null,
    p_assigned_register_ids: patch.assignedRegisterIds ?? null,
  });
  if (!rpcRes.error) return { ok: true };
  if (!rpcRes.error.message?.toLowerCase().includes('could not find the function')) {
    console.error('[PuntualPOS] Error en rpc_update_org_member_access:', rpcRes.error);
    return { ok: false, error: rpcRes.error.message };
  }

  // 2. Fallback directo si la RPC aún no está desplegada
  const updatePayload: Record<string, unknown> = {};
  if (patch.role !== undefined) updatePayload.role = patch.role;
  if (patch.permissions !== undefined) updatePayload.permissions = patch.permissions;
  if (patch.isSeller !== undefined) updatePayload.is_seller = patch.isSeller;
  if (patch.active !== undefined) updatePayload.active = patch.active;
  if (patch.assignedBranchIds !== undefined) updatePayload.assigned_branch_ids = patch.assignedBranchIds;
  if (patch.assignedRegisterIds !== undefined) updatePayload.assigned_register_ids = patch.assignedRegisterIds;

  const { error } = await supabase
    .from('organization_members')
    .update(updatePayload)
    .eq('organization_id', orgId)
    .eq('user_id', userId);
  if (error) {
    console.error('[PuntualPOS] Error actualizando miembro del equipo en Supabase:', error);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function inviteOrgMemberViaEdge(
  orgId: string,
  payload: {
    email: string;
    firstName: string;
    lastName?: string;
    phone?: string;
    role: 'administrador' | 'limitado';
    permissions: string[];
    isSeller: boolean;
  }
): Promise<{ ok: boolean; userId?: string; invited?: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  const { data, error } = await supabase.functions.invoke('invite-member', {
    body: {
      organizationId: orgId,
      ...payload,
      redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/app` : undefined,
    },
  });
  if (error) {
    console.warn('[PuntualPOS] Edge Function invite-member no disponible o falló:', error.message);
    return { ok: false, error: error.message };
  }
  if (!data?.ok) {
    return { ok: false, error: data?.error || 'No se pudo invitar al miembro.' };
  }
  return { ok: true, userId: data.userId, invited: Boolean(data.invited) };
}

/* ------------------------------------------------------------------ */
/* 6. TURNOS FORMALES DE CAJA (APERTURA / CIERRE POR CAJERO)           */
/* ------------------------------------------------------------------ */

export interface CashShiftRecord {
  id: string;
  branch: BranchName;
  registerName: string;
  status: 'open' | 'closed';
  openedByUserId?: string;
  openedByName: string;
  openingCash: number;
  openingNotes?: string;
  openedAt: string;
  closedByName?: string;
  closingCash?: number;
  expectedCash?: number;
  differenceTotal?: number;
  closingNotes?: string;
  cashCutId?: string;
  closedAt?: string;
  deviceId?: string;
  deviceLabel?: string;
  lastSeenAt?: string;
  forcedClosed?: boolean;
  forcedByName?: string;
  conflictStatus?: 'none' | 'offline_conflict' | 'resolved';
}

export async function fetchCashShifts(orgId: string): Promise<CashShiftRecord[]> {
  if (!supabase) return [];
  const [{ data: branchesData }, { data, error }] = await Promise.all([
    supabase.from('branches').select('id, name').eq('organization_id', orgId),
    supabase
      .from('cash_register_sessions')
      .select('*')
      .eq('organization_id', orgId)
      .order('opened_at', { ascending: false })
      .limit(60),
  ]);
  if (error || !data) return [];
  const brNameById = new Map<string, string>();
  for (const b of branchesData ?? []) brNameById.set(b.id, b.name);
  const defaultBranch = (branchesData ?? [])[0]?.name ?? 'Sucursal Principal';

  return data.map((row) => ({
    id: row.id,
    branch: (brNameById.get(row.branch_id) ?? defaultBranch) as BranchName,
    registerName: row.register_name || 'Caja Principal',
    status: row.status === 'closed' ? 'closed' : 'open',
    openedByUserId: row.opened_by_user_id || undefined,
    openedByName: row.opened_by_name || 'Cajero',
    openingCash: Number(row.opening_cash) || 0,
    openingNotes: row.opening_notes || undefined,
    openedAt: row.opened_at,
    closedByName: row.closed_by_name || undefined,
    closingCash: row.closing_cash != null ? Number(row.closing_cash) : undefined,
    expectedCash: row.expected_cash != null ? Number(row.expected_cash) : undefined,
    differenceTotal: row.difference_total != null ? Number(row.difference_total) : undefined,
    closingNotes: row.closing_notes || undefined,
    cashCutId: row.cash_cut_id || undefined,
    closedAt: row.closed_at || undefined,
    deviceId: row.device_id || undefined,
    deviceLabel: row.device_label || undefined,
    lastSeenAt: row.last_seen_at || undefined,
    forcedClosed: Boolean(row.forced_closed),
    forcedByName: row.forced_by_name || undefined,
    conflictStatus: (row.conflict_status as CashShiftRecord['conflictStatus']) || 'none',
  }));
}

export async function rpcOpenCashShift(
  orgId: string,
  params: {
    sessionId: string;
    branchName: string;
    registerName: string;
    userName: string;
    openingCash: number;
    notes?: string;
    idempotencyKey?: string;
    deviceId?: string;
    deviceLabel?: string;
    masterOverrideBy?: string;
  }
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, params.branchName);
  if (!branchId) return { ok: false, error: 'Sucursal no encontrada.' };
  const { error } = await supabase.rpc('rpc_open_cash_shift', {
    p_org_id: orgId,
    p_branch_id: branchId,
    p_register_name: params.registerName || 'Caja Principal',
    p_user_name: params.userName,
    p_opening_cash: params.openingCash,
    p_notes: params.notes ?? null,
    p_idempotency_key: params.idempotencyKey ?? newUuid(),
    p_session_id: isUuid(params.sessionId) ? params.sessionId : null,
    p_device_id: params.deviceId ?? null,
    p_device_label: params.deviceLabel ?? null,
    p_master_override_by: params.masterOverrideBy ?? null,
  });
  if (error) {
    // Fallback si la migración cash_security_upgrade.sql aún no se ejecuta (firma antigua de 8 params)
    if (error.message?.toLowerCase().includes('could not find the function')) {
      const legacy = await supabase.rpc('rpc_open_cash_shift', {
        p_org_id: orgId,
        p_branch_id: branchId,
        p_register_name: params.registerName || 'Caja Principal',
        p_user_name: params.userName,
        p_opening_cash: params.openingCash,
        p_notes: params.notes ?? null,
        p_idempotency_key: params.idempotencyKey ?? newUuid(),
        p_session_id: isUuid(params.sessionId) ? params.sessionId : null,
      });
      if (legacy.error) {
        if (legacy.error.message?.toLowerCase().includes('could not find the function')) {
          return { ok: true };
        }
        return {
          ok: false,
          error: legacy.error.message.replace(/^(SHIFT_ALREADY_OPEN|USER_ALREADY_HAS_OPEN_SHIFT|OPENING_CASH_REQUIRED):/i, ''),
        };
      }
      return { ok: true };
    }
    return {
      ok: false,
      error: error.message.replace(/^(SHIFT_ALREADY_OPEN|USER_ALREADY_HAS_OPEN_SHIFT|OPENING_CASH_REQUIRED):/i, ''),
    };
  }
  return { ok: true };
}

export async function rpcHeartbeatCashShift(
  orgId: string,
  sessionId: string,
  deviceId?: string
): Promise<void> {
  if (!supabase || !isUuid(sessionId)) return;
  try {
    await supabase.rpc('rpc_heartbeat_cash_shift', {
      p_org_id: orgId,
      p_session_id: sessionId,
      p_device_id: deviceId ?? null,
    });
  } catch {
    // silencioso si aún no está la migración o está offline
  }
}

export async function rpcForceCloseCashShift(
  orgId: string,
  params: { sessionId: string; actorName: string; reason: string }
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const { data, error } = await supabase.rpc('rpc_force_close_cash_shift', {
    p_org_id: orgId,
    p_session_id: params.sessionId,
    p_actor_name: params.actorName,
    p_reason: params.reason,
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      return { ok: true };
    }
    return { ok: false, error: error.message };
  }
  if (data && typeof data === 'object' && 'ok' in data && !(data as { ok: boolean }).ok) {
    return { ok: false, error: (data as { error?: string }).error || 'No se pudo cerrar el turno.' };
  }
  return { ok: true };
}

export async function rpcCloseCashShift(
  orgId: string,
  params: {
    branchName: string;
    registerName: string;
    userName: string;
    closingCash: number;
    expectedCash: number;
    differenceTotal: number;
    notes?: string;
    cashCutId?: string;
    idempotencyKey?: string;
  }
): Promise<SyncResult> {
  if (!supabase) return { ok: true };
  const branchId = await resolveBranchId(orgId, params.branchName);
  if (!branchId) return { ok: true };
  const { error } = await supabase.rpc('rpc_close_cash_shift', {
    p_org_id: orgId,
    p_branch_id: branchId,
    p_register_name: params.registerName || 'Caja Principal',
    p_user_name: params.userName,
    p_closing_cash: params.closingCash,
    p_expected_cash: params.expectedCash,
    p_difference_total: params.differenceTotal,
    p_notes: params.notes ?? null,
    p_cash_cut_id: isUuid(params.cashCutId) ? params.cashCutId : null,
    p_idempotency_key: params.idempotencyKey ?? newUuid(),
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      return { ok: true };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* 7. PIN DE SEGURIDAD, PIN MASTER Y BITÁCORA DE AUDITORÍA             */
/* ------------------------------------------------------------------ */

export async function rpcSetMemberPin(
  orgId: string,
  params: {
    memberId: string;
    pinHash: string | null;
    isPinMaster?: boolean;
    maxDiscountPercent?: number | null;
  }
): Promise<SyncResult> {
  if (!supabase || !isUuid(params.memberId)) return { ok: true };
  const { error } = await supabase.rpc('rpc_set_member_pin', {
    p_org_id: orgId,
    p_member_id: params.memberId,
    p_pin_hash: params.pinHash,
    p_is_pin_master: params.isPinMaster ?? null,
    p_max_discount_percent: params.maxDiscountPercent ?? null,
  });
  if (error) {
    if (error.message?.toLowerCase().includes('could not find the function')) {
      return { ok: true };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export interface PinVerifyResponse {
  ok: boolean;
  locked?: boolean;
  lockedUntil?: string;
  remainingAttempts?: number;
  authorizedByUserId?: string;
  authorizedByName?: string;
  isMasterOverride?: boolean;
  error?: string;
  fallbackLocal?: boolean;
}

export async function rpcVerifySecurityPin(
  orgId: string,
  params: {
    pinHash: string;
    mode: 'unlock' | 'master';
    maxAttempts?: number;
    lockoutMinutes?: number;
  }
): Promise<PinVerifyResponse> {
  if (!supabase) return { ok: false, fallbackLocal: true };
  try {
    const { data, error } = await supabase.rpc('rpc_verify_security_pin', {
      p_org_id: orgId,
      p_pin_hash: params.pinHash,
      p_mode: params.mode,
      p_max_attempts: params.maxAttempts ?? 10,
      p_lockout_minutes: params.lockoutMinutes ?? 10,
    });
    if (error) {
      if (
        error.message?.toLowerCase().includes('could not find the function') ||
        error.message?.toLowerCase().includes('fetch') ||
        error.message?.toLowerCase().includes('network')
      ) {
        return { ok: false, fallbackLocal: true };
      }
      return { ok: false, error: error.message };
    }
    if (data && typeof data === 'object') {
      return data as PinVerifyResponse;
    }
    return { ok: false, fallbackLocal: true };
  } catch {
    return { ok: false, fallbackLocal: true };
  }
}

export interface SecurityAuditLogRow {
  id: string;
  branchName: string;
  registerName: string;
  shiftId?: string;
  action: string;
  severity: 'info' | 'warning' | 'critical';
  actorName: string;
  authorizedByName?: string;
  reason?: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

export async function fetchSecurityAuditLogs(orgId: string): Promise<SecurityAuditLogRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('security_audit_logs')
    .select('*')
    .eq('organization_id', orgId)
    .order('created_at', { ascending: false })
    .limit(120);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    branchName: row.branch_name || '',
    registerName: row.register_name || 'Caja Principal',
    shiftId: row.shift_id || undefined,
    action: row.action,
    severity: (row.severity as SecurityAuditLogRow['severity']) || 'info',
    actorName: row.actor_name || 'Sistema',
    authorizedByName: row.authorized_by_name || undefined,
    reason: row.reason || undefined,
    details: (row.details as Record<string, unknown>) || undefined,
    createdAt: row.created_at,
  }));
}

export async function syncSecurityAuditLogInsert(
  orgId: string,
  entry: Omit<SecurityAuditLogRow, 'id' | 'createdAt'>
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.from('security_audit_logs').insert({
      organization_id: orgId,
      branch_name: entry.branchName,
      register_name: entry.registerName || 'Caja Principal',
      shift_id: isUuid(entry.shiftId) ? entry.shiftId : null,
      action: entry.action,
      severity: entry.severity,
      actor_name: entry.actorName,
      authorized_by_name: entry.authorizedByName ?? null,
      reason: entry.reason ?? null,
      details: entry.details ?? {},
    });
  } catch {
    // silencioso offline o si tabla aún no existe
  }
}
