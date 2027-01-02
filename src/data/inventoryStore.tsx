import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { industryPosCatalog, industryPosOrder, type IndustryPosPreset } from './industryPosCatalog';
import { useAuth } from './authStore';
import { supabase } from '../lib/supabase';
import {
  fetchInventorySnapshot,
  isUuid,
  newUuid,
  queueAtomicStockDelta,
  queueProductUpsert,
  queuePurchaseUpsert,
  queueSupplierUpsert,
  syncAdjustmentDelete,
  syncAdjustmentUpsert,
  syncBrandDelete,
  syncBrandRename,
  syncBrandUpsert,
  syncCategoryDelete,
  syncCategoryRename,
  syncCategoryUpsert,
  syncManufacturingDelete,
  syncManufacturingUpsert,
  syncOrganizationPatch,
  syncProductDelete,
  syncPurchaseDelete,
  syncPurchasePaymentInsert,
  syncPurchaseUpsert,
  syncTransferDelete,
  syncTransferUpsert,
  syncUnitDelete,
  syncUnitUpsert,
} from '../lib/supabaseSync';
import { getPendingEntityIds, onNetworkReconnect } from '../lib/syncEngine';

export type IndustrySlug = (typeof industryPosOrder)[number];

const INDUSTRY_ACCENTS = [
  'bg-emerald-600',
  'bg-carbon-900',
  'bg-sky-600',
  'bg-amber-500',
  'bg-indigo-600',
  'bg-rose-600',
  'bg-teal-600',
  'bg-orange-600',
];

export function buildInventoryProductsForIndustry(slug: IndustrySlug): InventoryProduct[] {
  const preset: IndustryPosPreset = industryPosCatalog[slug] ?? industryPosCatalog.abarrotes;
  return preset.products.map((item, idx) => {
    const cost = Math.max(1, Math.round(item.price * 0.58 * 100) / 100);
    const wholesale = Math.max(cost + 1, Math.round(item.price * 0.88 * 100) / 100);
    const centroQty = Math.max(2, item.stock);
    const norteQty = Math.max(1, Math.round(item.stock * 0.65));
    const bodegaQty = Math.max(4, Math.round(item.stock * 1.1));
    return {
      id: `${slug}-${item.id}`,
      type: 'producto',
      name: item.name,
      sku: item.sku,
      barcode: `750${String(1000000000 + idx * 13791 + slug.length * 997).slice(0, 10)}`,
      category: item.category,
      brand: preset.shortName,
      unit: item.unit || 'Unidad',
      location: `Pasillo ${(idx % 4) + 1} · Estante ${String.fromCharCode(65 + (idx % 4))}`,
      description: item.meta,
      accent: INDUSTRY_ACCENTS[idx % INDUSTRY_ACCENTS.length],
      imageUrl: item.image,
      sellInPos: true,
      showInCatalog: true,
      requiresPrescription: slug === 'farmacias' && item.tag.toLowerCase().includes('receta'),
      trackStock: true,
      trackLots: slug === 'farmacias' || slug === 'abarrotes' || slug === 'belleza',
      allowManufacturing: slug === 'restaurantes',
      chargeTaxes: true,
      iva: '16',
      ieps: 'none',
      cost,
      costIncludesTax: true,
      priceLists: [
        { id: 'pl-pub', name: 'Público', price: item.price },
        { id: 'pl-may', name: 'Mayoreo (6+)', price: wholesale },
      ],
      satKey: '01010101 - Producto comercial',
      stockByBranch: [
        { branch: 'Sucursal Centro', quantity: centroQty, reserved: idx === 0 ? 1 : 0, minStock: Math.max(3, Math.round(centroQty * 0.25)) },
        { branch: 'Sucursal Norte', quantity: norteQty, reserved: 0, minStock: Math.max(2, Math.round(norteQty * 0.25)) },
        { branch: 'Bodega General', quantity: bodegaQty, reserved: 0, minStock: Math.max(5, Math.round(bodegaQty * 0.2)) },
      ],
      createdAt: new Date(Date.now() - (30 - idx) * 86400000).toISOString(),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Catálogos fiscales y unidades (SAT / MX)                            */
/* ------------------------------------------------------------------ */

export const IVA_OPTIONS = [
  { label: 'No aplica', value: 'none', rate: 0 },
  { label: '16%', value: '16', rate: 0.16 },
  { label: '8%', value: '8', rate: 0.08 },
  { label: '0%', value: '0', rate: 0 },
  { label: 'Exento', value: 'exempt', rate: 0 },
] as const;

export type IvaOptionValue = (typeof IVA_OPTIONS)[number]['value'];

export const IEPS_OPTIONS = [
  { label: 'No aplica', value: 'none', rate: 0 },
  { label: '160%', value: '160', rate: 1.6 },
  { label: '53%', value: '53', rate: 0.53 },
  { label: '50%', value: '50', rate: 0.5 },
  { label: '30.4%', value: '30.4', rate: 0.304 },
  { label: '30%', value: '30', rate: 0.3 },
  { label: '26.5%', value: '26.5', rate: 0.265 },
  { label: '25%', value: '25', rate: 0.25 },
  { label: '9%', value: '9', rate: 0.09 },
  { label: '8%', value: '8', rate: 0.08 },
  { label: '7%', value: '7', rate: 0.07 },
  { label: '6%', value: '6', rate: 0.06 },
  { label: '3%', value: '3', rate: 0.03 },
  { label: '0%', value: '0', rate: 0 },
] as const;

export type IepsOptionValue = (typeof IEPS_OPTIONS)[number]['value'];

export const DEFAULT_UNITS = [
  'Unidad',
  'Caja',
  'Bolsa',
  'Metro',
  'Centímetro',
  'Kilogramo',
  'Gramo',
  'Litro',
  'Mililitro',
  'Servicio',
  'Pieza',
  'Metro Cuadrado',
];

export const ADJUSTMENT_REASONS_IN = [
  'Stock inicial',
  'Devolución de cliente',
  'Compra sin factura',
  'Ajuste por conteo',
  'Bonificación de proveedor',
  'Otro',
];

export const ADJUSTMENT_REASONS_OUT = [
  'Merma o caducidad',
  'Producto dañado',
  'Uso interno',
  'Robo o extravío',
  'Devolución a proveedor',
  'Muestra gratis',
  'Otro',
];

export const BRANCHES = ['Sucursal Centro', 'Sucursal Norte', 'Bodega General'] as const;
export type BranchName = string;

export const CURRENT_USER = 'Daniel Duarte';

/* ------------------------------------------------------------------ */
/* Tipos principales                                                   */
/* ------------------------------------------------------------------ */

export type ProductType = 'producto' | 'servicio' | 'kit';

export interface BranchStock {
  branch: BranchName;
  quantity: number;
  reserved: number;
  minStock: number;
}

export interface PriceListEntry {
  id: string;
  name: string;
  price: number; // incluye impuestos
}

export interface ProductVariantOptionDetail {
  sku?: string;
  barcode?: string;
  price?: number;
  stock?: number;
}

export interface ProductVariant {
  id: string;
  attribute: string; // ej. Talla, Color
  values: string[];
  optionDetails?: Record<string, ProductVariantOptionDetail>;
}

export interface ProductLot {
  id: string;
  lotNumber: string;
  expiresAt?: string; // YYYY-MM-DD
  quantity: number;
  branch: BranchName;
  cost?: number;
  notes?: string;
}

export interface RecipeItem {
  productId: string;
  quantity: number;
}

export interface InventoryProduct {
  id: string;
  type: ProductType;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  brand: string;
  unit: string;
  unitSatKey?: string;
  location?: string; // Sector o estante
  description?: string;
  accent: string;
  imageUrl?: string;
  sellInPos: boolean;
  showInCatalog: boolean;
  requiresPrescription: boolean;
  trackStock: boolean;
  trackLots: boolean;
  allowManufacturing: boolean;
  chargeTaxes: boolean;
  iva: IvaOptionValue;
  ieps: IepsOptionValue;
  cost: number; // costo con impuestos (neto)
  costIncludesTax: boolean;
  priceLists: PriceListEntry[];
  satKey?: string;
  stockByBranch: BranchStock[];
  variants?: ProductVariant[];
  lots?: ProductLot[];
  manufacturingRecipe?: RecipeItem[];
  kitItems?: RecipeItem[];
  kitBillingMode?: 'separate' | 'single';
  createdAt: string;
}

export interface StockMovement {
  id: string;
  date: string;
  productId: string;
  productName: string;
  reference: string;
  referenceType: 'venta' | 'compra' | 'traspaso' | 'conteo' | 'entrada' | 'salida' | 'fabricacion' | 'ajuste' | 'devolucion' | 'cancelacion';
  previousStock: number;
  type: 'entrada' | 'salida';
  quantity: number; // positivo para entrada, negativo para salida
  newStock: number;
  branch: BranchName;
  user: string;
}

export interface HistoryEntry {
  id: string;
  date: string;
  user: string;
  branch?: string;
  action: string;
  kind: 'create' | 'send' | 'receive' | 'start' | 'consume' | 'finish' | 'comment' | 'cancel';
}

export interface TransferItem {
  productId: string;
  productName: string;
  sentQty: number;
  receivedQty: number;
}

export interface StockTransfer {
  id: string;
  number: number;
  origin: BranchName;
  destination: BranchName;
  createdAt: string;
  sentAt?: string;
  receivedAt?: string;
  sentBy: string;
  receivedBy?: string;
  status: 'borrador' | 'enviado' | 'recibido';
  items: TransferItem[];
  notes?: string;
  history: HistoryEntry[];
}

export interface AdjustmentItem {
  productId: string;
  productName: string;
  unitPrice: number;
  unitCost: number;
  systemQty: number;
  deltaOrCountedQty: number; // para entrada/salida es la cantidad; para conteo es el recuento físico
}

export interface StockAdjustment {
  id: string;
  number: number;
  kind: 'entrada' | 'salida' | 'conteo';
  date: string;
  branch: BranchName;
  reason: string;
  status: 'borrador' | 'confirmado';
  user: string;
  notes?: string;
  items: AdjustmentItem[];
  history: HistoryEntry[];
}

export interface ManufacturingOrder {
  id: string;
  number: number;
  productId: string;
  productName: string;
  productBarcode: string;
  quantityToProduce: number;
  producedQuantity: number;
  branch: BranchName;
  status: 'no_iniciado' | 'en_proceso' | 'fabricado' | 'cancelado';
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  notes?: string;
  inputs: { productId: string; productName: string; unitQty: number }[];
  history: HistoryEntry[];
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  rfc?: string;
  createdAt: string;
}

export interface PurchaseLineItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  costIncludesTax: boolean;
  discountType: 'percent' | 'amount';
  discountValue: number;
  applyTaxes: boolean;
  iva: IvaOptionValue;
  ieps: IepsOptionValue;
}

export interface PaymentRecord {
  id: string;
  date: string;
  amount: number;
  method: 'Efectivo' | 'Transferencia' | 'Tarjeta' | 'Otro';
  useRegisterCash: boolean;
  note?: string;
}

export interface PurchaseOrExpense {
  id: string;
  code: string; // #C1, #G1
  number: number;
  kind: 'compra' | 'gasto';
  date: string;
  registeredBy: string;
  supplierId?: string;
  supplierName: string;
  branch: BranchName;
  status: 'borrador' | 'pagada' | 'deuda_pendiente';
  dueDate?: string;
  folioFiscal?: string;
  xmlFileName?: string;
  pdfFileName?: string;
  notes?: string;
  // Para gasto:
  concept?: string;
  expenseAmount?: number;
  expenseIncludesTax?: boolean;
  expenseIva?: IvaOptionValue;
  expenseIeps?: IepsOptionValue;
  // Para compra:
  items: PurchaseLineItem[];
  // Totales calculados:
  subtotal: number;
  discountTotal: number;
  ivaTotal: number;
  iepsTotal: number;
  total: number;
  paidAmount: number;
  payments: PaymentRecord[];
}

/* ------------------------------------------------------------------ */
/* Utilidades de cálculo fiscal y formato                              */
/* ------------------------------------------------------------------ */

export function getIvaRate(v: IvaOptionValue): number {
  return IVA_OPTIONS.find((o) => o.value === v)?.rate ?? 0;
}

export function getIepsRate(v: IepsOptionValue): number {
  return IEPS_OPTIONS.find((o) => o.value === v)?.rate ?? 0;
}

export function computeTaxBreakdown(
  grossOrNetAmount: number,
  includesTax: boolean,
  iva: IvaOptionValue,
  ieps: IepsOptionValue
) {
  const ivaR = getIvaRate(iva);
  const iepsR = getIepsRate(ieps);
  const safe = Math.max(0, Number.isFinite(grossOrNetAmount) ? grossOrNetAmount : 0);

  if (includesTax) {
    // Base = Total / (1 + iepsR + ivaR * (1 + iepsR)) -> estándar MX donde IVA grava base + IEPS o aditivo
    // Usamos fórmula aditiva directa si no hay IEPS, o (1 + ivaR + iepsR) para claridad y precisión exacta
    const divisor = 1 + ivaR + iepsR;
    const subtotal = divisor > 0 ? safe / divisor : safe;
    const ivaAmt = subtotal * ivaR;
    const iepsAmt = subtotal * iepsR;
    return {
      subtotal: round2(subtotal),
      ivaAmount: round2(ivaAmt),
      iepsAmount: round2(iepsAmt),
      total: round2(safe),
    };
  } else {
    const subtotal = safe;
    const ivaAmt = subtotal * ivaR;
    const iepsAmt = subtotal * iepsR;
    return {
      subtotal: round2(subtotal),
      ivaAmount: round2(ivaAmt),
      iepsAmount: round2(iepsAmt),
      total: round2(subtotal + ivaAmt + iepsAmt),
    };
  }
}

export function computePurchaseLineTotals(item: PurchaseLineItem) {
  const ivaR = item.applyTaxes ? getIvaRate(item.iva) : 0;
  const iepsR = item.applyTaxes ? getIepsRate(item.ieps) : 0;
  const unitBase = item.costIncludesTax
    ? item.unitCost / (1 + ivaR + iepsR)
    : item.unitCost;

  const grossLineBase = unitBase * item.quantity;
  const discount =
    item.discountType === 'percent'
      ? grossLineBase * (Math.min(100, Math.max(0, item.discountValue)) / 100)
      : Math.min(grossLineBase, Math.max(0, item.discountValue));

  const subtotal = Math.max(0, grossLineBase - discount);
  const ivaAmount = subtotal * ivaR;
  const iepsAmount = subtotal * iepsR;
  const total = subtotal + ivaAmount + iepsAmount;

  return {
    unitBase: round2(unitBase),
    subtotal: round2(subtotal),
    discount: round2(discount),
    ivaAmount: round2(ivaAmount),
    iepsAmount: round2(iepsAmount),
    total: round2(total),
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatMXN(n: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

export function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const time = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return `Hoy a las ${time}`;
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const isYest =
      d.getDate() === yest.getDate() &&
      d.getMonth() === yest.getMonth() &&
      d.getFullYear() === yest.getFullYear();
    if (isYest) return `Ayer a las ${time}`;
    return d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + time;
  } catch {
    return iso;
  }
}

export function getProductTotalStock(p: InventoryProduct, branchFilter?: BranchName | 'all'): number {
  if (!p.trackStock || p.type === 'servicio') return 0;
  if (branchFilter && branchFilter !== 'all') {
    return p.stockByBranch.find((b) => b.branch === branchFilter)?.quantity ?? 0;
  }
  return p.stockByBranch.reduce((acc, b) => acc + b.quantity, 0);
}

export function getProductReservedStock(p: InventoryProduct, branchFilter?: BranchName | 'all'): number {
  if (branchFilter && branchFilter !== 'all') {
    return p.stockByBranch.find((b) => b.branch === branchFilter)?.reserved ?? 0;
  }
  return p.stockByBranch.reduce((acc, b) => acc + b.reserved, 0);
}

export function getProductAvailableStock(
  p: InventoryProduct,
  branchFilter?: BranchName | 'all',
  allProducts?: InventoryProduct[]
): number {
  if (p.type === 'servicio') return 999;
  if (p.type === 'kit') {
    if (!p.kitItems || p.kitItems.length === 0 || !allProducts) return 999;
    let minAvailable = Infinity;
    for (const ki of p.kitItems) {
      const comp = allProducts.find((c) => c.id === ki.productId);
      if (!comp || !comp.trackStock || comp.type === 'servicio') continue;
      const compAvail = getProductAvailableStock(comp, branchFilter);
      const maxKits = Math.floor(Math.max(0, compAvail) / Math.max(0.001, ki.quantity));
      minAvailable = Math.min(minAvailable, maxKits);
    }
    return Number.isFinite(minAvailable) ? minAvailable : 999;
  }
  if (!p.trackStock) return 999;
  const total = getProductTotalStock(p, branchFilter);
  const reserved = getProductReservedStock(p, branchFilter);
  return Math.max(0, round2(total - reserved));
}

export function getProductMinStock(p: InventoryProduct, branchFilter?: BranchName | 'all'): number {
  if (branchFilter && branchFilter !== 'all') {
    return p.stockByBranch.find((b) => b.branch === branchFilter)?.minStock ?? 0;
  }
  return p.stockByBranch.reduce((acc, b) => acc + b.minStock, 0);
}

export function getProductPublicPrice(p: InventoryProduct): number {
  return p.priceLists[0]?.price ?? 0;
}

export function computeMarginAndProfit(
  price: number,
  cost: number,
  taxOpts?: {
    costIncludesTax?: boolean;
    chargeTaxes?: boolean;
    iva?: IvaOptionValue;
    ieps?: IepsOptionValue;
  }
) {
  let effectiveCost = cost;
  if (taxOpts && taxOpts.costIncludesTax === false && taxOpts.chargeTaxes !== false) {
    const ivaRate = getIvaRate(taxOpts.iva ?? '16');
    const iepsRate = getIepsRate(taxOpts.ieps ?? 'none');
    effectiveCost = round2(cost * (1 + iepsRate) * (1 + ivaRate));
  }
  const profit = round2(price - effectiveCost);
  const margin = price > 0 ? Math.round((profit / price) * 100) : 0;
  return { profit, margin, effectiveCost };
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (c: string | number) => {
    const s = String(c ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function openPrintableDocument(title: string, htmlBody: string, businessNameOverride?: string) {
  const w = window.open('', '_blank', 'width=860,height=720');
  if (!w) return;
  const bizName =
    businessNameOverride ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('puntual_business_name') : null) ||
    'Mi Negocio';
  w.document.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${title} — ${bizName}</title>
  <style>
    * { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, sans-serif; }
    body { margin: 28px; color: #121214; font-size: 13px; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #121214; padding-bottom: 14px; margin-bottom: 18px; }
    .brand { font-weight: 800; font-size: 18px; letter-spacing: -0.02em; }
    .muted { color: #71716c; font-size: 11.5px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; }
    th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #52524e; border-bottom: 1px solid #e2e2df; padding: 8px 6px; }
    td { padding: 8px 6px; border-bottom: 1px solid #efefed; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .totals { max-width: 280px; margin-left: auto; margin-top: 12px; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .totals .grand { font-weight: 800; font-size: 15px; border-top: 1.5px solid #121214; padding-top: 8px; margin-top: 6px; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 700; background: #ecfdf5; color: #047857; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <div class="brand">${bizName}</div>
      <div class="muted">${title}</div>
    </div>
    <div style="text-align:right">
      <div class="muted">Generado el ${new Date().toLocaleString('es-MX')}</div>
      <button class="no-print" onclick="window.print()" style="margin-top:8px;padding:6px 12px;border-radius:8px;border:none;background:#121214;color:#fff;font-weight:600;cursor:pointer">Imprimir / Guardar PDF</button>
    </div>
  </div>
  ${htmlBody}
</body>
</html>`);
  w.document.close();
}

export function openThermalTicketDocument(
  title: string,
  ticketBodyHtml: string,
  options?: { paperWidthMm?: 58 | 80; autoPrint?: boolean }
) {
  const widthMm = options?.paperWidthMm ?? 80;
  const w = window.open('', '_blank', 'width=440,height=760');
  if (!w) return;
  w.document.write(`<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style id="ticket-page-style">
    @page { size: ${widthMm}mm auto; margin: 0; }
  </style>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #18181b;
      color: #09090b;
      font-family: 'Courier New', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      -webkit-font-smoothing: antialiased;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      background: #09090b;
      color: #fff;
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      border-bottom: 1px solid rgba(255,255,255,0.12);
      font-family: Inter, system-ui, -apple-system, sans-serif;
    }
    .toolbar-group { display: flex; align-items: center; gap: 6px; }
    .btn {
      border: 1px solid rgba(255,255,255,0.2);
      background: rgba(255,255,255,0.08);
      color: #fff;
      border-radius: 8px;
      padding: 6px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn.active { background: #10b981; border-color: #10b981; color: #052e16; }
    .btn-print {
      border: none;
      background: #10b981;
      color: #052e16;
      border-radius: 8px;
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .stage {
      display: flex;
      justify-content: center;
      padding: 20px 12px 36px;
    }
    .paper {
      width: ${widthMm}mm;
      background: #ffffff;
      color: #000000;
      padding: 4mm 3.5mm 6mm;
      box-shadow: 0 20px 45px rgba(0,0,0,0.45);
      border-radius: 2px;
      font-size: 11.5px;
      line-height: 1.35;
    }
    .paper.w58 { width: 58mm; font-size: 10px; padding: 3mm 2.5mm 5mm; }
    .t-center { text-align: center; }
    .t-right { text-align: right; }
    .t-bold { font-weight: 700; }
    .t-sep { border: none; border-top: 1px dashed #18181b; margin: 6px 0; }
    .t-sep-double { border: none; border-top: 2px solid #09090b; margin: 6px 0; }
    .t-row { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    .t-item { margin: 4px 0; }
    .t-item-name { font-weight: 700; word-break: break-word; }
    .t-item-sub { display: flex; justify-content: space-between; font-size: 0.92em; color: #27272a; }
    .t-total { font-size: 1.25em; font-weight: 800; margin-top: 3px; }
    .t-reprint {
      text-align: center;
      font-weight: 800;
      font-size: 10.5px;
      letter-spacing: 0.08em;
      border: 1.5px dashed #09090b;
      padding: 3px 6px;
      margin-bottom: 6px;
    }
    .t-cut {
      text-align: center;
      font-size: 10px;
      letter-spacing: 0.06em;
      margin: 12px 0;
      padding: 4px 0;
      border-top: 1px dashed #71717a;
      border-bottom: 1px dashed #71717a;
    }
    @media print {
      html, body { background: #fff !important; }
      .toolbar { display: none !important; }
      .stage { padding: 0 !important; display: block !important; }
      .paper { box-shadow: none !important; margin: 0 !important; border-radius: 0 !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-group">
      <button type="button" id="btn80" class="btn ${widthMm === 80 ? 'active' : ''}" onclick="setW(80)">80mm</button>
      <button type="button" id="btn58" class="btn ${widthMm === 58 ? 'active' : ''}" onclick="setW(58)">58mm</button>
    </div>
    <button type="button" class="btn-print" onclick="window.print()">Imprimir Ticket</button>
  </div>
  <div class="stage">
    <div id="paper" class="paper ${widthMm === 58 ? 'w58' : ''}">
      ${ticketBodyHtml}
    </div>
  </div>
  <script>
    function setW(mm) {
      var p = document.getElementById('paper');
      var st = document.getElementById('ticket-page-style');
      if (st) st.textContent = '@page { size: ' + mm + 'mm auto; margin: 0; }';
      if (p) { p.className = mm === 58 ? 'paper w58' : 'paper'; p.style.width = mm + 'mm'; }
      document.getElementById('btn80').className = mm === 80 ? 'btn active' : 'btn';
      document.getElementById('btn58').className = mm === 58 ? 'btn active' : 'btn';
    }
    ${options?.autoPrint ? 'window.onload = function(){ setTimeout(function(){ window.print(); }, 220); };' : ''}
  </script>
</body>
</html>`);
  w.document.close();
}

/* ------------------------------------------------------------------ */
/* Datos iniciales realistas                                           */
/* ------------------------------------------------------------------ */

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 86400 * 1000).toISOString();

export const initialProducts: InventoryProduct[] = [
  {
    id: 'p1',
    type: 'producto',
    name: 'Mayonesa McCormick 390g',
    sku: 'MAY-390',
    barcode: '7501003336101',
    category: 'Aderezos',
    brand: 'McCormick',
    unit: 'Unidad',
    location: 'Pasillo 2 · Estante B',
    description: 'Mayonesa clásica con jugo de limones 390 g.',
    accent: 'bg-amber-500',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: true,
    trackLots: false,
    allowManufacturing: true,
    chargeTaxes: true,
    iva: '16',
    ieps: 'none',
    cost: 20.0,
    costIncludesTax: true,
    priceLists: [
      { id: 'pl-pub', name: 'Público', price: 42.5 },
      { id: 'pl-may', name: 'Mayoreo (6+)', price: 38.0 },
    ],
    satKey: '50171830 - Mayonesa',
    stockByBranch: [
      { branch: 'Sucursal Centro', quantity: 95, reserved: 1, minStock: 20 },
      { branch: 'Sucursal Norte', quantity: 65, reserved: 0, minStock: 15 },
      { branch: 'Bodega General', quantity: 40, reserved: 0, minStock: 25 },
    ],
    manufacturingRecipe: [
      { productId: 'p4', quantity: 1 },
      { productId: 'p2', quantity: 2 },
    ],
    createdAt: daysAgo(30),
  },
  {
    id: 'p2',
    type: 'producto',
    name: 'Nescafé Clásico 200g',
    sku: 'NES-200',
    barcode: '7501058617705',
    category: 'Almacén',
    brand: 'Nestlé',
    unit: 'Unidad',
    location: 'Pasillo 1 · Estante A',
    description: 'Café soluble 100% puro frasco 200 g.',
    accent: 'bg-carbon-900',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: true,
    trackLots: false,
    allowManufacturing: false,
    chargeTaxes: true,
    iva: '16',
    ieps: 'none',
    cost: 74.5,
    costIncludesTax: true,
    priceLists: [{ id: 'pl-pub', name: 'Público', price: 108.9 }],
    satKey: '50201706 - Café instantáneo',
    stockByBranch: [
      { branch: 'Sucursal Centro', quantity: 58, reserved: 0, minStock: 15 },
      { branch: 'Sucursal Norte', quantity: 35, reserved: 0, minStock: 10 },
      { branch: 'Bodega General', quantity: 24, reserved: 0, minStock: 20 },
    ],
    createdAt: daysAgo(28),
  },
  {
    id: 'p3',
    type: 'producto',
    name: 'Pan Blanco Bimbo Grande 680g',
    sku: 'PAN-680',
    barcode: '7501000111209',
    category: 'Panadería',
    brand: 'Bimbo',
    unit: 'Unidad',
    location: 'Exhibidor Panadería',
    description: 'Pan de caja blanco grande.',
    accent: 'bg-sky-600',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: true,
    trackLots: true,
    allowManufacturing: false,
    chargeTaxes: true,
    iva: '0',
    ieps: 'none',
    cost: 34.0,
    costIncludesTax: true,
    priceLists: [{ id: 'pl-pub', name: 'Público', price: 49.0 }],
    satKey: '50181900 - Pan fresco',
    stockByBranch: [
      { branch: 'Sucursal Centro', quantity: 8, reserved: 0, minStock: 15 },
      { branch: 'Sucursal Norte', quantity: 14, reserved: 0, minStock: 10 },
      { branch: 'Bodega General', quantity: 0, reserved: 0, minStock: 10 },
    ],
    createdAt: daysAgo(25),
  },
  {
    id: 'p4',
    type: 'producto',
    name: 'Zucaritas sabor Chocolate 540g',
    sku: 'ZUC-540',
    barcode: '7501008023624',
    category: 'Cereales',
    brand: "Kellogg's",
    unit: 'Caja',
    location: 'Pasillo 3 · Estante C',
    description: 'Hojuelas de maíz azucaradas sabor chocolate.',
    accent: 'bg-orange-600',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: true,
    trackLots: false,
    allowManufacturing: false,
    chargeTaxes: true,
    iva: '16',
    ieps: '8',
    cost: 82.0,
    costIncludesTax: true,
    priceLists: [{ id: 'pl-pub', name: 'Público', price: 124.9 }],
    satKey: '50221201 - Cereales procesados',
    stockByBranch: [
      { branch: 'Sucursal Centro', quantity: 148, reserved: 0, minStock: 20 },
      { branch: 'Sucursal Norte', quantity: 90, reserved: 0, minStock: 15 },
      { branch: 'Bodega General', quantity: 60, reserved: 0, minStock: 25 },
    ],
    createdAt: daysAgo(22),
  },
  {
    id: 'p5',
    type: 'producto',
    name: 'Leche Entera Lala 1 Litro',
    sku: 'LEC-100',
    barcode: '7501020512205',
    category: 'Lácteos',
    brand: 'Lala',
    unit: 'Litro',
    location: 'Refrigerador 1',
    accent: 'bg-blue-600',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: true,
    trackLots: true,
    allowManufacturing: false,
    chargeTaxes: false,
    iva: '0',
    ieps: 'none',
    cost: 21.5,
    costIncludesTax: true,
    priceLists: [{ id: 'pl-pub', name: 'Público', price: 29.5 }],
    satKey: '50131701 - Leche líquida',
    stockByBranch: [
      { branch: 'Sucursal Centro', quantity: 4, reserved: 0, minStock: 12 },
      { branch: 'Sucursal Norte', quantity: 18, reserved: 0, minStock: 12 },
      { branch: 'Bodega General', quantity: 20, reserved: 0, minStock: 20 },
    ],
    createdAt: daysAgo(18),
  },
  {
    id: 'p6',
    type: 'servicio',
    name: 'Envío Express Local',
    sku: 'SRV-ENV',
    barcode: '',
    category: 'Servicios',
    brand: 'Puntual',
    unit: 'Servicio',
    description: 'Entrega a domicilio en menos de 45 minutos dentro de la zona.',
    accent: 'bg-emerald-600',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: false,
    trackLots: false,
    allowManufacturing: false,
    chargeTaxes: true,
    iva: '16',
    ieps: 'none',
    cost: 15.0,
    costIncludesTax: true,
    priceLists: [{ id: 'pl-pub', name: 'Público', price: 35.0 }],
    satKey: '78102203 - Servicios de envío local',
    stockByBranch: BRANCHES.map((b) => ({ branch: b, quantity: 0, reserved: 0, minStock: 0 })),
    createdAt: daysAgo(15),
  },
  {
    id: 'p7',
    type: 'kit',
    name: 'Kit Desayuno Familiar',
    sku: 'KIT-DES',
    barcode: '7509990001012',
    category: 'Promociones',
    brand: 'Puntual',
    unit: 'Unidad',
    description: 'Incluye Nescafé Clásico 200g + Pan Blanco Bimbo + Leche Entera 1 L.',
    accent: 'bg-teal-600',
    sellInPos: true,
    showInCatalog: true,
    requiresPrescription: false,
    trackStock: false,
    trackLots: false,
    allowManufacturing: false,
    chargeTaxes: true,
    iva: '16',
    ieps: 'none',
    cost: 130.0,
    costIncludesTax: true,
    priceLists: [{ id: 'pl-pub', name: 'Público', price: 175.0 }],
    kitItems: [
      { productId: 'p2', quantity: 1 },
      { productId: 'p3', quantity: 1 },
      { productId: 'p5', quantity: 1 },
    ],
    kitBillingMode: 'separate',
    stockByBranch: BRANCHES.map((b) => ({ branch: b, quantity: 0, reserved: 0, minStock: 0 })),
    createdAt: daysAgo(10),
  },
];

const initialMovements: StockMovement[] = [
  {
    id: 'm1',
    date: hoursAgo(2),
    productId: 'abarrotes-a1',
    productName: 'Leche Entera 1 Litro',
    reference: 'Entrega de Venta #8',
    referenceType: 'venta',
    previousStock: 49,
    type: 'salida',
    quantity: -1,
    newStock: 48,
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
  },
  {
    id: 'm2',
    date: hoursAgo(20),
    productId: 'abarrotes-a2',
    productName: 'Aceite Vegetal 900ml',
    reference: 'Ajuste: Conteo #1',
    referenceType: 'conteo',
    previousStock: 0,
    type: 'entrada',
    quantity: 21,
    newStock: 21,
    branch: 'Sucursal Norte',
    user: CURRENT_USER,
  },
  {
    id: 'm3',
    date: daysAgo(2),
    productId: 'abarrotes-a2',
    productName: 'Aceite Vegetal 900ml',
    reference: 'Envío de Traspaso #1',
    referenceType: 'traspaso',
    previousStock: 37,
    type: 'salida',
    quantity: -5,
    newStock: 32,
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
  },
  {
    id: 'm4',
    date: daysAgo(1),
    productId: 'abarrotes-a3',
    productName: 'Café Soluble Frasco 200g',
    reference: 'Compra #C1',
    referenceType: 'compra',
    previousStock: 22,
    type: 'entrada',
    quantity: 2,
    newStock: 24,
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
  },
];

const initialTransfers: StockTransfer[] = [
  {
    id: 'tr1',
    number: 1,
    origin: 'Sucursal Centro',
    destination: 'Sucursal Norte',
    createdAt: daysAgo(2),
    sentAt: daysAgo(2),
    sentBy: CURRENT_USER,
    status: 'enviado',
    items: [
      { productId: 'abarrotes-a2', productName: 'Aceite Vegetal 900ml', sentQty: 5, receivedQty: 0 },
    ],
    notes: 'Reposición de fin de semana',
    history: [
      {
        id: 'h2',
        date: daysAgo(2),
        user: CURRENT_USER,
        branch: 'Sucursal Centro',
        action: 'Traspaso marcado como Enviado',
        kind: 'send',
      },
      {
        id: 'h1',
        date: daysAgo(2),
        user: CURRENT_USER,
        action: 'Creación de traspaso en Borrador',
        kind: 'create',
      },
    ],
  },
];

const initialAdjustments: StockAdjustment[] = [
  {
    id: 'adj1',
    number: 1,
    kind: 'conteo',
    date: hoursAgo(20),
    branch: 'Sucursal Norte',
    reason: 'Conteo físico',
    status: 'confirmado',
    user: CURRENT_USER,
    notes: 'Conteo mensual de pasillo de despensa.',
    items: [
      {
        productId: 'abarrotes-a2',
        productName: 'Aceite Vegetal 900ml',
        unitPrice: 46.0,
        unitCost: 26.68,
        systemQty: 0,
        deltaOrCountedQty: 21,
      },
    ],
    history: [
      {
        id: 'ah1',
        date: hoursAgo(20),
        user: CURRENT_USER,
        branch: 'Sucursal Norte',
        action: 'Creación de Conteo',
        kind: 'create',
      },
    ],
  },
];

const initialManufacturing: ManufacturingOrder[] = [
  {
    id: 'mfg1',
    number: 1,
    productId: 'abarrotes-a1',
    productName: 'Leche Entera 1 Litro',
    productBarcode: '7501000000000',
    quantityToProduce: 2,
    producedQuantity: 0,
    branch: 'Sucursal Centro',
    status: 'no_iniciado',
    createdAt: hoursAgo(3),
    notes: 'Lote armado para exhibidor',
    inputs: [
      { productId: 'abarrotes-a4', productName: 'Arroz Súper Extra 1kg', unitQty: 1 },
      { productId: 'abarrotes-a3', productName: 'Café Soluble Frasco 200g', unitQty: 1 },
    ],
    history: [
      {
        id: 'mh1',
        date: hoursAgo(3),
        user: CURRENT_USER,
        branch: 'Sucursal Centro',
        action: 'Creación de Orden de Fabricación',
        kind: 'create',
      },
    ],
  },
];

const initialSuppliers: Supplier[] = [
  {
    id: 'sup1',
    name: 'Lácteos Lala',
    contactName: 'Jaime Camoilo',
    phone: '+52 55 5660 9283',
    email: 'pedidos@lala.com.mx',
    rfc: 'GLA940101AB2',
    createdAt: daysAgo(40),
  },
  {
    id: 'sup2',
    name: 'Distribuidora Bimbo Centro',
    contactName: 'José Carmona',
    phone: '+52 55 6666 2585',
    email: 'ventas.centro@bimbo.com.mx',
    rfc: 'BIM800512KL9',
    createdAt: daysAgo(25),
  },
  {
    id: 'sup3',
    name: 'Abarrotes Mayoristas del Valle',
    contactName: 'Laura Domínguez',
    phone: '+52 55 4190 3312',
    email: 'contacto@mayoristasvalle.mx',
    rfc: 'AMV120918RT4',
    createdAt: daysAgo(12),
  },
];

const initialPurchases: PurchaseOrExpense[] = [
  {
    id: 'pur1',
    code: '#C1',
    number: 1,
    kind: 'compra',
    date: hoursAgo(5),
    registeredBy: CURRENT_USER,
    supplierId: 'sup1',
    supplierName: 'Lácteos Lala',
    branch: 'Sucursal Centro',
    status: 'pagada',
    folioFiscal: '5675',
    items: [
      {
        id: 'li1',
        productId: 'abarrotes-a1',
        productName: 'Leche Entera 1 Litro',
        quantity: 5,
        unit: 'Unidad',
        unitCost: 16.82,
        costIncludesTax: true,
        discountType: 'percent',
        discountValue: 0,
        applyTaxes: true,
        iva: '16',
        ieps: 'none',
      },
      {
        id: 'li2',
        productId: 'abarrotes-a3',
        productName: 'Café Soluble Frasco 200g',
        quantity: 2,
        unit: 'Unidad',
        unitCost: 66.7,
        costIncludesTax: true,
        discountType: 'percent',
        discountValue: 0,
        applyTaxes: true,
        iva: '16',
        ieps: 'none',
      },
    ],
    subtotal: 124.14,
    discountTotal: 0,
    ivaTotal: 19.86,
    iepsTotal: 0,
    total: 144.0,
    paidAmount: 144.0,
    payments: [
      {
        id: 'pay1',
        date: hoursAgo(5),
        amount: 144.0,
        method: 'Efectivo',
        useRegisterCash: true,
      },
    ],
  },
  {
    id: 'pur2',
    code: '#G1',
    number: 1,
    kind: 'gasto',
    date: hoursAgo(6),
    registeredBy: CURRENT_USER,
    supplierId: 'sup1',
    supplierName: 'Lácteos Lala',
    branch: 'Sucursal Centro',
    status: 'pagada',
    concept: 'Pago de renta',
    expenseAmount: 1000,
    expenseIncludesTax: true,
    expenseIva: '16',
    expenseIeps: '7',
    items: [],
    subtotal: 813.01,
    discountTotal: 0,
    ivaTotal: 130.08,
    iepsTotal: 56.91,
    total: 1000.0,
    paidAmount: 1000.0,
    payments: [
      {
        id: 'pay2',
        date: hoursAgo(6),
        amount: 1000.0,
        method: 'Transferencia',
        useRegisterCash: false,
      },
    ],
  },
  {
    id: 'pur3',
    code: '#C2',
    number: 2,
    kind: 'compra',
    date: daysAgo(1),
    registeredBy: CURRENT_USER,
    supplierId: 'sup1',
    supplierName: 'Lácteos Lala',
    branch: 'Sucursal Norte',
    status: 'deuda_pendiente',
    dueDate: new Date(Date.now() + 6 * 86400 * 1000).toISOString().slice(0, 10),
    folioFiscal: 'E634FC66-6772-43A1-B8D2-C7',
    xmlFileName: 'CFDI_LALA_E634FC66.xml',
    items: [
      {
        id: 'li3',
        productId: 'abarrotes-a2',
        productName: 'Aceite Vegetal 900ml',
        quantity: 1,
        unit: 'Caja',
        unitCost: 151.4,
        costIncludesTax: true,
        discountType: 'percent',
        discountValue: 0,
        applyTaxes: true,
        iva: '16',
        ieps: 'none',
      },
    ],
    subtotal: 130.52,
    discountTotal: 0,
    ivaTotal: 20.88,
    iepsTotal: 0,
    total: 151.4,
    paidAmount: 0,
    payments: [],
  },
];

/* ------------------------------------------------------------------ */
/* Contexto compartido de Inventario                                   */
/* ------------------------------------------------------------------ */

const STORAGE_KEY = 'puntualpos_inventory_v1';

interface PersistedState {
  products: InventoryProduct[];
  movements: StockMovement[];
  transfers: StockTransfer[];
  adjustments: StockAdjustment[];
  manufacturingOrders: ManufacturingOrder[];
  suppliers: Supplier[];
  purchases: PurchaseOrExpense[];
  customUnits: string[];
  hiddenUnits?: string[];
  customCategories?: string[];
  customBrands?: string[];
  activeIndustry?: IndustrySlug;
}

interface InventoryContextValue extends PersistedState {
  activeIndustry: IndustrySlug;
  applyIndustryPreset: (slug: IndustrySlug) => void;
  allUnits: string[];
  categories: string[];
  brands: string[];
  // Productos
  addProduct: (p: Omit<InventoryProduct, 'id' | 'createdAt'>) => InventoryProduct;
  updateProduct: (id: string, patch: Partial<InventoryProduct>) => void;
  deleteProduct: (id: string) => void;
  addCustomUnit: (unit: string) => void;
  removeUnit: (unit: string) => void;
  addCategory: (name: string) => void;
  renameCategory: (oldName: string, newName: string) => void;
  deleteCategory: (name: string) => void;
  addBrand: (name: string) => void;
  renameBrand: (oldName: string, newName: string) => void;
  deleteBrand: (name: string) => void;
  setProductPriceForList: (productId: string, listName: string, price: number) => void;
  // Traspasos
  createTransfer: (
    origin: BranchName,
    destination: BranchName,
    items: { productId: string; sentQty: number }[],
    asDraft: boolean,
    notes?: string
  ) => StockTransfer;
  sendDraftTransfer: (id: string) => void;
  receiveTransfer: (id: string, receivedMap: Record<string, number>) => void;
  deleteTransfer: (id: string) => void;
  addTransferComment: (id: string, comment: string) => void;
  // Ajustes y conteos
  createAdjustment: (
    kind: StockAdjustment['kind'],
    branch: BranchName,
    reason: string,
    items: { productId: string; qty: number }[],
    asDraft: boolean,
    notes?: string
  ) => StockAdjustment;
  confirmDraftAdjustment: (id: string) => void;
  deleteAdjustment: (id: string) => void;
  addAdjustmentComment: (id: string, comment: string) => void;
  updateAdjustmentNotes: (id: string, notes: string) => void;
  // Fabricación
  createManufacturingOrder: (
    productId: string,
    quantityToProduce: number,
    branch: BranchName,
    inputs: { productId: string; unitQty: number }[],
    notes?: string
  ) => ManufacturingOrder;
  startManufacturingOrder: (
    id: string,
    options?: { allowOutOfStockInputs?: boolean; allowNegativeStock?: boolean }
  ) => { ok: boolean; error?: string };
  finishManufacturingOrder: (id: string, producedQty: number) => void;
  cancelManufacturingOrder: (id: string) => void;
  deleteManufacturingOrder: (id: string) => void;
  addManufacturingComment: (id: string, comment: string) => void;
  // Proveedores
  addSupplier: (s: Omit<Supplier, 'id' | 'createdAt'>) => Supplier;
  updateSupplier: (id: string, patch: Partial<Supplier>) => void;
  // Compras y Gastos
  createPurchaseOrExpense: (
    payload: Omit<PurchaseOrExpense, 'id' | 'code' | 'number'>,
    applyStockNow: boolean
  ) => PurchaseOrExpense;
  updatePurchaseOrExpense: (
    id: string,
    patch: Partial<PurchaseOrExpense>,
    confirmStockNow?: boolean
  ) => void;
  addPaymentToPurchase: (id: string, payment: Omit<PaymentRecord, 'id'>) => void;
  deletePurchaseOrExpense: (id: string) => void;
  // Ventas y sincronización de stock
  applySaleStockMovement: (
    items: { productId: string; quantity: number }[],
    branch: BranchName | string,
    reference: string,
    mode?: 'deduct' | 'restore',
    user?: string,
    skipCloudSync?: boolean,
    allowNegativeStock?: boolean
  ) => void;
  // Utilidad
  resetDemoData: () => void;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function buildEmptyInventoryState(industry: IndustrySlug = 'abarrotes'): PersistedState {
  return {
    products: [],
    movements: [],
    transfers: [],
    adjustments: [],
    manufacturingOrders: [],
    suppliers: [],
    purchases: [],
    customUnits: [],
    activeIndustry: industry,
  };
}

function loadDemoInventoryState(): PersistedState {
  return {
    products: buildInventoryProductsForIndustry('abarrotes'),
    movements: initialMovements,
    transfers: initialTransfers,
    adjustments: initialAdjustments,
    manufacturingOrders: initialManufacturing,
    suppliers: initialSuppliers,
    purchases: initialPurchases,
    customUnits: [],
    activeIndustry: 'abarrotes',
  };
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const { configured, loading, isAuthenticated, organizationId, organization, profile } = useAuth();
  const hydratedOrgIdRef = useRef<string | null>(null);
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const pendingCategoriesRef = useRef<Set<string>>(new Set());
  const pendingBrandsRef = useRef<Set<string>>(new Set());
  const actorName =
    (profile ? `${profile.first_name} ${profile.last_name}`.trim() : '') ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('puntual_user_name') : null) ||
    CURRENT_USER;

  const [state, setState] = useState<PersistedState>(() =>
    configured ? buildEmptyInventoryState() : loadDemoInventoryState()
  );

  // Guardar caché aislada por tenant SOLO después de hidratar ese tenant real
  useEffect(() => {
    if (!isAuthenticated || !organizationId || hydratedOrgIdRef.current !== organizationId) return;
    try {
      localStorage.setItem(`${STORAGE_KEY}_${organizationId}`, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state, isAuthenticated, organizationId]);

  const hydrateFromCloud = useCallback(
    async (orgId: string, industry: IndustrySlug, isActive?: () => boolean) => {
      const snap = await fetchInventorySnapshot(orgId);
      if (!snap || (isActive && !isActive())) return;
      const pendingDeletes = pendingDeleteIdsRef.current;
      const inFlight = getPendingEntityIds();
      setState((prev) => {
        // Preservar productos con cambios locales en vuelo (Outbox) para que Realtime no los pise
        const localById = new Map(prev.products.map((p) => [p.id, p]));
        const mergedProducts: InventoryProduct[] = [];
        const seen = new Set<string>();
        for (const p of snap.products) {
          if (pendingDeletes.has(p.id)) continue;
          seen.add(p.id);
          if (inFlight.has(p.id) && localById.has(p.id)) {
            mergedProducts.push(localById.get(p.id)!);
          } else {
            mergedProducts.push(p);
          }
        }
        // Mantener productos nuevos creados offline / en cola que aún no llegan a la nube
        for (const lp of prev.products) {
          if (!seen.has(lp.id) && inFlight.has(lp.id) && !pendingDeletes.has(lp.id)) {
            mergedProducts.unshift(lp);
          }
        }
        return {
          ...prev,
          activeIndustry: industry,
          products: mergedProducts,
          movements: snap.movements,
          transfers: snap.transfers.filter((t) => !pendingDeletes.has(t.id)),
          adjustments: snap.adjustments.filter((a) => !pendingDeletes.has(a.id)),
          manufacturingOrders: snap.manufacturingOrders.filter((o) => !pendingDeletes.has(o.id)),
          suppliers: snap.suppliers.filter((s) => !pendingDeletes.has(s.id)),
          purchases: snap.purchases.filter((p) => !pendingDeletes.has(p.id)),
          customCategories: Array.from(
            new Set([...snap.customCategories, ...Array.from(pendingCategoriesRef.current)])
          ),
          customBrands: Array.from(
            new Set([...snap.customBrands, ...Array.from(pendingBrandsRef.current)])
          ),
          customUnits: snap.customUnits,
          hiddenUnits: snap.hiddenUnits,
        };
      });
      hydratedOrgIdRef.current = orgId;
    },
    []
  );

  // Hidratar inventario limpio por tenant + Realtime desde Supabase
  useEffect(() => {
    if (!configured) return;
    if (loading) return;
    if (!isAuthenticated || !organizationId || !supabase) {
      hydratedOrgIdRef.current = null;
      pendingDeleteIdsRef.current.clear();
      // En landing pública (sin sesión), mostrar catálogo demo en memoria sin contaminar tenants
      setState(loadDemoInventoryState());
      return;
    }

    let active = true;
    hydratedOrgIdRef.current = null;
    const tenantIndustry = (organization?.active_industry as IndustrySlug | undefined) ?? 'abarrotes';

    // 1. Iniciar limpio para este tenant (o su caché aislada filtrada solo a UUIDs reales)
    try {
      const cached = localStorage.getItem(`${STORAGE_KEY}_${organizationId}`);
      if (cached) {
        const parsed = JSON.parse(cached) as PersistedState;
        setState({
          ...buildEmptyInventoryState(tenantIndustry),
          ...parsed,
          activeIndustry: tenantIndustry,
          products: (parsed.products ?? []).filter((p) => isUuid(p.id)),
          transfers: (parsed.transfers ?? []).filter((t) => isUuid(t.id)),
          adjustments: (parsed.adjustments ?? []).filter((a) => isUuid(a.id)),
          manufacturingOrders: (parsed.manufacturingOrders ?? []).filter((o) => isUuid(o.id)),
          suppliers: (parsed.suppliers ?? []).filter((s) => isUuid(s.id)),
          purchases: (parsed.purchases ?? []).filter((p) => isUuid(p.id)),
        });
      } else {
        setState(buildEmptyInventoryState(tenantIndustry));
      }
    } catch {
      setState(buildEmptyInventoryState(tenantIndustry));
    }

    // 2. Hidratar 100% fiel desde Supabase (con debounce anti-tormenta, ahorro en pestaña oculta y reconexión)
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let dirtyWhileHidden = false;
    const hydrate = () => hydrateFromCloud(organizationId, tenantIndustry, () => active);
    const scheduleHydrate = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void hydrate();
      }, 180);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && dirtyWhileHidden) {
        dirtyWhileHidden = false;
        scheduleHydrate();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    void hydrate();

    let channelHadDisconnect = false;
    const channel = supabase
      .channel(`inv-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'branch_stock', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_prices', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_lots', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_recipes', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_transfers', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_adjustments', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'suppliers', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'manufacturing_orders', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'brands', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'units', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          channelHadDisconnect = true;
        } else if (status === 'SUBSCRIBED' && channelHadDisconnect) {
          channelHadDisconnect = false;
          scheduleHydrate();
        }
      });

    const unsubReconnect = onNetworkReconnect(scheduleHydrate);

    return () => {
      active = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubReconnect();
      void supabase?.removeChannel(channel);
    };
  }, [configured, loading, isAuthenticated, organizationId, organization?.active_industry, hydrateFromCloud]);

  const hiddenUnits = state.hiddenUnits ?? [];
  const allUnits = [
    ...DEFAULT_UNITS.filter((u) => !hiddenUnits.includes(u)),
    ...state.customUnits.filter((u) => !DEFAULT_UNITS.includes(u) && !hiddenUnits.includes(u)),
  ];
  const categories = Array.from(
    new Set([...(state.customCategories ?? []), ...state.products.map((p) => p.category).filter(Boolean)])
  ).sort();
  const brands = Array.from(
    new Set([...(state.customBrands ?? []), ...state.products.map((p) => p.brand).filter(Boolean)])
  ).sort();

  const applyStockDelta = (
    products: InventoryProduct[],
    movements: StockMovement[],
    productId: string,
    branch: BranchName | string,
    delta: number,
    reference: string,
    referenceType: StockMovement['referenceType'],
    userName: string = actorName,
    allowNegativeStock: boolean = false
  ): { products: InventoryProduct[]; movements: StockMovement[] } => {
    if (delta === 0) return { products, movements };
    let createdMovement: StockMovement | null = null;
    const nextProducts = products.map((p) => {
      if (p.id !== productId || !p.trackStock || p.type === 'servicio') return p;
      const hasBranch = p.stockByBranch.some((bs) => bs.branch === branch);
      const baseBranches: BranchStock[] = hasBranch
        ? p.stockByBranch
        : [
            ...p.stockByBranch,
            { branch: branch as BranchName, quantity: 0, reserved: 0, minStock: 3 },
          ];
      const nextBranches = baseBranches.map((bs) => {
        if (bs.branch !== branch) return bs;
        const prev = bs.quantity;
        const rawNext = round2(prev + delta);
        const next = allowNegativeStock ? rawNext : Math.max(0, rawNext);
        createdMovement = {
          id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: new Date().toISOString(),
          productId: p.id,
          productName: p.name,
          reference,
          referenceType,
          previousStock: prev,
          type: delta >= 0 ? 'entrada' : 'salida',
          quantity: delta,
          newStock: next,
          branch: branch as BranchName,
          user: userName,
        };
        return { ...bs, quantity: next };
      });
      return { ...p, stockByBranch: nextBranches };
    });
    return {
      products: nextProducts,
      movements: createdMovement ? [createdMovement, ...movements] : movements,
    };
  };

  /* ---------------- Productos ---------------- */
  const addProduct: InventoryContextValue['addProduct'] = (payload) => {
    const tempId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `p-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const cleanCat = payload.category?.trim() || 'General';
    const cleanBrand = payload.brand?.trim() || 'Sin marca';
    const created: InventoryProduct = {
      ...payload,
      category: cleanCat,
      brand: cleanBrand,
      id: tempId,
      createdAt: new Date().toISOString(),
    };
    if (cleanCat) pendingCategoriesRef.current.add(cleanCat);
    if (cleanBrand) pendingBrandsRef.current.add(cleanBrand);
    setState((prev) => {
      let movements = prev.movements;
      if (created.trackStock && created.type === 'producto') {
        const initMoves: StockMovement[] = created.stockByBranch
          .filter((b) => b.quantity !== 0)
          .map((b) => ({
            id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: created.createdAt,
            productId: created.id,
            productName: created.name,
            reference: 'Inventario inicial',
            referenceType: b.quantity >= 0 ? 'entrada' : 'salida',
            previousStock: 0,
            type: b.quantity >= 0 ? 'entrada' : 'salida',
            quantity: b.quantity,
            newStock: b.quantity,
            branch: b.branch,
            user: actorName,
          }));
        movements = [...initMoves, ...movements];
      }
      return {
        ...prev,
        products: [created, ...prev.products],
        movements,
        customCategories: Array.from(new Set([...(prev.customCategories ?? []), cleanCat])),
        customBrands: Array.from(new Set([...(prev.customBrands ?? []), cleanBrand])),
      };
    });
    if (organizationId) {
      void syncCategoryUpsert(organizationId, cleanCat).finally(() => {
        pendingCategoriesRef.current.delete(cleanCat);
      });
      void syncBrandUpsert(organizationId, cleanBrand).finally(() => {
        pendingBrandsRef.current.delete(cleanBrand);
      });
      void queueProductUpsert(organizationId, created, true, true);
    } else {
      pendingCategoriesRef.current.delete(cleanCat);
      pendingBrandsRef.current.delete(cleanBrand);
    }
    return created;
  };

  const updateProduct: InventoryContextValue['updateProduct'] = (id, patch) => {
    const existing = state.products.find((p) => p.id === id);
    if (!existing) return;
    const cleanCat = patch.category !== undefined ? (patch.category.trim() || 'General') : existing.category;
    const cleanBrand = patch.brand !== undefined ? (patch.brand.trim() || 'Sin marca') : existing.brand;
    const target: InventoryProduct = {
      ...existing,
      ...patch,
      category: cleanCat,
      brand: cleanBrand,
    };

    // Detectar cambios manuales de existencias para registrar Kardex y persistir en Supabase
    let stockQtyChanged = false;
    const editMoves: StockMovement[] = [];
    if (patch.stockByBranch && target.trackStock && target.type !== 'servicio') {
      for (const nextBs of target.stockByBranch) {
        const prevBs = existing.stockByBranch.find((b) => b.branch === nextBs.branch);
        const prevQty = prevBs?.quantity ?? 0;
        const delta = round2(nextBs.quantity - prevQty);
        if (delta !== 0) {
          stockQtyChanged = true;
          editMoves.push({
            id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: new Date().toISOString(),
            productId: target.id,
            productName: target.name,
            reference: 'Edición de producto',
            referenceType: delta >= 0 ? 'entrada' : 'salida',
            previousStock: prevQty,
            type: delta >= 0 ? 'entrada' : 'salida',
            quantity: delta,
            newStock: nextBs.quantity,
            branch: nextBs.branch,
            user: actorName,
          });
        }
      }
    }

    if (cleanCat) pendingCategoriesRef.current.add(cleanCat);
    if (cleanBrand) pendingBrandsRef.current.add(cleanBrand);

    const costChanged = patch.cost !== undefined && round2(patch.cost) !== round2(existing.cost);
    const recalculatedKits: InventoryProduct[] = [];

    setState((prev) => {
      const updatedList = prev.products.map((p) => (p.id === id ? target : p));
      const finalProducts = costChanged
        ? updatedList.map((p) => {
            if (p.type !== 'kit' || !p.kitItems || !p.kitItems.some((k) => k.productId === id)) return p;
            const newKitCost = round2(
              p.kitItems.reduce((sum, ki) => {
                const comp = updatedList.find((x) => x.id === ki.productId);
                return sum + (comp?.cost ?? 0) * ki.quantity;
              }, 0)
            );
            if (newKitCost === round2(p.cost)) return p;
            const updatedKit = { ...p, cost: newKitCost };
            recalculatedKits.push(updatedKit);
            return updatedKit;
          })
        : updatedList;
      return {
        ...prev,
        products: finalProducts,
        movements: editMoves.length > 0 ? [...editMoves, ...prev.movements] : prev.movements,
        customCategories: Array.from(new Set([...(prev.customCategories ?? []), cleanCat])),
        customBrands: Array.from(new Set([...(prev.customBrands ?? []), cleanBrand])),
      };
    });

    if (organizationId) {
      if (patch.category !== undefined) {
        void syncCategoryUpsert(organizationId, cleanCat).finally(() => {
          pendingCategoriesRef.current.delete(cleanCat);
        });
      } else {
        pendingCategoriesRef.current.delete(cleanCat);
      }
      if (patch.brand !== undefined) {
        void syncBrandUpsert(organizationId, cleanBrand).finally(() => {
          pendingBrandsRef.current.delete(cleanBrand);
        });
      } else {
        pendingBrandsRef.current.delete(cleanBrand);
      }
      void queueProductUpsert(organizationId, target, false, stockQtyChanged);
      for (const kit of recalculatedKits) {
        void queueProductUpsert(organizationId, kit, false, false);
      }
    } else {
      pendingCategoriesRef.current.delete(cleanCat);
      pendingBrandsRef.current.delete(cleanBrand);
    }
  };

  const deleteProduct: InventoryContextValue['deleteProduct'] = (id) => {
    pendingDeleteIdsRef.current.add(id);
    const affectedParents: InventoryProduct[] = [];
    setState((prev) => {
      const cleanedProducts = prev.products
        .filter((p) => p.id !== id)
        .map((p) => {
          const hadKitRef = Boolean(p.kitItems?.some((k) => k.productId === id));
          const hadRecipeRef = Boolean(p.manufacturingRecipe?.some((r) => r.productId === id));
          if (!hadKitRef && !hadRecipeRef) return p;
          const nextProd: InventoryProduct = {
            ...p,
            kitItems: hadKitRef ? p.kitItems?.filter((k) => k.productId !== id) : p.kitItems,
            manufacturingRecipe: hadRecipeRef
              ? p.manufacturingRecipe?.filter((r) => r.productId !== id)
              : p.manufacturingRecipe,
          };
          affectedParents.push(nextProd);
          return nextProd;
        });
      return {
        ...prev,
        products: cleanedProducts,
      };
    });
    if (organizationId) {
      const orgId = organizationId;
      const ind = (organization?.active_industry as IndustrySlug | undefined) ?? 'abarrotes';
      for (const parent of affectedParents) {
        void queueProductUpsert(orgId, parent, false, false);
      }
      void syncProductDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) {
          void hydrateFromCloud(orgId, ind);
        }
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const addCustomUnit = (unit: string) => {
    const clean = unit.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      hiddenUnits: (prev.hiddenUnits ?? []).filter((u) => u !== clean),
      customUnits: prev.customUnits.includes(clean) ? prev.customUnits : [...prev.customUnits, clean],
    }));
    if (organizationId) void syncUnitUpsert(organizationId, clean, false);
  };

  const removeUnit = (unit: string) => {
    const isDefault = DEFAULT_UNITS.includes(unit);
    setState((prev) => ({
      ...prev,
      customUnits: prev.customUnits.filter((u) => u !== unit),
      hiddenUnits: isDefault
        ? Array.from(new Set([...(prev.hiddenUnits ?? []), unit]))
        : prev.hiddenUnits ?? [],
    }));
    if (organizationId) {
      if (isDefault) void syncUnitUpsert(organizationId, unit, true);
      else void syncUnitDelete(organizationId, unit);
    }
  };

  const addCategory = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    pendingCategoriesRef.current.add(clean);
    setState((prev) => ({
      ...prev,
      customCategories: Array.from(new Set([...(prev.customCategories ?? []), clean])),
    }));
    if (organizationId) {
      void syncCategoryUpsert(organizationId, clean).finally(() => {
        pendingCategoriesRef.current.delete(clean);
      });
    } else {
      pendingCategoriesRef.current.delete(clean);
    }
  };

  const renameCategory = (oldName: string, newName: string) => {
    const clean = newName.trim();
    if (!clean || clean === oldName) return;
    pendingCategoriesRef.current.delete(oldName);
    pendingCategoriesRef.current.add(clean);
    setState((prev) => ({
      ...prev,
      customCategories: Array.from(
        new Set([...(prev.customCategories ?? []).map((c) => (c === oldName ? clean : c)), clean])
      ),
      products: prev.products.map((p) => (p.category === oldName ? { ...p, category: clean } : p)),
    }));
    if (organizationId) {
      void syncCategoryRename(organizationId, oldName, clean).finally(() => {
        pendingCategoriesRef.current.delete(clean);
      });
    } else {
      pendingCategoriesRef.current.delete(clean);
    }
  };

  const deleteCategory = (name: string) => {
    pendingCategoriesRef.current.delete(name);
    setState((prev) => ({
      ...prev,
      customCategories: (prev.customCategories ?? []).filter((c) => c !== name),
      products: prev.products.map((p) => (p.category === name ? { ...p, category: 'General' } : p)),
    }));
    if (organizationId) void syncCategoryDelete(organizationId, name);
  };

  const addBrand = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    pendingBrandsRef.current.add(clean);
    setState((prev) => ({
      ...prev,
      customBrands: Array.from(new Set([...(prev.customBrands ?? []), clean])),
    }));
    if (organizationId) {
      void syncBrandUpsert(organizationId, clean).finally(() => {
        pendingBrandsRef.current.delete(clean);
      });
    } else {
      pendingBrandsRef.current.delete(clean);
    }
  };

  const renameBrand = (oldName: string, newName: string) => {
    const clean = newName.trim();
    if (!clean || clean === oldName) return;
    pendingBrandsRef.current.delete(oldName);
    pendingBrandsRef.current.add(clean);
    setState((prev) => ({
      ...prev,
      customBrands: Array.from(
        new Set([...(prev.customBrands ?? []).map((b) => (b === oldName ? clean : b)), clean])
      ),
      products: prev.products.map((p) => (p.brand === oldName ? { ...p, brand: clean } : p)),
    }));
    if (organizationId) {
      void syncBrandRename(organizationId, oldName, clean).finally(() => {
        pendingBrandsRef.current.delete(clean);
      });
    } else {
      pendingBrandsRef.current.delete(clean);
    }
  };

  const deleteBrand = (name: string) => {
    pendingBrandsRef.current.delete(name);
    setState((prev) => ({
      ...prev,
      customBrands: (prev.customBrands ?? []).filter((b) => b !== name),
      products: prev.products.map((p) => (p.brand === name ? { ...p, brand: 'Sin marca' } : p)),
    }));
    if (organizationId) void syncBrandDelete(organizationId, name);
  };

  const setProductPriceForList = (productId: string, listName: string, price: number) => {
    const cleanPrice = round2(Math.max(0, price));
    const existing = state.products.find((p) => p.id === productId);
    if (!existing) return;
    const exists = existing.priceLists.some((pl) => pl.name === listName);
    const updated: InventoryProduct = {
      ...existing,
      priceLists: exists
        ? existing.priceLists.map((pl) => (pl.name === listName ? { ...pl, price: cleanPrice } : pl))
        : [...existing.priceLists, { id: newUuid(), name: listName, price: cleanPrice }],
    };
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === productId ? updated : p)),
    }));
    if (organizationId) void queueProductUpsert(organizationId, updated, false, false);
  };

  /* ---------------- Traspasos ---------------- */
  const createTransfer: InventoryContextValue['createTransfer'] = (origin, destination, items, asDraft, notes) => {
    const nextNum = state.transfers.reduce((m, t) => Math.max(m, t.number), 0) + 1;
    const now = new Date().toISOString();
    const mappedItems: TransferItem[] = items.map((it) => {
      const prod = state.products.find((p) => p.id === it.productId);
      return {
        productId: it.productId,
        productName: prod?.name ?? 'Producto',
        sentQty: it.sentQty,
        receivedQty: 0,
      };
    });

    const history: HistoryEntry[] = [
      {
        id: `h-${Date.now()}-1`,
        date: now,
        user: actorName,
        action: 'Creación de traspaso en Borrador',
        kind: 'create',
      },
    ];
    if (!asDraft) {
      history.unshift({
        id: `h-${Date.now()}-2`,
        date: now,
        user: actorName,
        branch: origin,
        action: 'Traspaso marcado como Enviado',
        kind: 'send',
      });
    }

    const created: StockTransfer = {
      id: newUuid(),
      number: nextNum,
      origin,
      destination,
      createdAt: now,
      sentAt: asDraft ? undefined : now,
      sentBy: actorName,
      status: asDraft ? 'borrador' : 'enviado',
      items: mappedItems,
      notes,
      history,
    };

    setState((prev) => {
      let products = prev.products;
      let movements = prev.movements;
      if (!asDraft) {
        for (const it of mappedItems) {
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            origin,
            -it.sentQty,
            `Envío de Traspaso #${nextNum}`,
            'traspaso'
          );
          products = res.products;
          movements = res.movements;
        }
      }
      if (organizationId) {
        void syncTransferUpsert(organizationId, created);
        if (!asDraft) {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: origin,
              items: mappedItems.map((it) => ({ productId: it.productId, delta: -it.sentQty })),
              reference: `Envío de Traspaso #${nextNum}`,
              referenceType: 'traspaso',
              userName: actorName,
            },
            `Envío Traspaso #${nextNum}`
          );
        }
      }
      return { ...prev, products, movements, transfers: [created, ...prev.transfers] };
    });

    return created;
  };

  const sendDraftTransfer = (id: string) => {
    setState((prev) => {
      const target = prev.transfers.find((t) => t.id === id);
      if (!target || target.status !== 'borrador') return prev;
      let products = prev.products;
      let movements = prev.movements;
      for (const it of target.items) {
        const res = applyStockDelta(
          products,
          movements,
          it.productId,
          target.origin,
          -it.sentQty,
          `Envío de Traspaso #${target.number}`,
          'traspaso',
          actorName
        );
        products = res.products;
        movements = res.movements;
      }
      const now = new Date().toISOString();
      const updatedTransfer: StockTransfer = {
        ...target,
        status: 'enviado',
        sentAt: now,
        history: [
          {
            id: `h-${Date.now()}`,
            date: now,
            user: actorName,
            branch: target.origin,
            action: 'Traspaso marcado como Enviado',
            kind: 'send',
          },
          ...target.history,
        ],
      };
      if (organizationId) {
        void syncTransferUpsert(organizationId, updatedTransfer);
        void queueAtomicStockDelta(
          organizationId,
          {
            branchName: target.origin,
            items: target.items.map((it) => ({ productId: it.productId, delta: -it.sentQty })),
            reference: `Envío de Traspaso #${target.number}`,
            referenceType: 'traspaso',
            userName: actorName,
          },
          `Envío Traspaso #${target.number}`
        );
      }
      return {
        ...prev,
        products,
        movements,
        transfers: prev.transfers.map((t) => (t.id === id ? updatedTransfer : t)),
      };
    });
  };

  const receiveTransfer = (id: string, receivedMap: Record<string, number>) => {
    setState((prev) => {
      const target = prev.transfers.find((t) => t.id === id);
      if (!target || target.status !== 'enviado') return prev;
      let products = prev.products;
      let movements = prev.movements;
      const updatedItems = target.items.map((it) => {
        const qty = Math.max(0, receivedMap[it.productId] ?? it.sentQty);
        if (qty > 0) {
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            target.destination,
            qty,
            `Recepción de Traspaso #${target.number}`,
            'traspaso',
            actorName
          );
          products = res.products;
          movements = res.movements;
        }
        return { ...it, receivedQty: qty };
      });
      const now = new Date().toISOString();
      const updatedTransfer: StockTransfer = {
        ...target,
        status: 'recibido',
        receivedAt: now,
        receivedBy: actorName,
        items: updatedItems,
        history: [
          {
            id: `h-${Date.now()}`,
            date: now,
            user: actorName,
            branch: target.destination,
            action: 'Recepción de ítems confirmada',
            kind: 'receive',
          },
          ...target.history,
        ],
      };
      if (organizationId) {
        void syncTransferUpsert(organizationId, updatedTransfer);
        const recDeltas = updatedItems
          .filter((it) => it.receivedQty > 0)
          .map((it) => ({ productId: it.productId, delta: it.receivedQty }));
        if (recDeltas.length > 0) {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: target.destination,
              items: recDeltas,
              reference: `Recepción de Traspaso #${target.number}`,
              referenceType: 'traspaso',
              userName: actorName,
            },
            `Recepción Traspaso #${target.number}`
          );
        }
      }
      return {
        ...prev,
        products,
        movements,
        transfers: prev.transfers.map((t) => (t.id === id ? updatedTransfer : t)),
      };
    });
  };

  const deleteTransfer = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => {
      const target = prev.transfers.find((t) => t.id === id);
      if (!target) return prev;
      let products = prev.products;
      let movements = prev.movements;
      if (target.status === 'enviado') {
        for (const it of target.items) {
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            target.origin,
            it.sentQty,
            `Cancelación de Traspaso #${target.number}`,
            'traspaso',
            actorName
          );
          products = res.products;
          movements = res.movements;
        }
        if (organizationId) {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: target.origin,
              items: target.items.map((it) => ({ productId: it.productId, delta: it.sentQty })),
              reference: `Cancelación de Traspaso #${target.number}`,
              referenceType: 'traspaso',
              userName: actorName,
            },
            `Cancelación Traspaso #${target.number}`
          );
        }
      }
      return {
        ...prev,
        products,
        movements,
        transfers: prev.transfers.filter((t) => t.id !== id),
      };
    });
    if (organizationId) {
      const orgId = organizationId;
      const ind = (organization?.active_industry as IndustrySlug | undefined) ?? 'abarrotes';
      void syncTransferDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId, ind);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const addTransferComment = (id: string, comment: string) => {
    const clean = comment.trim();
    if (!clean) return;
    setState((prev) => {
      const nextTransfers = prev.transfers.map((t) =>
        t.id === id
          ? {
              ...t,
              history: [
                {
                  id: `hc-${Date.now()}`,
                  date: new Date().toISOString(),
                  user: actorName,
                  action: clean,
                  kind: 'comment' as const,
                },
                ...t.history,
              ],
            }
          : t
      );
      const updated = nextTransfers.find((t) => t.id === id);
      if (organizationId && updated) void syncTransferUpsert(organizationId, updated);
      return { ...prev, transfers: nextTransfers };
    });
  };

  /* ---------------- Ajustes y Conteos ---------------- */
  const createAdjustment: InventoryContextValue['createAdjustment'] = (
    kind,
    branch,
    reason,
    items,
    asDraft,
    notes
  ) => {
    const nextNum = state.adjustments.reduce((m, a) => Math.max(m, a.number), 0) + 1;
    const now = new Date().toISOString();
    const mappedItems: AdjustmentItem[] = items.map((it) => {
      const prod = state.products.find((p) => p.id === it.productId);
      const sysQty = prod ? getProductTotalStock(prod, branch) : 0;
      return {
        productId: it.productId,
        productName: prod?.name ?? 'Producto',
        unitPrice: prod ? getProductPublicPrice(prod) : 0,
        unitCost: prod?.cost ?? 0,
        systemQty: sysQty,
        deltaOrCountedQty: it.qty,
      };
    });

    const labelKind = kind === 'conteo' ? 'Conteo' : kind === 'entrada' ? 'Entrada' : 'Salida';
    const created: StockAdjustment = {
      id: newUuid(),
      number: nextNum,
      kind,
      date: now,
      branch,
      reason: reason || labelKind,
      status: asDraft ? 'borrador' : 'confirmado',
      user: actorName,
      notes,
      items: mappedItems,
      history: [
        {
          id: `ah-${Date.now()}`,
          date: now,
          user: actorName,
          branch,
          action: asDraft ? `Borrador de ${labelKind} guardado` : `Creación de ${labelKind}`,
          kind: 'create',
        },
      ],
    };

    setState((prev) => {
      let products = prev.products;
      let movements = prev.movements;
      if (!asDraft) {
        for (const it of mappedItems) {
          const delta =
            kind === 'entrada'
              ? it.deltaOrCountedQty
              : kind === 'salida'
                ? -it.deltaOrCountedQty
                : it.deltaOrCountedQty - it.systemQty;
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            branch,
            delta,
            `Ajuste: ${labelKind} #${nextNum}`,
            kind
          );
          products = res.products;
          movements = res.movements;
        }
      }
      if (organizationId) {
        void syncAdjustmentUpsert(organizationId, created);
        if (!asDraft) {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: branch,
              items: mappedItems.map((it) => ({
                productId: it.productId,
                delta:
                  kind === 'entrada'
                    ? it.deltaOrCountedQty
                    : kind === 'salida'
                      ? -it.deltaOrCountedQty
                      : it.deltaOrCountedQty - it.systemQty,
              })),
              reference: `Ajuste: ${labelKind} #${nextNum}`,
              referenceType: kind,
              userName: actorName,
            },
            `Ajuste ${labelKind} #${nextNum}`
          );
        }
      }
      return { ...prev, products, movements, adjustments: [created, ...prev.adjustments] };
    });

    return created;
  };

  const confirmDraftAdjustment = (id: string) => {
    setState((prev) => {
      const target = prev.adjustments.find((a) => a.id === id);
      if (!target || target.status !== 'borrador') return prev;
      let products = prev.products;
      let movements = prev.movements;
      const labelKind = target.kind === 'conteo' ? 'Conteo' : target.kind === 'entrada' ? 'Entrada' : 'Salida';
      for (const it of target.items) {
        const liveProd = products.find((p) => p.id === it.productId);
        const liveSystemQty = liveProd ? getProductTotalStock(liveProd, target.branch) : it.systemQty;
        const delta =
          target.kind === 'entrada'
            ? it.deltaOrCountedQty
            : target.kind === 'salida'
              ? -it.deltaOrCountedQty
              : it.deltaOrCountedQty - liveSystemQty;
        const res = applyStockDelta(
          products,
          movements,
          it.productId,
          target.branch,
          delta,
          `Ajuste: ${labelKind} #${target.number}`,
          target.kind,
          actorName
        );
        products = res.products;
        movements = res.movements;
      }
      const updatedAdj: StockAdjustment = {
        ...target,
        status: 'confirmado',
        history: [
          {
            id: `ah-${Date.now()}`,
            date: new Date().toISOString(),
            user: actorName,
            branch: target.branch,
            action: `${labelKind} confirmado`,
            kind: 'finish',
          },
          ...target.history,
        ],
      };
      if (organizationId) {
        void syncAdjustmentUpsert(organizationId, updatedAdj);
        void queueAtomicStockDelta(
          organizationId,
          {
            branchName: target.branch,
            items: target.items.map((it) => ({
              productId: it.productId,
              delta:
                target.kind === 'entrada'
                  ? it.deltaOrCountedQty
                  : target.kind === 'salida'
                    ? -it.deltaOrCountedQty
                    : it.deltaOrCountedQty - it.systemQty,
            })),
            reference: `Ajuste: ${labelKind} #${target.number}`,
            referenceType: target.kind,
            userName: actorName,
          },
          `Confirmar ${labelKind} #${target.number}`
        );
      }
      return {
        ...prev,
        products,
        movements,
        adjustments: prev.adjustments.map((a) => (a.id === id ? updatedAdj : a)),
      };
    });
  };

  const deleteAdjustment = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => {
      const target = prev.adjustments.find((a) => a.id === id);
      if (!target) return prev;
      let products = prev.products;
      let movements = prev.movements;
      if (target.status === 'confirmado') {
        const labelKind = target.kind === 'conteo' ? 'Conteo' : target.kind === 'entrada' ? 'Entrada' : 'Salida';
        for (const it of target.items) {
          const originalDelta =
            target.kind === 'entrada'
              ? it.deltaOrCountedQty
              : target.kind === 'salida'
                ? -it.deltaOrCountedQty
                : it.deltaOrCountedQty - it.systemQty;
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            target.branch,
            -originalDelta,
            `Reversión de ${labelKind} #${target.number}`,
            target.kind,
            actorName
          );
          products = res.products;
          movements = res.movements;
        }
        if (organizationId) {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: target.branch,
              items: target.items.map((it) => {
                const originalDelta =
                  target.kind === 'entrada'
                    ? it.deltaOrCountedQty
                    : target.kind === 'salida'
                      ? -it.deltaOrCountedQty
                      : it.deltaOrCountedQty - it.systemQty;
                return { productId: it.productId, delta: -originalDelta };
              }),
              reference: `Reversión de ${labelKind} #${target.number}`,
              referenceType: target.kind,
              userName: actorName,
            },
            `Reversión ${labelKind} #${target.number}`
          );
        }
      }
      return {
        ...prev,
        products,
        movements,
        adjustments: prev.adjustments.filter((a) => a.id !== id),
      };
    });
    if (organizationId) {
      const orgId = organizationId;
      const ind = (organization?.active_industry as IndustrySlug | undefined) ?? 'abarrotes';
      void syncAdjustmentDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId, ind);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const addAdjustmentComment = (id: string, comment: string) => {
    const clean = comment.trim();
    if (!clean) return;
    setState((prev) => {
      const nextAdjustments = prev.adjustments.map((a) =>
        a.id === id
          ? {
              ...a,
              history: [
                {
                  id: `ahc-${Date.now()}`,
                  date: new Date().toISOString(),
                  user: actorName,
                  action: clean,
                  kind: 'comment' as const,
                },
                ...a.history,
              ],
            }
          : a
      );
      const updated = nextAdjustments.find((a) => a.id === id);
      if (organizationId && updated) void syncAdjustmentUpsert(organizationId, updated);
      return { ...prev, adjustments: nextAdjustments };
    });
  };

  const updateAdjustmentNotes = (id: string, notes: string) => {
    setState((prev) => {
      const nextAdjustments = prev.adjustments.map((a) => (a.id === id ? { ...a, notes } : a));
      const updated = nextAdjustments.find((a) => a.id === id);
      if (organizationId && updated) void syncAdjustmentUpsert(organizationId, updated);
      return { ...prev, adjustments: nextAdjustments };
    });
  };

  /* ---------------- Fabricación ---------------- */
  const createManufacturingOrder: InventoryContextValue['createManufacturingOrder'] = (
    productId,
    quantityToProduce,
    branch,
    inputs,
    notes
  ) => {
    const nextNum = state.manufacturingOrders.reduce((m, o) => Math.max(m, o.number), 0) + 1;
    const prod = state.products.find((p) => p.id === productId);
    const now = new Date().toISOString();
    const mappedInputs = inputs.map((i) => ({
      productId: i.productId,
      productName: state.products.find((p) => p.id === i.productId)?.name ?? 'Insumo',
      unitQty: i.unitQty,
    }));

    const created: ManufacturingOrder = {
      id: newUuid(),
      number: nextNum,
      productId,
      productName: prod?.name ?? 'Producto',
      productBarcode: prod?.barcode || prod?.sku || '',
      quantityToProduce,
      producedQuantity: 0,
      branch,
      status: 'no_iniciado',
      createdAt: now,
      notes,
      inputs: mappedInputs,
      history: [
        {
          id: `mh-${Date.now()}`,
          date: now,
          user: actorName,
          branch,
          action: 'Creación de Orden de Fabricación',
          kind: 'create',
        },
      ],
    };
    if (organizationId) void syncManufacturingUpsert(organizationId, created);

    // Guardar receta en el producto para futuras órdenes y sincronizar con Supabase
    const targetProd = state.products.find((p) => p.id === productId);
    const updatedTargetProd = targetProd
      ? {
          ...targetProd,
          allowManufacturing: true,
          manufacturingRecipe: inputs.map((i) => ({ productId: i.productId, quantity: i.unitQty })),
        }
      : null;

    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) => (p.id === productId && updatedTargetProd ? updatedTargetProd : p)),
      manufacturingOrders: [created, ...prev.manufacturingOrders],
    }));
    if (organizationId && updatedTargetProd) {
      void queueProductUpsert(organizationId, updatedTargetProd, false, false);
    }

    return created;
  };

  const startManufacturingOrder: InventoryContextValue['startManufacturingOrder'] = (id, options) => {
    const order = state.manufacturingOrders.find((o) => o.id === id);
    if (!order || order.status !== 'no_iniciado') return { ok: false, error: 'Orden no disponible.' };

    // Validar insumos suficientes (a menos que productPrefs.allowOutOfStockInputs esté activado)
    if (!options?.allowOutOfStockInputs) {
      for (const inp of order.inputs) {
        const p = state.products.find((x) => x.id === inp.productId);
        const avail = p ? getProductTotalStock(p, order.branch) : 0;
        const needed = inp.unitQty * order.quantityToProduce;
        if (avail < needed) {
          return {
            ok: false,
            error: `Stock insuficiente de "${inp.productName}" en ${order.branch} (disponible: ${avail}, requerido: ${needed}).`,
          };
        }
      }
    }

    const now = new Date().toISOString();
    setState((prev) => {
      let products = prev.products;
      let movements = prev.movements;
      for (const inp of order.inputs) {
        const res = applyStockDelta(
          products,
          movements,
          inp.productId,
          order.branch,
          -(inp.unitQty * order.quantityToProduce),
          `Consumo Fabricación #${order.number}`,
          'fabricacion',
          actorName,
          Boolean(options?.allowNegativeStock || options?.allowOutOfStockInputs)
        );
        products = res.products;
        movements = res.movements;
      }
      const updatedOrder: ManufacturingOrder = {
        ...order,
        status: 'en_proceso',
        startedAt: now,
        history: [
          {
            id: `mh-${Date.now()}-2`,
            date: now,
            user: actorName,
            branch: order.branch,
            action: 'Inicio de Fabricación',
            kind: 'start',
          },
          {
            id: `mh-${Date.now()}-1`,
            date: now,
            user: actorName,
            branch: order.branch,
            action: 'Consumo de Insumos',
            kind: 'consume',
          },
          ...order.history,
        ],
      };
      if (organizationId) {
        void syncManufacturingUpsert(organizationId, updatedOrder);
        void queueAtomicStockDelta(
          organizationId,
          {
            branchName: order.branch,
            items: order.inputs.map((inp) => ({
              productId: inp.productId,
              delta: -(inp.unitQty * order.quantityToProduce),
            })),
            reference: `Consumo Fabricación #${order.number}`,
            referenceType: 'fabricacion',
            userName: actorName,
          },
          `Consumo Fabricación #${order.number}`
        );
      }
      return {
        ...prev,
        products,
        movements,
        manufacturingOrders: prev.manufacturingOrders.map((o) => (o.id === id ? updatedOrder : o)),
      };
    });

    return { ok: true };
  };

  const finishManufacturingOrder = (id: string, producedQty: number) => {
    setState((prev) => {
      const order = prev.manufacturingOrders.find((o) => o.id === id);
      if (!order || order.status !== 'en_proceso') return prev;
      const qty = Math.max(1, Math.min(order.quantityToProduce, producedQty));
      const now = new Date().toISOString();
      const res = applyStockDelta(
        prev.products,
        prev.movements,
        order.productId,
        order.branch,
        qty,
        `Fabricación #${order.number}`,
        'fabricacion',
        actorName
      );
      const updatedOrder: ManufacturingOrder = {
        ...order,
        status: 'fabricado',
        producedQuantity: qty,
        finishedAt: now,
        history: [
          {
            id: `mh-${Date.now()}`,
            date: now,
            user: actorName,
            branch: order.branch,
            action: `Fabricación de ${qty} de ${order.quantityToProduce} ${qty === 1 ? 'unidad' : 'unidades'}`,
            kind: 'finish',
          },
          ...order.history,
        ],
      };
      if (organizationId) {
        void syncManufacturingUpsert(organizationId, updatedOrder);
        void queueAtomicStockDelta(
          organizationId,
          {
            branchName: order.branch,
            items: [{ productId: order.productId, delta: qty }],
            reference: `Fabricación #${order.number}`,
            referenceType: 'fabricacion',
            userName: actorName,
          },
          `Producción Fabricación #${order.number}`
        );
      }
      return {
        ...prev,
        products: res.products,
        movements: res.movements,
        manufacturingOrders: prev.manufacturingOrders.map((o) => (o.id === id ? updatedOrder : o)),
      };
    });
  };

  const cancelManufacturingOrder = (id: string) => {
    setState((prev) => {
      const order = prev.manufacturingOrders.find((o) => o.id === id);
      if (!order || order.status !== 'en_proceso') return prev;
      let products = prev.products;
      let movements = prev.movements;
      for (const inp of order.inputs) {
        const res = applyStockDelta(
          products,
          movements,
          inp.productId,
          order.branch,
          inp.unitQty * order.quantityToProduce,
          `Cancelación Fabricación #${order.number}`,
          'fabricacion',
          actorName
        );
        products = res.products;
        movements = res.movements;
      }
      const now = new Date().toISOString();
      const updatedOrder: ManufacturingOrder = {
        ...order,
        status: 'cancelado',
        history: [
          {
            id: `mh-${Date.now()}`,
            date: now,
            user: actorName,
            branch: order.branch,
            action: 'Fabricación cancelada (insumos devueltos)',
            kind: 'cancel',
          },
          ...order.history,
        ],
      };
      if (organizationId) {
        void syncManufacturingUpsert(organizationId, updatedOrder);
        void queueAtomicStockDelta(
          organizationId,
          {
            branchName: order.branch,
            items: order.inputs.map((inp) => ({
              productId: inp.productId,
              delta: inp.unitQty * order.quantityToProduce,
            })),
            reference: `Cancelación Fabricación #${order.number}`,
            referenceType: 'fabricacion',
            userName: actorName,
          },
          `Cancelación Fabricación #${order.number}`
        );
      }
      return {
        ...prev,
        products,
        movements,
        manufacturingOrders: prev.manufacturingOrders.map((o) => (o.id === id ? updatedOrder : o)),
      };
    });
  };

  const deleteManufacturingOrder = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({
      ...prev,
      manufacturingOrders: prev.manufacturingOrders.filter((o) => o.id !== id),
    }));
    if (organizationId) {
      const orgId = organizationId;
      const ind = (organization?.active_industry as IndustrySlug | undefined) ?? 'abarrotes';
      void syncManufacturingDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId, ind);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const addManufacturingComment = (id: string, comment: string) => {
    const clean = comment.trim();
    if (!clean) return;
    setState((prev) => {
      const nextOrders = prev.manufacturingOrders.map((o) =>
        o.id === id
          ? {
              ...o,
              history: [
                {
                  id: `mhc-${Date.now()}`,
                  date: new Date().toISOString(),
                  user: actorName,
                  action: clean,
                  kind: 'comment' as const,
                },
                ...o.history,
              ],
            }
          : o
      );
      const updated = nextOrders.find((o) => o.id === id);
      if (organizationId && updated) void syncManufacturingUpsert(organizationId, updated);
      return { ...prev, manufacturingOrders: nextOrders };
    });
  };

  /* ---------------- Proveedores ---------------- */
  const addSupplier: InventoryContextValue['addSupplier'] = (payload) => {
    const created: Supplier = {
      ...payload,
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `sup-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, suppliers: [created, ...prev.suppliers] }));
    if (organizationId) {
      void queueSupplierUpsert(organizationId, created);
    }
    return created;
  };

  const updateSupplier: InventoryContextValue['updateSupplier'] = (id, patch) => {
    setState((prev) => {
      const next = prev.suppliers.map((s) => (s.id === id ? { ...s, ...patch } : s));
      const target = next.find((s) => s.id === id);
      if (organizationId && target) void queueSupplierUpsert(organizationId, target);
      return { ...prev, suppliers: next };
    });
  };

  /* ---------------- Compras y Gastos ---------------- */
  const createPurchaseOrExpense: InventoryContextValue['createPurchaseOrExpense'] = (
    payload,
    applyStockNow
  ) => {
    const sameKind = state.purchases.filter((p) => p.kind === payload.kind);
    const nextNum = sameKind.reduce((m, p) => Math.max(m, p.number), 0) + 1;
    const code = `${payload.kind === 'compra' ? '#C' : '#G'}${nextNum}`;
    const created: PurchaseOrExpense = {
      ...payload,
      id: newUuid(),
      number: nextNum,
      code,
    };

    setState((prev) => {
      let products = prev.products;
      let movements = prev.movements;
      const costUpdatedProducts: InventoryProduct[] = [];
      if (applyStockNow && created.kind === 'compra') {
        for (const it of created.items) {
          const prevProd = products.find((p) => p.id === it.productId);
          const prevTotalQty = prevProd ? Math.max(0, getProductTotalStock(prevProd)) : 0;
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            created.branch,
            it.quantity,
            `Compra ${code}`,
            'compra'
          );
          products = res.products;
          movements = res.movements;
          // Recalcular costo promedio ponderado al crear compra confirmada
          if (it.unitCost > 0 && it.quantity > 0) {
            products = products.map((p) => {
              if (p.id !== it.productId) return p;
              const denom = prevTotalQty + it.quantity;
              const newCost = denom > 0 ? round2((prevTotalQty * p.cost + it.quantity * it.unitCost) / denom) : round2(it.unitCost);
              const updatedProd = { ...p, cost: newCost };
              costUpdatedProducts.push(updatedProd);
              return updatedProd;
            });
          }
        }
      }
      if (organizationId) {
        void (async () => {
          await syncPurchaseUpsert(organizationId, created);
          if (created.payments.length > 0) {
            for (const pay of created.payments) {
              await syncPurchasePaymentInsert(created.id, pay, created.paidAmount, created.status);
            }
          }
          if (applyStockNow && created.kind === 'compra') {
            await queueAtomicStockDelta(
              organizationId,
              {
                branchName: created.branch,
                items: created.items.map((it) => ({ productId: it.productId, delta: it.quantity })),
                reference: `Compra ${code}`,
                referenceType: 'compra',
                userName: actorName,
              },
              `Entrada Compra ${code}`
            );
            for (const cp of costUpdatedProducts) {
              void queueProductUpsert(organizationId, cp, false, false);
            }
          }
        })();
      }
      return { ...prev, products, movements, purchases: [created, ...prev.purchases] };
    });

    return created;
  };

  const updatePurchaseOrExpense: InventoryContextValue['updatePurchaseOrExpense'] = (
    id,
    patch,
    confirmStockNow = false
  ) => {
    setState((prev) => {
      const target = prev.purchases.find((p) => p.id === id);
      if (!target) return prev;
      const merged: PurchaseOrExpense = { ...target, ...patch };
      let products = prev.products;
      let movements = prev.movements;

      if (confirmStockNow && target.status === 'borrador' && merged.kind === 'compra') {
        for (const it of merged.items) {
          const prevProd = products.find((p) => p.id === it.productId);
          const prevTotalQty = prevProd ? Math.max(0, getProductTotalStock(prevProd)) : 0;
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            merged.branch,
            it.quantity,
            `Compra ${merged.code}`,
            'compra'
          );
          products = res.products;
          movements = res.movements;
          // Recalcular costo promedio ponderado al confirmar compra
          if (it.unitCost > 0 && it.quantity > 0) {
            products = products.map((p) => {
              if (p.id !== it.productId) return p;
              const denom = prevTotalQty + it.quantity;
              const newCost = denom > 0 ? round2((prevTotalQty * p.cost + it.quantity * it.unitCost) / denom) : round2(it.unitCost);
              return { ...p, cost: newCost };
            });
          }
        }
      }

      if (organizationId) {
        void queuePurchaseUpsert(organizationId, merged);
        // Sincronizar pagos nuevos agregados al confirmar borrador
        const prevPayIds = new Set(target.payments.map((p) => p.id));
        const newPayments = merged.payments.filter((p) => !prevPayIds.has(p.id));
        for (const np of newPayments) {
          void syncPurchasePaymentInsert(merged.id, np, merged.paidAmount, merged.status);
        }
        if (confirmStockNow && target.status === 'borrador' && merged.kind === 'compra') {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: merged.branch,
              items: merged.items.map((it) => ({ productId: it.productId, delta: it.quantity })),
              reference: `Compra ${merged.code}`,
              referenceType: 'compra',
              userName: actorName,
            },
            `Confirmar Compra ${merged.code}`
          );
        }
      }

      return {
        ...prev,
        products,
        movements,
        purchases: prev.purchases.map((p) => (p.id === id ? merged : p)),
      };
    });
  };

  const addPaymentToPurchase: InventoryContextValue['addPaymentToPurchase'] = (id, payment) => {
    setState((prev) => ({
      ...prev,
      purchases: prev.purchases.map((p) => {
        if (p.id !== id) return p;
        const newPayment: PaymentRecord = { ...payment, id: newUuid() };
        const paidAmount = Math.min(p.total, round2(p.paidAmount + payment.amount));
        const status = paidAmount >= p.total - 0.01 ? 'pagada' : 'deuda_pendiente';
        if (organizationId) void syncPurchasePaymentInsert(id, newPayment, paidAmount, status);
        return {
          ...p,
          paidAmount,
          status,
          payments: [newPayment, ...p.payments],
        };
      }),
    }));
  };

  const deletePurchaseOrExpense = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => {
      const target = prev.purchases.find((p) => p.id === id);
      if (!target) return prev;
      let products = prev.products;
      let movements = prev.movements;
      if (target.kind === 'compra' && target.status !== 'borrador') {
        for (const it of target.items) {
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            target.branch,
            -it.quantity,
            `Eliminación Compra ${target.code}`,
            'compra',
            actorName
          );
          products = res.products;
          movements = res.movements;
        }
        if (organizationId) {
          void queueAtomicStockDelta(
            organizationId,
            {
              branchName: target.branch,
              items: target.items.map((it) => ({ productId: it.productId, delta: -it.quantity })),
              reference: `Eliminación Compra ${target.code}`,
              referenceType: 'compra',
              userName: actorName,
            },
            `Eliminación Compra ${target.code}`
          );
        }
      }
      return {
        ...prev,
        products,
        movements,
        purchases: prev.purchases.filter((p) => p.id !== id),
      };
    });
    if (organizationId) {
      const orgId = organizationId;
      const ind = (organization?.active_industry as IndustrySlug | undefined) ?? 'abarrotes';
      void syncPurchaseDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId, ind);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const applySaleStockMovement: InventoryContextValue['applySaleStockMovement'] = (
    items,
    branch,
    reference,
    mode = 'deduct',
    user = CURRENT_USER,
    skipCloudSync = false,
    allowNegativeStock = false
  ) => {
    if (!items || items.length === 0) return;
    const sign = mode === 'deduct' ? -1 : 1;
    const resolvedUser = user === CURRENT_USER ? actorName : user;

    // Expandir kits para mantener consistencia entre estado local y nube
    const expandedDeltas: { productId: string; delta: number }[] = [];
    for (const it of items) {
      if (!it.productId || it.quantity <= 0) continue;
      const prod = state.products.find((p) => p.id === it.productId);
      if (prod?.type === 'kit' && prod.kitItems && prod.kitItems.length > 0) {
        for (const comp of prod.kitItems) {
          expandedDeltas.push({ productId: comp.productId, delta: sign * comp.quantity * it.quantity });
        }
      } else {
        expandedDeltas.push({ productId: it.productId, delta: sign * it.quantity });
      }
    }

    setState((prev) => {
      let products = prev.products;
      let movements = prev.movements;
      for (const it of items) {
        if (!it.productId || it.quantity <= 0) continue;
        const prod = products.find((p) => p.id === it.productId);
        if (!prod) continue;
        if (prod.type === 'kit' && prod.kitItems && prod.kitItems.length > 0) {
          for (const comp of prod.kitItems) {
            const res = applyStockDelta(
              products,
              movements,
              comp.productId,
              branch,
              sign * comp.quantity * it.quantity,
              `${reference} (Kit: ${prod.name})`,
              'venta',
              resolvedUser,
              allowNegativeStock
            );
            products = res.products;
            movements = res.movements;
          }
        } else {
          const res = applyStockDelta(
            products,
            movements,
            it.productId,
            branch,
            sign * it.quantity,
            reference,
            'venta',
            resolvedUser,
            allowNegativeStock
          );
          products = res.products;
          // Descuento FEFO local de lotes cuando el producto maneja lotes y se descuenta stock
          if (mode === 'deduct' && prod.trackLots && prod.lots && prod.lots.length > 0) {
            products = products.map((p) => {
              if (p.id !== it.productId || !p.lots?.length) return p;
              let rem = it.quantity;
              const sorted = [...p.lots].sort((a, b) => {
                const aMatch = a.branch === branch ? 0 : 1;
                const bMatch = b.branch === branch ? 0 : 1;
                if (aMatch !== bMatch) return aMatch - bMatch;
                const aExp = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
                const bExp = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.MAX_SAFE_INTEGER;
                return aExp - bExp;
              });
              const updatedLots = sorted.map((lot) => {
                if (rem <= 0 || lot.branch !== branch || lot.quantity <= 0) return lot;
                const take = Math.min(rem, lot.quantity);
                rem = round2(rem - take);
                return { ...lot, quantity: round2(Math.max(0, lot.quantity - take)) };
              });
              return { ...p, lots: updatedLots };
            });
          }
          movements = res.movements;
        }
      }
      return { ...prev, products, movements };
    });
    if (organizationId && !skipCloudSync) {
      const deltaItems = expandedDeltas.filter((it) => isUuid(it.productId) && it.delta !== 0);
      if (deltaItems.length > 0) {
        void queueAtomicStockDelta(
          organizationId,
          {
            branchName: branch,
            items: deltaItems,
            reference,
            referenceType: 'venta',
            userName: resolvedUser,
          },
          `Movimiento de stock (${reference})`
        );
      }
    }
  };

  const activeIndustry: IndustrySlug = state.activeIndustry ?? 'abarrotes';

  const applyIndustryPreset = (slug: IndustrySlug) => {
    if (organizationId) {
      void syncOrganizationPatch(organizationId, { active_industry: slug });
    }
    setState((prev) => ({
      ...prev,
      activeIndustry: slug,
      products: isAuthenticated ? prev.products : buildInventoryProductsForIndustry(slug),
    }));
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      products: buildInventoryProductsForIndustry(activeIndustry),
      movements: initialMovements,
      transfers: initialTransfers,
      adjustments: initialAdjustments,
      manufacturingOrders: initialManufacturing,
      suppliers: initialSuppliers,
      purchases: initialPurchases,
      customUnits: [],
      activeIndustry,
    });
  };

  return (
    <InventoryContext.Provider
      value={{
        ...state,
        activeIndustry,
        applyIndustryPreset,
        allUnits,
        categories,
        brands,
        addProduct,
        updateProduct,
        deleteProduct,
        addCustomUnit,
        removeUnit,
        addCategory,
        renameCategory,
        deleteCategory,
        addBrand,
        renameBrand,
        deleteBrand,
        setProductPriceForList,
        createTransfer,
        sendDraftTransfer,
        receiveTransfer,
        deleteTransfer,
        addTransferComment,
        createAdjustment,
        confirmDraftAdjustment,
        deleteAdjustment,
        addAdjustmentComment,
        updateAdjustmentNotes,
        createManufacturingOrder,
        startManufacturingOrder,
        finishManufacturingOrder,
        cancelManufacturingOrder,
        deleteManufacturingOrder,
        addManufacturingComment,
        addSupplier,
        updateSupplier,
        createPurchaseOrExpense,
        updatePurchaseOrExpense,
        addPaymentToPurchase,
        deletePurchaseOrExpense,
        applySaleStockMovement,
        resetDemoData,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory debe usarse dentro de InventoryProvider');
  return ctx;
}
