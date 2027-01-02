import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BRANCHES,
  CURRENT_USER,
  round2,
  type BranchName,
} from './inventoryStore';
import { useAuth } from './authStore';
import { supabase } from '../lib/supabase';
import {
  fetchBusinessSnapshot,
  fetchCashShifts,
  fetchMoreSalesPage,
  fetchSecurityAuditLogs,
  isUuid,
  newUuid,
  queueAtomicCashCut,
  queueAtomicEmitInvoice,
  queueAtomicPosSale,
  queueAtomicSalePayment,
  queueCashMovementInsert,
  queueCustomerUpsert,
  queueDeliverSaleOrder,
  queueOrgConfigPatch,
  queuePromotionUpsert,
  queueQuoteUpsert,
  queueSaleUpdate,
  rpcCancelOrReturnSale,
  rpcCloseCashShift,
  rpcForceCloseCashShift,
  rpcHeartbeatCashShift,
  rpcOpenCashShift,
  type CashShiftRecord,
  type SecurityAuditLogRow,
  syncBankAccountDelete,
  syncBankAccountUpsert,
  syncBankStatementsInsert,
  syncBankStatementToggle,
  syncBranchFiscalUpdate,
  syncCashCutDelete,
  syncCustomerDelete,
  syncInvoiceCancel,
  syncPaymentMethodDelete,
  syncPaymentMethodUpsert,
  syncPromotionDelete,
  syncQuoteDelete,
  syncSaleCreate,
  syncSecurityAuditLogInsert,
} from '../lib/supabaseSync';
import { getDeviceLabel, getOrCreateDeviceId } from '../lib/cashSecurity';
import { getPendingEntityIds, isBrowserOnline, onNetworkReconnect } from '../lib/syncEngine';

/* ------------------------------------------------------------------ */
/* Catálogos SAT: Regímenes Fiscales, Usos de CFDI, Formas de Pago     */
/* ------------------------------------------------------------------ */

export const SAT_TAX_REGIMES = [
  '601 - General de Ley Personas Morales',
  '603 - Personas Morales con Fines no Lucrativos',
  '605 - Sueldos y Salarios e Ingresos Asimilados a Salarios',
  '606 - Arrendamiento',
  '612 - Personas Físicas con Actividades Empresariales y Profesionales',
  '616 - Sin obligaciones fiscales',
  '621 - Incorporación Fiscal',
  '625 - Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas',
  '626 - Régimen Simplificado de Confianza (RESICO)',
];

export const SAT_CFDI_USES = [
  'S01 - Sin efectos fiscales',
  'G01 - Adquisición de mercancías',
  'G03 - Gastos en general',
  'I04 - Equipo de cómputo y accesorios',
  'I08 - Otra maquinaria y equipo',
  'D01 - Honorarios médicos, dentales y gastos hospitalarios',
  'CP01 - Pagos',
];

export const SAT_PAYMENT_FORMS = [
  { code: '01', label: 'Efectivo', desc: 'Cuando recibes o pagas dinero en efectivo.' },
  { code: '02', label: 'Cheque', desc: 'Cuando recibes o emites un cheque.' },
  { code: '03', label: 'Transferencia', desc: 'Cuando recibes o envías dinero por SPEI o transferencia bancaria.' },
  { code: '04', label: 'Tarjeta de Crédito', desc: 'Cuando cobras o pagas con tarjeta de crédito.' },
  { code: '05', label: 'Monedero electrónico', desc: 'Cuando cobras o pagas con monedero electrónico.' },
  { code: '06', label: 'Dinero electrónico', desc: 'Cuando cobras o pagas con dinero electrónico.' },
  { code: '08', label: 'Vales de despensa', desc: 'Cuando cobras con vales de despensa.' },
  { code: '28', label: 'Tarjeta de Débito', desc: 'Cuando cobras o pagas con tarjeta de débito.' },
  { code: '29', label: 'Tarjeta de servicios', desc: 'Cuando cobras con tarjeta de servicios.' },
  { code: '31', label: 'Intermediario pagos', desc: 'Cuando cobras con Clip, Mercado Pago, Stripe, PayPal, etc.' },
];

export const MEXICAN_STATES = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Chiapas', 'Chihuahua',
  'Ciudad de México', 'Coahuila', 'Colima', 'Durango', 'Estado de México', 'Guanajuato',
  'Guerrero', 'Hidalgo', 'Jalisco', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León', 'Oaxaca',
  'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa', 'Sonora', 'Tabasco',
  'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
];

/* ------------------------------------------------------------------ */
/* Tipos de negocio V2                                                 */
/* ------------------------------------------------------------------ */

export interface CustomerBillingData {
  razonSocial: string;
  rfc: string;
  postalCode: string;
  taxRegime: string;
  street?: string;
  extNumber?: string;
  intNumber?: string;
  colony?: string;
  municipality?: string;
  city?: string;
  state?: string;
}

export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  priceList?: string;
  address?: string;
  comments?: string;
  creditLimit?: number; // undefined = sin limitar
  walletEnabled: boolean;
  walletBalance: number;
  billing?: CustomerBillingData;
  portalPasswordHash?: string;
  portalSetupToken?: string;
  portalInviteSentAt?: string;
  lastReminderAt?: string;
  createdAt: string;
}

export function getCustomerFullName(c: Pick<Customer, 'firstName' | 'lastName'>): string {
  return `${c.firstName} ${c.lastName}`.trim();
}

export interface SaleItem {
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
}

export type SalePaymentStatus = 'pagada' | 'impaga' | 'deuda_pendiente';
export type SaleDeliveryStatus = 'entregada' | 'no_entregada';
export type SaleChannel = 'Punto de Venta' | 'Catálogo en Línea' | 'Cotización' | 'Factura Directa';

export interface SalePayment {
  id: string;
  date: string;
  amount: number;
  method: string;
  register: string;
  proofFileName?: string;
  fromPortal?: boolean;
}

export interface SaleHistoryEntry {
  id: string;
  date: string;
  user: string;
  branch: string;
  action: string;
  kind: 'create' | 'reserve' | 'deliver' | 'payment' | 'edit' | 'comment';
}

export interface SaleRecord {
  id: string;
  number: number;
  folio?: string;
  branch: BranchName;
  date: string;
  dueDate?: string;
  customerId?: string;
  customerName: string;
  paymentStatus: SalePaymentStatus;
  deliveryStatus: SaleDeliveryStatus;
  deliveryMethod?: 'envio' | 'retiro';
  deliveryAddress?: string;
  channel: SaleChannel;
  cashier: string;
  seller?: string;
  paymentMethod: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  paidAmount: number;
  payments: SalePayment[];
  invoiceId?: string;
  prescriptionData?: { doctorName: string; licenseNumber: string; folio: string };
  notes?: string;
  history?: SaleHistoryEntry[];
}

export interface QuoteHistory {
  id: string;
  date: string;
  user: string;
  branch: string;
  action: string;
}

export interface QuoteRecord {
  id: string;
  number: number;
  branch: BranchName;
  createdAt: string;
  validFrom: string;
  validUntil?: string;
  createdBy: string;
  seller?: string;
  customerId?: string;
  customerName?: string;
  deliveryAddress?: string;
  defaultNote?: string;
  additionalNote?: string;
  status: 'abierta' | 'vendida' | 'cancelada';
  convertedSaleId?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  history: QuoteHistory[];
}

export type PromotionType = 'product_discount' | 'order_discount' | 'bxgy_simple' | 'advanced';

export interface Promotion {
  id: string;
  title: string;
  type: PromotionType;
  applyMode: 'automatico' | 'manual';
  status: 'activa' | 'programada' | 'finalizada';
  // Descuento
  discountKind?: 'percent' | 'amount';
  discountValue?: number;
  minOrderAmount?: number;
  // 2x1 / 3x2
  bundleRule?: '2x1' | '3x2' | '4x3';
  // Avanzada
  buyQty?: number;
  buyProductIds?: string[];
  getQty?: number;
  getDiscountType?: 'gratis' | 'porcentaje';
  getProductIds?: string[];
  // Alcance
  appliesTo?: 'categories' | 'brands' | 'products';
  targetIds?: string[];
  // Vigencia y condiciones
  limitDates: boolean;
  startDate?: string;
  endDate?: string;
  limitClients: boolean;
  clientScope?: 'registered' | 'specific';
  clientIds?: string[];
  limitBranches: boolean;
  branches?: BranchName[];
  limitPriceLists: boolean;
  priceLists?: string[];
  limitWeekdays: boolean;
  weekdays?: string[];
  createdBy: string;
  createdAt: string;
}

export interface MoneyMovement {
  id: string;
  date: string;
  concept: string;
  method: 'Efectivo' | 'Tarjeta de Crédito' | 'Tarjeta de Débito' | 'Transferencia' | string;
  type: 'entrada' | 'salida';
  category: 'inicio' | 'venta' | 'cobro' | 'ingreso' | 'retiro' | 'devolucion' | 'corte' | 'compra' | 'gasto';
  amount: number; // positivo entrada, negativo salida
  register: string;
  branch: BranchName;
  user: string;
  cutId?: string;
}

export interface CashCutMethodLine {
  method: string;
  expected: number;
  counted: number;
  difference: number;
}

export interface CashCut {
  id: string;
  date: string;
  register: string;
  branch: BranchName;
  user: string;
  expectedTotal: number;
  countedTotal: number;
  differenceTotal: number;
  initialCash: number;
  withdrawnAtCut: number;
  remainingCash: number;
  comments?: string;
  lines: CashCutMethodLine[];
}

export interface InvoiceRecord {
  id: string;
  folio: string; // F15151
  uuid: string;
  date: string;
  branch: BranchName;
  customerId?: string;
  customerName: string;
  customerRfc: string;
  type: 'Individual' | 'Global';
  saleIds: string[];
  cfdiUse: string;
  paymentMethod: string;
  status: 'Factura de Prueba' | 'Timbrada' | 'Cancelada';
  total: number;
  footerNote?: string;
  periodLabel?: string; // ej. Diciembre 2026
}

export interface BankAccount {
  id: string;
  name: string;
  kind: 'Tarjeta de Crédito' | 'Cuenta Bancaria' | 'Cuenta Digital';
  bankName: string;
  clabe?: string;
  last4?: string;
}

export interface PaymentMethodConfig {
  id: string;
  name: string;
  satForm: string;
  allowedUsage: 'cobrar' | 'pagar' | 'ambas';
  enabled: boolean;
  bankAccountId?: string;
  isSystem?: boolean;
}

export interface BankStatementEntry {
  id: string;
  accountId: string;
  monthKey: string; // 2026-12
  date: string;
  description: string;
  amount: number;
  reconciled: boolean;
  linkedMovementId?: string;
}

export interface BankTransferInfo {
  clabe: string;
  holder: string;
  bank: string;
  accountNumber: string;
  comments: string;
}

export interface BranchFiscalConfig {
  branch: BranchName;
  rfc: string;
  razonSocial: string;
  taxRegime: string;
  postalCode: string;
  csdLoaded: boolean;
}

export interface OnlineCatalogConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  bannerColor: string;
  whatsappPhone: string;
  paymentMethods: {
    coordinate: boolean;
    cashOnDelivery: boolean;
    cards: boolean;
    transfer: boolean;
    credit: boolean;
  };
  deliveryMethods: {
    coordinate: boolean;
    pickup: boolean;
    delivery: boolean;
  };
  showStock: boolean;
  allowOutOfStockOrders: boolean;
}

export interface WalletConfig {
  enabled: boolean;
  cashbackPercent: number;
  specialCategoryEnabled?: boolean;
  specialCategoryPercents?: Record<string, number>;
  specialProductEnabled?: boolean;
  specialProductPercents?: Record<string, number>;
  minPurchaseEnabled?: boolean;
  minPurchaseAmount?: number;
  limitBranchesEnabled?: boolean;
  allowedBranches?: string[];
  limitPriceListsEnabled?: boolean;
  allowedPriceLists?: string[];
}

/* ------------------------------------------------------------------ */
/* Datos iniciales realistas                                           */
/* ------------------------------------------------------------------ */

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const daysAgo = (d: number) => new Date(Date.now() - d * 86400 * 1000).toISOString();

const initialCustomers: Customer[] = [
  {
    id: 'cust-1',
    firstName: 'Wezzer',
    lastName: 'TOP',
    phone: '+52 55 5660 9283',
    email: 'wezzertop@gmail.com',
    priceList: '',
    comments: 'Cliente frecuente de mayoreo',
    walletEnabled: false,
    walletBalance: 0,
    lastReminderAt: hoursAgo(1),
    createdAt: daysAgo(60),
  },
  {
    id: 'cust-2',
    firstName: 'María Guadalupe',
    lastName: 'Rojas',
    phone: '+52 55 4120 8891',
    email: 'maria.rojas@correo.mx',
    priceList: 'Público',
    creditLimit: 1500,
    walletEnabled: true,
    walletBalance: 48.5,
    billing: {
      razonSocial: 'MARIA GUADALUPE ROJAS MENDEZ',
      rfc: 'ROGM880412H12',
      postalCode: '06700',
      taxRegime: '612 - Personas Físicas con Actividades Empresariales y Profesionales',
      city: 'Ciudad de México',
      state: 'Ciudad de México',
    },
    createdAt: daysAgo(45),
  },
  {
    id: 'cust-3',
    firstName: 'Cafetería',
    lastName: 'Monte Azul',
    phone: '+52 55 7712 4093',
    email: 'compras@monteazul.mx',
    priceList: 'Mayoreo (6+)',
    creditLimit: 5000,
    walletEnabled: true,
    walletBalance: 120,
    billing: {
      razonSocial: 'CAFETERIA MONTE AZUL',
      rfc: 'CMA210815K40',
      postalCode: '03100',
      taxRegime: '601 - General de Ley Personas Morales',
      street: 'Av. División del Norte',
      extNumber: '412',
      colony: 'Del Valle',
      city: 'Ciudad de México',
      state: 'Ciudad de México',
    },
    createdAt: daysAgo(30),
  },
];

const initialSales: SaleRecord[] = [
  {
    id: 'sale-9',
    number: 9,
    branch: 'Sucursal Centro',
    date: hoursAgo(18),
    customerId: 'cust-1',
    customerName: 'Wezzer TOP',
    paymentStatus: 'impaga',
    deliveryStatus: 'no_entregada',
    channel: 'Catálogo en Línea',
    cashier: CURRENT_USER,
    paymentMethod: 'A Coordinar',
    items: [
      { productId: 'abarrotes-a2', productName: 'Aceite Vegetal 900ml', quantity: 1, unitPrice: 46.0, unitCost: 26.68 },
    ],
    subtotal: 46.0,
    discount: 0,
    total: 46.0,
    paidAmount: 0,
    payments: [],
  },
  {
    id: 'sale-8',
    number: 8,
    branch: 'Sucursal Centro',
    date: hoursAgo(20),
    customerName: 'Público en General',
    paymentStatus: 'pagada',
    deliveryStatus: 'entregada',
    channel: 'Punto de Venta',
    cashier: CURRENT_USER,
    paymentMethod: 'Tarjeta de Crédito',
    items: [
      { productId: 'abarrotes-a3', productName: 'Café Soluble Frasco 200g', quantity: 1, unitPrice: 115.0, unitCost: 66.7 },
      { productId: 'abarrotes-a4', productName: 'Arroz Súper Extra 1kg', quantity: 1, unitPrice: 36.0, unitCost: 20.88 },
    ],
    subtotal: 151.0,
    discount: 0,
    total: 151.0,
    paidAmount: 151.0,
    payments: [{ id: 'sp-8', date: hoursAgo(20), amount: 151.0, method: 'Tarjeta de Crédito', register: 'Caja Principal' }],
    invoiceId: 'inv-1',
  },
  {
    id: 'sale-7',
    number: 7,
    branch: 'Sucursal Centro',
    date: daysAgo(2),
    customerName: 'Público en General',
    paymentStatus: 'pagada',
    deliveryStatus: 'entregada',
    channel: 'Punto de Venta',
    cashier: CURRENT_USER,
    paymentMethod: 'Efectivo',
    items: [
      { productId: 'abarrotes-a2', productName: 'Aceite Vegetal 900ml', quantity: 1, unitPrice: 46.0, unitCost: 26.68 },
    ],
    subtotal: 46.0,
    discount: 0,
    total: 46.0,
    paidAmount: 46.0,
    payments: [{ id: 'sp-7', date: daysAgo(2), amount: 46.0, method: 'Efectivo', register: 'Caja Principal' }],
  },
  {
    id: 'sale-6',
    number: 6,
    branch: 'Sucursal Centro',
    date: daysAgo(4),
    customerId: 'cust-1',
    customerName: 'Wezzer TOP',
    paymentStatus: 'pagada',
    deliveryStatus: 'entregada',
    channel: 'Punto de Venta',
    cashier: CURRENT_USER,
    paymentMethod: 'Transferencia',
    items: [
      { productId: 'abarrotes-a3', productName: 'Café Soluble Frasco 200g', quantity: 1, unitPrice: 115.0, unitCost: 66.7 },
      { productId: 'abarrotes-a4', productName: 'Arroz Súper Extra 1kg', quantity: 1, unitPrice: 36.0, unitCost: 20.88 },
    ],
    subtotal: 151.0,
    discount: 0,
    total: 151.0,
    paidAmount: 151.0,
    payments: [{ id: 'sp-6', date: daysAgo(4), amount: 151.0, method: 'Transferencia', register: 'Caja Principal' }],
  },
  {
    id: 'sale-4',
    number: 4,
    branch: 'Sucursal Centro',
    date: daysAgo(15),
    dueDate: daysAgo(8).slice(0, 10),
    customerId: 'cust-1',
    customerName: 'Wezzer TOP',
    paymentStatus: 'deuda_pendiente',
    deliveryStatus: 'no_entregada',
    channel: 'Punto de Venta',
    cashier: CURRENT_USER,
    paymentMethod: 'A Crédito',
    items: [
      { productId: 'abarrotes-a3', productName: 'Café Soluble Frasco 200g', quantity: 1, unitPrice: 115.0, unitCost: 66.7 },
    ],
    subtotal: 115.0,
    discount: 0,
    total: 115.0,
    paidAmount: 0,
    payments: [],
  },
];

const initialQuotes: QuoteRecord[] = [
  {
    id: 'q-2',
    number: 2,
    branch: 'Sucursal Centro',
    createdAt: hoursAgo(19),
    validFrom: new Date().toISOString().slice(0, 10),
    createdBy: CURRENT_USER,
    status: 'abierta',
    items: [
      { productId: 'abarrotes-a2', productName: 'Aceite Vegetal 900ml', quantity: 1, unitPrice: 46.0, unitCost: 26.68 },
    ],
    subtotal: 46.0,
    discount: 0,
    total: 46.0,
    history: [
      { id: 'qh-2', date: hoursAgo(19), user: CURRENT_USER, branch: 'Sucursal Centro', action: 'Cotización Registrada' },
    ],
  },
  {
    id: 'q-1',
    number: 1,
    branch: 'Sucursal Centro',
    createdAt: daysAgo(5),
    validFrom: daysAgo(5).slice(0, 10),
    createdBy: CURRENT_USER,
    customerId: 'cust-1',
    customerName: 'Wezzer TOP',
    additionalNote: 'Nota de ejemplo para pedido de reposición',
    status: 'vendida',
    convertedSaleId: 'sale-6',
    items: [
      { productId: 'abarrotes-a3', productName: 'Café Soluble Frasco 200g', quantity: 1, unitPrice: 115.0, unitCost: 66.7 },
      { productId: 'abarrotes-a4', productName: 'Arroz Súper Extra 1kg', quantity: 1, unitPrice: 36.0, unitCost: 20.88 },
    ],
    subtotal: 151.0,
    discount: 0,
    total: 151.0,
    history: [
      { id: 'qh-1b', date: daysAgo(4), user: CURRENT_USER, branch: 'Sucursal Centro', action: 'Convertida en Venta #6' },
      { id: 'qh-1a', date: daysAgo(5), user: CURRENT_USER, branch: 'Sucursal Centro', action: 'Cotización Registrada' },
    ],
  },
];

const initialPromotions: Promotion[] = [
  {
    id: 'promo-1',
    title: '30% en Café',
    type: 'product_discount',
    applyMode: 'automatico',
    status: 'activa',
    discountKind: 'percent',
    discountValue: 30,
    appliesTo: 'products',
    targetIds: ['abarrotes-a3'],
    limitDates: true,
    startDate: new Date().toISOString().slice(0, 10),
    limitClients: true,
    clientScope: 'registered',
    limitBranches: true,
    branches: ['Sucursal Centro'],
    limitPriceLists: true,
    priceLists: ['Público'],
    limitWeekdays: false,
    createdBy: CURRENT_USER,
    createdAt: daysAgo(2),
  },
];

const initialMoneyMovements: MoneyMovement[] = [
  {
    id: 'mm-1',
    date: hoursAgo(4),
    concept: 'Efectivo al inicio',
    method: 'Efectivo',
    type: 'entrada',
    category: 'inicio',
    amount: 39.0,
    register: 'Caja Principal',
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
  },
  {
    id: 'mm-2',
    date: hoursAgo(18),
    concept: 'Retiro por Corte en Caja',
    method: 'Efectivo',
    type: 'salida',
    category: 'corte',
    amount: -200.0,
    register: 'Caja Principal',
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
    cutId: 'cut-1',
  },
  {
    id: 'mm-3',
    date: hoursAgo(20),
    concept: 'Venta #8',
    method: 'Tarjeta de Crédito',
    type: 'entrada',
    category: 'venta',
    amount: 151.4,
    register: 'Caja Principal',
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
    cutId: 'cut-1',
  },
  {
    id: 'mm-4',
    date: daysAgo(2),
    concept: 'Venta #7',
    method: 'Efectivo',
    type: 'entrada',
    category: 'venta',
    amount: 42.5,
    register: 'Caja Principal',
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
    cutId: 'cut-1',
  },
];

const initialCashCuts: CashCut[] = [
  {
    id: 'cut-1',
    date: hoursAgo(18),
    register: 'Caja Principal',
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
    expectedTotal: 345.3,
    countedTotal: 366.4,
    differenceTotal: 21.1,
    initialCash: 151.4,
    withdrawnAtCut: 200.0,
    remainingCash: 39.0,
    comments: 'Corte vespertino turno 1',
    lines: [
      { method: 'Efectivo', expected: 193.9, counted: 239.0, difference: 45.1 },
      { method: 'Tarjeta de Crédito', expected: 151.4, counted: 151.4, difference: 0 },
      { method: 'Tarjeta de Débito', expected: 0, counted: 0, difference: 0 },
      { method: 'Transferencia', expected: 0, counted: -24.0, difference: -24.0 },
    ],
  },
  {
    id: 'cut-2',
    date: daysAgo(3),
    register: 'Caja Principal',
    branch: 'Sucursal Centro',
    user: CURRENT_USER,
    expectedTotal: 151.4,
    countedTotal: 151.4,
    differenceTotal: 0,
    initialCash: 100,
    withdrawnAtCut: 100,
    remainingCash: 151.4,
    lines: [
      { method: 'Efectivo', expected: 151.4, counted: 151.4, difference: 0 },
      { method: 'Tarjeta de Crédito', expected: 0, counted: 0, difference: 0 },
      { method: 'Tarjeta de Débito', expected: 0, counted: 0, difference: 0 },
      { method: 'Transferencia', expected: 0, counted: 0, difference: 0 },
    ],
  },
];

const initialInvoices: InvoiceRecord[] = [
  {
    id: 'inv-1',
    folio: 'F15151',
    uuid: 'A82F9C10-4D1B-42E1-9A34-7B8C9012EF33',
    date: hoursAgo(19),
    branch: 'Sucursal Centro',
    customerName: 'Público en General',
    customerRfc: 'XAXX010101000',
    type: 'Global',
    saleIds: ['sale-8'],
    cfdiUse: 'S01 - Sin efectos fiscales',
    paymentMethod: 'Tarjeta de Crédito',
    status: 'Factura de Prueba',
    total: 151.4,
    periodLabel: 'Diciembre 2026',
  },
];

const initialBankAccounts: BankAccount[] = [
  { id: 'ba-1', name: 'AMEX', kind: 'Tarjeta de Crédito', bankName: 'American Express', last4: '4012' },
  { id: 'ba-2', name: 'Santander', kind: 'Cuenta Bancaria', bankName: 'Santander', clabe: '014180655012345678' },
  { id: 'ba-3', name: 'Principal', kind: 'Cuenta Digital', bankName: 'Mercado Pago / Digital' },
];

const initialPaymentMethods: PaymentMethodConfig[] = [
  { id: 'pm-1', name: 'Efectivo', satForm: 'Efectivo', allowedUsage: 'ambas', enabled: true, isSystem: true },
  { id: 'pm-2', name: 'A Crédito', satForm: 'Por definir', allowedUsage: 'cobrar', enabled: true, isSystem: true },
  { id: 'pm-3', name: 'Tarjeta de Débito', satForm: 'Tarjeta de Débito', allowedUsage: 'cobrar', enabled: true },
  { id: 'pm-4', name: 'Tarjeta de Crédito', satForm: 'Tarjeta de Crédito', allowedUsage: 'cobrar', enabled: true, bankAccountId: 'ba-2' },
  { id: 'pm-5', name: 'Transferencia', satForm: 'Transferencia', allowedUsage: 'ambas', enabled: true, bankAccountId: 'ba-2' },
  { id: 'pm-6', name: 'Cheque', satForm: 'Cheque', allowedUsage: 'cobrar', enabled: false },
];

const initialCatalogConfig: OnlineCatalogConfig = {
  enabled: true,
  title: 'Descubre nuestra colección',
  subtitle: 'Pide en línea y coordina tu entrega por WhatsApp en minutos.',
  bannerColor: 'from-carbon-950 via-emerald-950 to-carbon-900',
  whatsappPhone: '525556609283',
  paymentMethods: {
    coordinate: true,
    cashOnDelivery: true,
    cards: false,
    transfer: true,
    credit: false,
  },
  deliveryMethods: {
    coordinate: true,
    pickup: true,
    delivery: true,
  },
  showStock: true,
  allowOutOfStockOrders: false,
};

/* ------------------------------------------------------------------ */
/* Contexto BusinessProvider                                           */
/* ------------------------------------------------------------------ */

const BUSINESS_STORAGE_KEY = 'puntualpos_business_v2';

interface BusinessState {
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
  bankTransferInfo: BankTransferInfo;
  branchFiscalConfigs: BranchFiscalConfig[];
  catalogConfig: OnlineCatalogConfig;
  walletConfig: WalletConfig;
}

interface BusinessContextValue extends BusinessState {
  // Clientes
  addCustomer: (c: Omit<Customer, 'id' | 'createdAt' | 'walletEnabled' | 'walletBalance'>) => Customer;
  updateCustomer: (id: string, patch: Partial<Customer>) => void;
  deleteCustomer: (id: string) => void;
  recordCustomerReminder: (id: string) => void;
  // Ventas y Cobros
  addSale: (payload: Omit<SaleRecord, 'id' | 'number'>) => SaleRecord;
  completePosSaleAtomic: (
    payload: Omit<SaleRecord, 'id' | 'number'>,
    options?: { wantsInvoice?: boolean; registerName?: string }
  ) => SaleRecord;
  updateSale: (id: string, patch: Partial<SaleRecord>, historyAction?: string) => void;
  addSaleComment: (id: string, comment: string) => void;
  deleteSale: (id: string) => Promise<{ ok: boolean; error?: string }>;
  returnSale: (id: string, reason?: string, registerName?: string) => Promise<{ ok: boolean; error?: string }>;
  hasMoreSales: boolean;
  loadingMoreSales: boolean;
  loadMoreSales: () => Promise<void>;
  registerSalePayment: (saleId: string, amount: number, method: string, register?: string, fromPortal?: boolean, proofFileName?: string) => void;
  registerCustomerBulkPayment: (customerId: string, amount: number, method: string, register?: string) => void;
  markSaleDelivered: (saleId: string, delivered?: boolean) => void;
  // Cotizaciones
  addQuote: (payload: Omit<QuoteRecord, 'id' | 'number' | 'history'>) => QuoteRecord;
  updateQuote: (id: string, patch: Partial<QuoteRecord>) => void;
  addQuoteComment: (id: string, comment: string) => void;
  convertQuoteToSale: (id: string, folioOverride?: string, registerName?: string) => SaleRecord | null;
  deleteQuote: (id: string) => void;
  // Promociones
  addPromotion: (p: Omit<Promotion, 'id' | 'createdAt' | 'createdBy'>) => Promotion;
  finishPromotion: (id: string) => void;
  deletePromotion: (id: string) => void;
  // Caja y Cortes
  cashShifts: CashShiftRecord[];
  securityAuditLogs: SecurityAuditLogRow[];
  getActiveShift: (branch: BranchName, registerName?: string) => CashShiftRecord | null;
  getUserOpenShift: (userNameOrId?: string) => CashShiftRecord | null;
  openCashShift: (params: {
    branch: BranchName;
    registerName?: string;
    openingCash: number;
    notes?: string;
    userName?: string;
    requireOnline?: boolean;
    oneShiftPerUser?: boolean;
    masterOverrideBy?: string;
  }) => Promise<{ ok: boolean; error?: string; shift?: CashShiftRecord }>;
  forceCloseCashShift: (params: {
    sessionId: string;
    actorName?: string;
    reason: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  heartbeatShift: (sessionId: string) => void;
  logSecurityEvent: (entry: Omit<SecurityAuditLogRow, 'id' | 'createdAt'>) => void;
  addCashMovement: (
    kind: 'ingreso' | 'retiro',
    amount: number,
    reason: string,
    branch?: BranchName,
    options?: { category?: MoneyMovement['category']; method?: string; register?: string; user?: string }
  ) => void;
  createCashCut: (
    lines: CashCutMethodLine[],
    withdrawnAtCut: number,
    comments?: string,
    branch?: BranchName,
    registerName?: string
  ) => CashCut;
  deleteCashCut: (id: string) => void;
  // Facturas
  emitInvoice: (payload: Omit<InvoiceRecord, 'id' | 'folio' | 'uuid'>) => InvoiceRecord;
  cancelInvoice: (id: string) => void;
  updateBranchFiscalConfig: (branch: BranchName, patch: Partial<BranchFiscalConfig>) => void;
  // Bancos y Métodos de pago
  addBankAccount: (a: Omit<BankAccount, 'id'>) => BankAccount;
  updateBankAccount: (id: string, patch: Partial<BankAccount>) => void;
  deleteBankAccount: (id: string) => void;
  addPaymentMethod: (pm: Omit<PaymentMethodConfig, 'id'>) => PaymentMethodConfig;
  updatePaymentMethod: (id: string, patch: Partial<PaymentMethodConfig>) => void;
  deletePaymentMethod: (id: string) => void;
  importBankStatements: (accountId: string, monthKey: string, entries: { date: string; description: string; amount: number }[]) => void;
  toggleStatementReconciled: (id: string) => void;
  // Configuraciones
  updateBankTransferInfo: (info: BankTransferInfo) => void;
  updateCatalogConfig: (patch: Partial<OnlineCatalogConfig>) => void;
  updateWalletConfig: (patch: Partial<WalletConfig>) => void;
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

function buildEmptyBusinessState(): BusinessState {
  return {
    customers: [],
    sales: [],
    quotes: [],
    promotions: [],
    moneyMovements: [],
    cashCuts: [],
    invoices: [],
    bankAccounts: [],
    paymentMethods: initialPaymentMethods,
    bankStatements: [],
    bankTransferInfo: { clabe: '', holder: '', bank: '', accountNumber: '', comments: '' },
    branchFiscalConfigs: BRANCHES.map((b) => ({
      branch: b,
      rfc: '',
      razonSocial: '',
      taxRegime: SAT_TAX_REGIMES[0],
      postalCode: '',
      csdLoaded: false,
    })),
    catalogConfig: initialCatalogConfig,
    walletConfig: { enabled: false, cashbackPercent: 1 },
  };
}

function buildDemoBusinessState(): BusinessState {
  return {
    customers: initialCustomers,
    sales: initialSales,
    quotes: initialQuotes,
    promotions: initialPromotions,
    moneyMovements: initialMoneyMovements,
    cashCuts: initialCashCuts,
    invoices: initialInvoices,
    bankAccounts: initialBankAccounts,
    paymentMethods: initialPaymentMethods,
    bankStatements: [],
    bankTransferInfo: { clabe: '', holder: '', bank: '', accountNumber: '', comments: '' },
    branchFiscalConfigs: BRANCHES.map((b) => ({
      branch: b,
      rfc: '',
      razonSocial: '',
      taxRegime: SAT_TAX_REGIMES[0],
      postalCode: '',
      csdLoaded: false,
    })),
    catalogConfig: initialCatalogConfig,
    walletConfig: { enabled: false, cashbackPercent: 1 },
  };
}

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { configured, loading, isAuthenticated, organizationId, organization, profile } = useAuth();
  const hydratedOrgIdRef = useRef<string | null>(null);
  const pendingDeleteIdsRef = useRef<Set<string>>(new Set());
  const actorName =
    (profile ? `${profile.first_name} ${profile.last_name}`.trim() : '') ||
    (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('puntual_user_name') : null) ||
    CURRENT_USER;

  const [state, setState] = useState<BusinessState>(() =>
    configured ? buildEmptyBusinessState() : buildDemoBusinessState()
  );
  const [hasMoreSales, setHasMoreSales] = useState(false);
  const [loadingMoreSales, setLoadingMoreSales] = useState(false);
  const [cashShifts, setCashShifts] = useState<CashShiftRecord[]>([]);
  const [securityAuditLogs, setSecurityAuditLogs] = useState<SecurityAuditLogRow[]>([]);

  // Guardar caché aislada por tenant SOLO después de hidratar ese tenant real
  useEffect(() => {
    if (!isAuthenticated || !organizationId || hydratedOrgIdRef.current !== organizationId) return;
    try {
      localStorage.setItem(`${BUSINESS_STORAGE_KEY}_${organizationId}`, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state, isAuthenticated, organizationId]);

  const hydrateFromCloud = useCallback(
    async (orgId: string, isActive?: () => boolean) => {
      const [snap, shifts, auditLogs] = await Promise.all([
        fetchBusinessSnapshot(orgId),
        fetchCashShifts(orgId),
        fetchSecurityAuditLogs(orgId),
      ]);
      if (!snap || (isActive && !isActive())) return;
      setCashShifts(shifts);
      setSecurityAuditLogs(auditLogs);
      const pendingDeletes = pendingDeleteIdsRef.current;
      const inFlight = getPendingEntityIds();

      const mergeWithInFlight = <T extends { id: string }>(remote: T[], local: T[]): T[] => {
        const localById = new Map(local.map((x) => [x.id, x]));
        const out: T[] = [];
        const seen = new Set<string>();
        for (const r of remote) {
          if (pendingDeletes.has(r.id)) continue;
          seen.add(r.id);
          out.push(inFlight.has(r.id) && localById.has(r.id) ? localById.get(r.id)! : r);
        }
        for (const l of local) {
          if (!seen.has(l.id) && inFlight.has(l.id) && !pendingDeletes.has(l.id)) {
            out.unshift(l);
          }
        }
        return out;
      };

      setState((prev) => ({
        ...prev,
        customers: mergeWithInFlight(snap.customers, prev.customers),
        sales: mergeWithInFlight(snap.sales, prev.sales),
        quotes: snap.quotes.filter((q) => !pendingDeletes.has(q.id)),
        promotions: snap.promotions.filter((p) => !pendingDeletes.has(p.id)),
        moneyMovements: snap.moneyMovements,
        cashCuts: mergeWithInFlight(snap.cashCuts, prev.cashCuts),
        invoices: mergeWithInFlight(snap.invoices, prev.invoices),
        bankAccounts: snap.bankAccounts.filter((b) => !pendingDeletes.has(b.id)),
        paymentMethods: snap.paymentMethods.filter((pm) => !pendingDeletes.has(pm.id)),
        bankStatements: snap.bankStatements,
        branchFiscalConfigs:
          snap.branchFiscalConfigs.length > 0 ? snap.branchFiscalConfigs : prev.branchFiscalConfigs,
        catalogConfig: organization?.catalog_config
          ? { ...prev.catalogConfig, ...(organization.catalog_config as Partial<OnlineCatalogConfig>) }
          : prev.catalogConfig,
        walletConfig: organization?.wallet_config
          ? { ...prev.walletConfig, ...(organization.wallet_config as Partial<WalletConfig>) }
          : prev.walletConfig,
        bankTransferInfo: organization?.bank_transfer_info
          ? { ...prev.bankTransferInfo, ...(organization.bank_transfer_info as Partial<BankTransferInfo>) }
          : prev.bankTransferInfo,
      }));
      setHasMoreSales(snap.sales.length >= 200);
      hydratedOrgIdRef.current = orgId;
    },
    [organization?.catalog_config, organization?.wallet_config, organization?.bank_transfer_info]
  );

  // Hidratar negocio limpio por tenant + Realtime desde Supabase
  // Revertir estado optimista local y re-hidratar cuando el usuario descarta un ítem fallido en Outbox
  useEffect(() => {
    const onDismissed = (ev: Event) => {
      const detail = (ev as CustomEvent<{ operation?: string; entityId?: string; orgId?: string }>).detail;
      if (!detail) return;
      if (detail.operation === 'complete_pos_sale' && detail.entityId) {
        setState((prev) => ({
          ...prev,
          sales: prev.sales.filter((s) => s.id !== detail.entityId),
        }));
      }
      if (organizationId && isAuthenticated) {
        void hydrateFromCloud(organizationId);
      }
    };
    window.addEventListener('puntualpos:outbox-dismissed', onDismissed);
    return () => window.removeEventListener('puntualpos:outbox-dismissed', onDismissed);
  }, [organizationId, isAuthenticated, hydrateFromCloud]);

  useEffect(() => {
    if (!configured) return;
    if (loading) return;
    if (!isAuthenticated || !organizationId || !supabase) {
      hydratedOrgIdRef.current = null;
      pendingDeleteIdsRef.current.clear();
      setState(buildDemoBusinessState());
      return;
    }

    let active = true;
    hydratedOrgIdRef.current = null;

    // 1. Iniciar completamente limpio para este tenant (filtrando solo UUIDs reales de su caché)
    try {
      const cached = localStorage.getItem(`${BUSINESS_STORAGE_KEY}_${organizationId}`);
      if (cached) {
        const parsed = JSON.parse(cached) as BusinessState;
        setState({
          ...buildEmptyBusinessState(),
          ...parsed,
          customers: (parsed.customers ?? []).filter((c) => isUuid(c.id)),
          sales: (parsed.sales ?? []).filter((s) => isUuid(s.id)),
          quotes: (parsed.quotes ?? []).filter((q) => isUuid(q.id)),
          promotions: (parsed.promotions ?? []).filter((p) => isUuid(p.id)),
          cashCuts: (parsed.cashCuts ?? []).filter((c) => isUuid(c.id)),
          invoices: (parsed.invoices ?? []).filter((i) => isUuid(i.id)),
          bankAccounts: (parsed.bankAccounts ?? []).filter((b) => isUuid(b.id)),
          paymentMethods: (parsed.paymentMethods ?? []).filter((pm) => isUuid(pm.id)),
          bankStatements: (parsed.bankStatements ?? []).filter((st) => isUuid(st.id)),
        });
      } else {
        setState(buildEmptyBusinessState());
      }
    } catch {
      setState(buildEmptyBusinessState());
    }

    // 2. Hidratar 100% fiel desde Supabase (con debounce anti-tormenta, ahorro en pestaña oculta y reconexión)
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let dirtyWhileHidden = false;
    const hydrate = () => hydrateFromCloud(organizationId, () => active);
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
      .channel(`biz-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'money_movements', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cash_cuts', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cash_register_sessions', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'security_audit_logs', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quotes', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'promotions', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_methods', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bank_accounts', filter: `organization_id=eq.${organizationId}` }, scheduleHydrate)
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
  }, [configured, loading, isAuthenticated, organizationId, hydrateFromCloud]);

  /* ---------------- Clientes ---------------- */
  const addCustomer: BusinessContextValue['addCustomer'] = (payload) => {
    const created: Customer = {
      ...payload,
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `cust-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      walletEnabled: state.walletConfig.enabled,
      walletBalance: 0,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, customers: [created, ...prev.customers] }));
    if (organizationId) void queueCustomerUpsert(organizationId, created);
    return created;
  };

  const updateCustomer: BusinessContextValue['updateCustomer'] = (id, patch) => {
    setState((prev) => {
      const next = prev.customers.map((c) => (c.id === id ? { ...c, ...patch } : c));
      const target = next.find((c) => c.id === id);
      if (organizationId && target) void queueCustomerUpsert(organizationId, target);
      return { ...prev, customers: next };
    });
  };

  const deleteCustomer = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }));
    if (organizationId) {
      const orgId = organizationId;
      void syncCustomerDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const recordCustomerReminder = (id: string) => {
    updateCustomer(id, { lastReminderAt: new Date().toISOString() });
  };

  /* ---------------- Ventas y Cobros ---------------- */
  const addSale: BusinessContextValue['addSale'] = (payload) => {
    const nextNum = state.sales.reduce((m, s) => Math.max(m, s.number), 0) + 1;
    const now = payload.date || new Date().toISOString();
    const initHistory: SaleHistoryEntry[] = [
      ...(payload.deliveryStatus === 'no_entregada'
        ? [
            {
              id: `sh-${Date.now()}-res`,
              date: now,
              user: payload.cashier || CURRENT_USER,
              branch: payload.branch,
              action: 'Apartado de Productos',
              kind: 'reserve' as const,
            },
          ]
        : []),
      {
        id: `sh-${Date.now()}-cre`,
        date: now,
        user: payload.cashier || CURRENT_USER,
        branch: payload.branch,
        action: 'Venta Registrada',
        kind: 'create' as const,
      },
    ];
    const created: SaleRecord = {
      ...payload,
      id: newUuid(),
      number: nextNum,
      history: payload.history && payload.history.length > 0 ? payload.history : initHistory,
    };
    setState((prev) => {
      let generatedMovs: MoneyMovement[] = [];
      if (created.paidAmount > 0) {
        if (created.payments && created.payments.length > 0) {
          generatedMovs = created.payments
            .filter((p) => p.amount > 0)
            .map((p, idx) => ({
              id: `mm-${Date.now()}-${idx}`,
              date: p.date || created.date,
              concept: `Venta #${nextNum}`,
              method: p.method || created.paymentMethod || 'Efectivo',
              type: 'entrada' as const,
              category: 'venta' as const,
              amount: round2(p.amount),
              register: p.register || 'Caja Principal',
              branch: created.branch,
              user: created.cashier,
            }));
        } else {
          generatedMovs = [
            {
              id: `mm-${Date.now()}`,
              date: created.date,
              concept: `Venta #${nextNum}`,
              method: created.paymentMethod || 'Efectivo',
              type: 'entrada' as const,
              category: 'venta' as const,
              amount: created.paidAmount,
              register: 'Caja Principal',
              branch: created.branch,
              user: created.cashier,
            },
          ];
        }
      }
      const nextMovs = generatedMovs.length > 0 ? [...generatedMovs, ...prev.moneyMovements] : prev.moneyMovements;

      // Acumular monedero si está activo y cumple compra mínima
      const meetsWalletMin =
        !prev.walletConfig.minPurchaseEnabled ||
        created.paidAmount >= (prev.walletConfig.minPurchaseAmount ?? 0);
      const nextCustomers =
        created.customerId && prev.walletConfig.enabled && created.paidAmount > 0 && meetsWalletMin
          ? prev.customers.map((c) =>
              c.id === created.customerId && c.walletEnabled
                ? { ...c, walletBalance: round2(c.walletBalance + (created.paidAmount * prev.walletConfig.cashbackPercent) / 100) }
                : c
            )
          : prev.customers;

      return {
        ...prev,
        sales: [created, ...prev.sales],
        moneyMovements: nextMovs,
        customers: nextCustomers,
      };
    });
    if (organizationId) void syncSaleCreate(organizationId, created);
    return created;
  };

  const completePosSaleAtomic: BusinessContextValue['completePosSaleAtomic'] = (payload, options) => {
    const nextNum = state.sales.reduce((m, s) => Math.max(m, s.number), 0) + 1;
    const now = payload.date || new Date().toISOString();
    const saleId = newUuid();
    const wantsInvoice = Boolean(options?.wantsInvoice);
    const registerName = options?.registerName || payload.payments?.[0]?.register || 'Caja Principal';

    const initHistory: SaleHistoryEntry[] = [
      ...(payload.deliveryStatus === 'no_entregada'
        ? [
            {
              id: `sh-${Date.now()}-res`,
              date: now,
              user: payload.cashier || actorName,
              branch: payload.branch,
              action: 'Apartado de Productos',
              kind: 'reserve' as const,
            },
          ]
        : []),
      {
        id: `sh-${Date.now()}-cre`,
        date: now,
        user: payload.cashier || actorName,
        branch: payload.branch,
        action: 'Venta Registrada',
        kind: 'create' as const,
      },
    ];

    const created: SaleRecord = {
      ...payload,
      id: saleId,
      number: nextNum,
      history: payload.history && payload.history.length > 0 ? payload.history : initHistory,
    };

    // Actualización optimista local inmediata (respaldada por Outbox ACID en IndexedDB)
    setState((prev) => {
      let generatedMovs: MoneyMovement[] = [];
      if (created.paidAmount > 0) {
        if (created.payments && created.payments.length > 0) {
          generatedMovs = created.payments
            .filter((p) => p.amount > 0)
            .map((p, idx) => ({
              id: `mm-${Date.now()}-${idx}`,
              date: p.date || created.date,
              concept: `Venta #${nextNum}`,
              method: p.method || created.paymentMethod || 'Efectivo',
              type: 'entrada' as const,
              category: 'venta' as const,
              amount: round2(p.amount),
              register: p.register || registerName,
              branch: created.branch,
              user: created.cashier || actorName,
            }));
        } else {
          generatedMovs = [
            {
              id: `mm-${Date.now()}`,
              date: created.date,
              concept: `Venta #${nextNum}`,
              method: created.paymentMethod || 'Efectivo',
              type: 'entrada' as const,
              category: 'venta' as const,
              amount: created.paidAmount,
              register: registerName,
              branch: created.branch,
              user: created.cashier || actorName,
            },
          ];
        }
      }
      const nextMovs = generatedMovs.length > 0 ? [...generatedMovs, ...prev.moneyMovements] : prev.moneyMovements;
      const walletRedeemed = round2(
        (created.payments || [])
          .filter((p) => (p.method || '').toLowerCase().includes('monedero'))
          .reduce((s, p) => s + p.amount, 0)
      );
      const netCashbackBase = Math.max(0, round2(created.paidAmount - walletRedeemed));
      const wc = prev.walletConfig;
      const branchAllowed = !wc.limitBranchesEnabled || !wc.allowedBranches?.length || wc.allowedBranches.includes(created.branch);
      const meetsWalletMin = !wc.minPurchaseEnabled || created.paidAmount >= (wc.minPurchaseAmount ?? 0);
      const nextCustomers = created.customerId
        ? prev.customers.map((c) => {
            if (c.id !== created.customerId) return c;
            let nextBal = Math.max(0, round2(c.walletBalance - walletRedeemed));
            const priceListAllowed =
              !wc.limitPriceListsEnabled ||
              !wc.allowedPriceLists?.length ||
              wc.allowedPriceLists.includes(c.priceList || 'Público');
            if (wc.enabled && c.walletEnabled && netCashbackBase > 0 && meetsWalletMin && branchAllowed && priceListAllowed) {
              // Evaluar reglas especiales por producto si existen
              let earned = 0;
              if (wc.specialProductEnabled && wc.specialProductPercents && Object.keys(wc.specialProductPercents).length > 0) {
                for (const it of created.items) {
                  const pct = wc.specialProductPercents[it.productId] ?? wc.cashbackPercent;
                  earned += (it.unitPrice * it.quantity * pct) / 100;
                }
                if (created.total > 0 && walletRedeemed > 0) {
                  earned = earned * (netCashbackBase / created.total);
                }
              } else {
                earned = (netCashbackBase * wc.cashbackPercent) / 100;
              }
              nextBal = round2(nextBal + Math.max(0, earned));
            }
            return { ...c, walletBalance: nextBal };
          })
        : prev.customers;

      return {
        ...prev,
        sales: [created, ...prev.sales],
        moneyMovements: nextMovs,
        customers: nextCustomers,
      };
    });

    if (organizationId) {
      const rpcPayments =
        created.paidAmount > 0
          ? created.payments && created.payments.length > 0
            ? created.payments.map((p) => ({
                amount: round2(p.amount),
                method: p.method || created.paymentMethod || 'Efectivo',
                registerName: p.register || registerName,
              }))
            : [{ amount: created.paidAmount, method: created.paymentMethod || 'Efectivo', registerName }]
          : [];

      void queueAtomicPosSale(
        organizationId,
        {
          saleId: created.id,
          branchName: created.branch,
          registerName,
          customerId: created.customerId,
          customerName: created.customerName,
          paymentStatus: created.paymentStatus,
          deliveryStatus: created.deliveryStatus,
          deliveryMethod: created.deliveryMethod ?? 'retiro',
          deliveryAddress: created.deliveryAddress,
          channel: created.channel,
          cashierName: created.cashier || actorName,
          sellerName: created.seller,
          paymentMethod: created.paymentMethod,
          subtotal: created.subtotal,
          discount: created.discount,
          total: created.total,
          paidAmount: created.paidAmount,
          dueDate: created.dueDate,
          notes: created.notes,
          wantsInvoice,
          items: created.items,
          payments: rpcPayments,
          allowOfflineOversell: !isBrowserOnline(),
          prescriptionData: created.prescriptionData ?? null,
        },
        `Venta #${nextNum} · $${created.total.toFixed(2)}`
      );
    }

    return created;
  };

  const registerSalePayment: BusinessContextValue['registerSalePayment'] = (
    saleId,
    amount,
    method,
    register = 'Caja Principal',
    fromPortal = false,
    proofFileName
  ) => {
    const cleanAmt = round2(Math.max(0, amount));
    if (cleanAmt <= 0) return;
    const now = new Date().toISOString();

    setState((prev) => {
      const target = prev.sales.find((s) => s.id === saleId);
      if (!target) return prev;
      const newPaid = round2(Math.min(target.total, target.paidAmount + cleanAmt));
      const newStatus: SalePaymentStatus = newPaid >= target.total - 0.01 ? 'pagada' : 'deuda_pendiente';
      const payRec: SalePayment = {
        id: `sp-${Date.now()}`,
        date: now,
        amount: cleanAmt,
        method,
        register,
        fromPortal,
        proofFileName,
      };

      const mov: MoneyMovement = {
        id: `mm-${Date.now()}`,
        date: now,
        concept: `Cobro Venta #${target.number}${fromPortal ? ' (Portal)' : ''}`,
        method,
        type: 'entrada',
        category: 'cobro',
        amount: cleanAmt,
        register,
        branch: target.branch,
        user: fromPortal ? target.customerName : actorName,
      };

      const updatedSale: SaleRecord = {
        ...target,
        paidAmount: newPaid,
        paymentStatus: newStatus,
        payments: [payRec, ...target.payments],
        history: [
          {
            id: `shp-${Date.now()}`,
            date: now,
            user: fromPortal ? target.customerName : actorName,
            branch: target.branch,
            action: `Cobro registrado por $${cleanAmt.toFixed(2)} (${method})`,
            kind: 'payment' as const,
          },
          ...(target.history ?? [
            {
              id: `sh-${target.id}-init`,
              date: target.date,
              user: target.cashier || CURRENT_USER,
              branch: target.branch,
              action: 'Venta Registrada',
              kind: 'create' as const,
            },
          ]),
        ],
      };

      if (organizationId) {
        void queueAtomicSalePayment(
          organizationId,
          {
            saleId,
            amount: cleanAmt,
            method,
            registerName: register,
            userName: fromPortal ? target.customerName : actorName,
            fromPortal,
            proofFileName,
          },
          `Cobro Venta #${target.number} ($${cleanAmt.toFixed(2)})`
        );
      }

      return {
        ...prev,
        sales: prev.sales.map((s) => (s.id === saleId ? updatedSale : s)),
        moneyMovements: [mov, ...prev.moneyMovements],
      };
    });
  };

  const registerCustomerBulkPayment: BusinessContextValue['registerCustomerBulkPayment'] = (
    customerId,
    amount,
    method,
    register = 'Caja Principal'
  ) => {
    let remaining = round2(Math.max(0, amount));
    if (remaining <= 0) return;
    const now = new Date().toISOString();

    setState((prev) => {
      const newMovs: MoneyMovement[] = [];
      const updatedSales = prev.sales.map((s) => {
        if (s.customerId !== customerId || remaining <= 0) return s;
        const debt = round2(s.total - s.paidAmount);
        if (debt <= 0) return s;
        const apply = round2(Math.min(debt, remaining));
        remaining = round2(remaining - apply);
        const newPaid = round2(s.paidAmount + apply);
        const newStatus: SalePaymentStatus = newPaid >= s.total - 0.01 ? 'pagada' : 'deuda_pendiente';
        const newMov: MoneyMovement = {
          id: `mm-${Date.now()}-${s.number}`,
          date: now,
          concept: `Cobro Venta #${s.number}`,
          method,
          type: 'entrada',
          category: 'cobro',
          amount: apply,
          register,
          branch: s.branch,
          user: actorName,
        };
        const payRec: SalePayment = {
          id: `sp-${Date.now()}-${s.number}`,
          date: now,
          amount: apply,
          method,
          register,
        };
        newMovs.push(newMov);
        const existingHistory = s.history ?? [
          {
            id: `sh-${s.id}-init`,
            date: s.date,
            user: s.cashier || actorName,
            branch: s.branch,
            action: s.deliveryStatus === 'no_entregada' ? 'Pedido Registrado' : 'Venta Registrada',
            kind: 'create' as const,
          },
        ];
        const updatedSale: SaleRecord = {
          ...s,
          paidAmount: newPaid,
          paymentStatus: newStatus,
          payments: [payRec, ...s.payments],
          history: [
            {
              id: `shp-${Date.now()}-${s.number}`,
              date: now,
              user: actorName,
              branch: s.branch,
              action: `Abono registrado: $${apply.toFixed(2)} (${method})`,
              kind: 'payment',
            },
            ...existingHistory,
          ],
        };
        if (organizationId) {
          void queueAtomicSalePayment(
            organizationId,
            {
              saleId: s.id,
              amount: apply,
              method,
              registerName: register,
              userName: actorName,
            },
            `Abono Venta #${s.number} ($${apply.toFixed(2)})`
          );
        }
        return updatedSale;
      });

      return {
        ...prev,
        sales: updatedSales,
        moneyMovements: [...newMovs, ...prev.moneyMovements],
      };
    });
  };

  const updateSale: BusinessContextValue['updateSale'] = (id, patch, historyAction) => {
    const existing = state.sales.find((s) => s.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const merged: SaleRecord = { ...existing, ...patch };
    // Recalcular paymentStatus si cambió el total
    if (patch.total !== undefined || patch.paidAmount !== undefined) {
      const paid = merged.paidAmount;
      const total = merged.total;
      merged.paymentStatus =
        paid >= total - 0.01
          ? 'pagada'
          : paid > 0
            ? 'deuda_pendiente'
            : existing.paymentStatus === 'deuda_pendiente'
              ? 'deuda_pendiente'
              : 'impaga';
    }
    const existingHistory = existing.history ?? [
      {
        id: `sh-${existing.id}-init`,
        date: existing.date,
        user: existing.cashier || actorName,
        branch: existing.branch,
        action: existing.deliveryStatus === 'no_entregada' ? 'Pedido Registrado' : 'Venta Registrada',
        kind: 'create' as const,
      },
    ];
    // Construir descripción automática si no se pasó historyAction explícita
    let resolvedAction = historyAction;
    if (!resolvedAction) {
      const parts: string[] = [];
      if (patch.total !== undefined && patch.total !== existing.total) {
        parts.push(`Total $${existing.total.toFixed(2)} → $${patch.total.toFixed(2)}`);
      }
      if (patch.customerName !== undefined && patch.customerName !== existing.customerName) {
        parts.push(`Cliente: ${patch.customerName}`);
      }
      if (patch.deliveryMethod !== undefined && patch.deliveryMethod !== existing.deliveryMethod) {
        parts.push(`Entrega: ${patch.deliveryMethod === 'envio' ? 'Envío a domicilio' : 'Retiro en tienda'}`);
      }
      if (patch.deliveryAddress !== undefined && patch.deliveryAddress !== existing.deliveryAddress) {
        parts.push(`Dirección actualizada`);
      }
      if (patch.seller !== undefined && patch.seller !== existing.seller) {
        parts.push(`Vendedor: ${patch.seller || 'Sin asignar'}`);
      }
      if (patch.notes !== undefined && patch.notes !== existing.notes) {
        parts.push(`Nota actualizada`);
      }
      if (parts.length > 0) {
        resolvedAction = `Edición: ${parts.join(' · ')}`;
      }
    }
    merged.history = resolvedAction
      ? [
          {
            id: `sh-${Date.now()}`,
            date: now,
            user: actorName,
            branch: merged.branch,
            action: resolvedAction,
            kind: 'edit',
          },
          ...existingHistory,
        ]
      : existingHistory;

    setState((prev) => {
      // Si la venta fue editada y tenía un movimiento de caja abierto (sin corte) de esa venta, sincronizar su monto para que POS/Caja refleje el cambio
      const nextMovs =
        patch.total !== undefined && patch.total !== existing.total && merged.paymentStatus === 'pagada'
          ? prev.moneyMovements.map((m) =>
              !m.cutId && m.concept === `Venta #${existing.number}` && m.category === 'venta'
                ? { ...m, amount: merged.total }
                : m
            )
          : prev.moneyMovements;
      return {
        ...prev,
        sales: prev.sales.map((s) => (s.id === id ? merged : s)),
        moneyMovements: nextMovs,
      };
    });
    if (organizationId) void queueSaleUpdate(organizationId, merged);
  };

  const addSaleComment = (id: string, comment: string) => {
    const clean = comment.trim();
    if (!clean) return;
    const existing = state.sales.find((s) => s.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    const existingHistory = existing.history ?? [
      {
        id: `sh-${existing.id}-init`,
        date: existing.date,
        user: existing.cashier || actorName,
        branch: existing.branch,
        action: existing.deliveryStatus === 'no_entregada' ? 'Pedido Registrado' : 'Venta Registrada',
        kind: 'create' as const,
      },
    ];
    const updated: SaleRecord = {
      ...existing,
      history: [
        {
          id: `shc-${Date.now()}`,
          date: now,
          user: actorName,
          branch: existing.branch,
          action: clean,
          kind: 'comment',
        },
        ...existingHistory,
      ],
    };
    setState((prev) => ({
      ...prev,
      sales: prev.sales.map((s) => (s.id === id ? updated : s)),
    }));
    if (organizationId) void queueSaleUpdate(organizationId, updated);
  };

  const deleteSale: BusinessContextValue['deleteSale'] = async (id) => {
    const target = state.sales.find((s) => s.id === id);
    if (!target) return { ok: false, error: 'Venta no encontrada.' };

    // Validación fiscal local inmediata
    if (target.invoiceId) {
      const inv = state.invoices.find((i) => i.id === target.invoiceId);
      if (inv && inv.status !== 'Cancelada') {
        return {
          ok: false,
          error: 'Esta venta tiene una factura CFDI activa. Cancela primero la factura antes de eliminarla.',
        };
      }
    }

    // Validación de corte cerrado local
    const hasClosedMovement = state.moneyMovements.some(
      (m) =>
        Boolean(m.cutId) &&
        (m.concept === `Venta #${target.number}` || m.concept.startsWith(`Cobro Venta #${target.number}`))
    );
    if (hasClosedMovement) {
      return {
        ok: false,
        error: 'Esta venta ya pertenece a un corte de caja cerrado. Usa "Devolución" para registrar la salida de dinero sin alterar el corte histórico.',
      };
    }

    pendingDeleteIdsRef.current.add(id);
    if (organizationId) {
      const res = await rpcCancelOrReturnSale(organizationId, {
        saleId: id,
        mode: 'delete',
        userName: actorName,
      });
      pendingDeleteIdsRef.current.delete(id);
      if (!res.ok) return res;
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }

    setState((prev) => {
      const nextMovs = prev.moneyMovements.filter(
        (m) =>
          m.concept !== `Venta #${target.number}` &&
          !m.concept.startsWith(`Cobro Venta #${target.number}`)
      );
      return {
        ...prev,
        sales: prev.sales.filter((s) => s.id !== id),
        moneyMovements: nextMovs,
      };
    });
    return { ok: true };
  };

  const returnSale: BusinessContextValue['returnSale'] = async (id, reason, registerName) => {
    const target = state.sales.find((s) => s.id === id);
    if (!target) return { ok: false, error: 'Venta no encontrada.' };

    if (organizationId) {
      const res = await rpcCancelOrReturnSale(organizationId, {
        saleId: id,
        mode: 'return',
        userName: actorName,
        reason,
      });
      if (!res.ok) return res;
    }

    const now = new Date().toISOString();
    setState((prev) => {
      const refundMov: MoneyMovement[] =
        target.paidAmount > 0
          ? [
              {
                id: `mm-${Date.now()}-ret`,
                date: now,
                concept: `Devolución Venta #${target.number}${reason ? ` · ${reason}` : ''}`,
                method: target.paymentMethod || 'Efectivo',
                type: 'salida',
                category: 'devolucion',
                amount: -Math.abs(target.paidAmount),
                register: registerName || target.payments?.[0]?.register || 'Caja Principal',
                branch: target.branch,
                user: actorName,
              },
            ]
          : [];
      return {
        ...prev,
        moneyMovements: [...refundMov, ...prev.moneyMovements],
        sales: prev.sales.map((s) =>
          s.id === id
            ? {
                ...s,
                deliveryStatus: 'no_entregada',
                paidAmount: 0,
                paymentStatus: 'impaga',
                history: [
                  {
                    id: `shr-${Date.now()}`,
                    date: now,
                    user: actorName,
                    branch: s.branch,
                    action: `Devolución registrada${reason ? `: ${reason}` : ''}`,
                    kind: 'edit',
                  },
                  ...(s.history ?? []),
                ],
              }
            : s
        ),
      };
    });
    return { ok: true };
  };

  const loadMoreSales = async () => {
    if (!organizationId || loadingMoreSales || !hasMoreSales) return;
    setLoadingMoreSales(true);
    try {
      const res = await fetchMoreSalesPage(organizationId, state.sales.length, 100);
      setHasMoreSales(res.hasMore);
      if (res.sales.length > 0) {
        setState((prev) => {
          const existingIds = new Set(prev.sales.map((s) => s.id));
          const fresh = res.sales.filter((s) => !existingIds.has(s.id));
          return fresh.length > 0 ? { ...prev, sales: [...prev.sales, ...fresh] } : prev;
        });
      }
    } finally {
      setLoadingMoreSales(false);
    }
  };

  const markSaleDelivered = (saleId: string, delivered = true) => {
    const existing = state.sales.find((s) => s.id === saleId);
    if (!existing) return;
    const now = new Date().toISOString();
    const existingHistory = existing.history ?? [
      {
        id: `sh-${existing.id}-init`,
        date: existing.date,
        user: existing.cashier || actorName,
        branch: existing.branch,
        action: existing.deliveryStatus === 'no_entregada' ? 'Pedido Registrado' : 'Venta Registrada',
        kind: 'create' as const,
      },
    ];
    const updated: SaleRecord = {
      ...existing,
      deliveryStatus: delivered ? 'entregada' : 'no_entregada',
      history: [
        {
          id: `shd-${Date.now()}`,
          date: now,
          user: actorName,
          branch: existing.branch,
          action: delivered ? 'Productos Entregados' : 'Entrega revertida a No Entregados',
          kind: 'deliver',
        },
        ...existingHistory,
      ],
    };
    setState((prev) => ({
      ...prev,
      sales: prev.sales.map((s) => (s.id === saleId ? updated : s)),
    }));
    if (organizationId) {
      void queueDeliverSaleOrder(
        organizationId,
        { saleId, delivered, userName: actorName },
        `${delivered ? 'Entrega' : 'Reversión'} Pedido #${existing.number}`
      );
    }
  };

  /* ---------------- Cotizaciones ---------------- */
  const addQuote: BusinessContextValue['addQuote'] = (payload) => {
    const nextNum = state.quotes.reduce((m, q) => Math.max(m, q.number), 0) + 1;
    const now = new Date().toISOString();
    const created: QuoteRecord = {
      ...payload,
      id: newUuid(),
      number: nextNum,
      history: [
        { id: `qh-${Date.now()}`, date: now, user: actorName, branch: payload.branch, action: 'Cotización Registrada' },
      ],
    };
    setState((prev) => ({ ...prev, quotes: [created, ...prev.quotes] }));
    if (organizationId) void queueQuoteUpsert(organizationId, created);
    return created;
  };

  const updateQuote: BusinessContextValue['updateQuote'] = (id, patch) => {
    setState((prev) => {
      const next = prev.quotes.map((q) => (q.id === id ? { ...q, ...patch } : q));
      const target = next.find((q) => q.id === id);
      if (organizationId && target) void queueQuoteUpsert(organizationId, target);
      return { ...prev, quotes: next };
    });
  };

  const addQuoteComment = (id: string, comment: string) => {
    const clean = comment.trim();
    if (!clean) return;
    setState((prev) => {
      const next = prev.quotes.map((q) =>
        q.id === id
          ? {
              ...q,
              history: [
                { id: `qhc-${Date.now()}`, date: new Date().toISOString(), user: CURRENT_USER, branch: q.branch, action: clean },
                ...q.history,
              ],
            }
          : q
      );
      const target = next.find((q) => q.id === id);
      if (organizationId && target) void queueQuoteUpsert(organizationId, target);
      return { ...prev, quotes: next };
    });
  };

  const convertQuoteToSale = (id: string, folioOverride?: string, registerName?: string): SaleRecord | null => {
    const target = state.quotes.find((q) => q.id === id);
    if (!target || target.status === 'vendida') return null;
    const sale = completePosSaleAtomic({
      folio: folioOverride,
      branch: target.branch,
      date: new Date().toISOString(),
      customerId: target.customerId,
      customerName: target.customerName || 'Público en General',
      paymentStatus: 'pagada',
      deliveryStatus: 'entregada',
      channel: 'Cotización',
      cashier: actorName,
      seller: target.seller,
      paymentMethod: 'Efectivo',
      items: target.items,
      subtotal: target.subtotal,
      discount: target.discount,
      total: target.total,
      paidAmount: target.total,
      payments: [
        {
          id: `sp-${Date.now()}`,
          date: new Date().toISOString(),
          amount: target.total,
          method: 'Efectivo',
          register: registerName || 'Caja Principal',
        },
      ],
    }, { registerName });
    setState((prev) => {
      const nextQuotes = prev.quotes.map((q) =>
        q.id === id
          ? {
              ...q,
              status: 'vendida' as const,
              convertedSaleId: sale.id,
              history: [
                {
                  id: `qh-${Date.now()}`,
                  date: new Date().toISOString(),
                  user: actorName,
                  branch: q.branch,
                  action: `Convertida en Venta #${sale.number}`,
                },
                ...q.history,
              ],
            }
          : q
      );
      const updated = nextQuotes.find((q) => q.id === id);
      if (organizationId && updated) void queueQuoteUpsert(organizationId, updated);
      return { ...prev, quotes: nextQuotes };
    });
    return sale;
  };

  const deleteQuote = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({ ...prev, quotes: prev.quotes.filter((q) => q.id !== id) }));
    if (organizationId) {
      const orgId = organizationId;
      void syncQuoteDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  /* ---------------- Promociones ---------------- */
  const addPromotion: BusinessContextValue['addPromotion'] = (payload) => {
    const created: Promotion = {
      ...payload,
      id: newUuid(),
      createdBy: actorName,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, promotions: [created, ...prev.promotions] }));
    if (organizationId) void queuePromotionUpsert(organizationId, created);
    return created;
  };

  const finishPromotion = (id: string) => {
    setState((prev) => {
      const next = prev.promotions.map((p) => (p.id === id ? { ...p, status: 'finalizada' as const } : p));
      const target = next.find((p) => p.id === id);
      if (organizationId && target) void queuePromotionUpsert(organizationId, target);
      return { ...prev, promotions: next };
    });
  };

  const deletePromotion = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({ ...prev, promotions: prev.promotions.filter((p) => p.id !== id) }));
    if (organizationId) {
      const orgId = organizationId;
      void syncPromotionDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  /* ---------------- Caja y Cortes ---------------- */
  const getActiveShift: BusinessContextValue['getActiveShift'] = (branch, registerName = 'Caja Principal') => {
    return (
      cashShifts.find(
        (s) => s.status === 'open' && s.branch === branch && s.registerName === registerName
      ) ?? null
    );
  };

  const getUserOpenShift: BusinessContextValue['getUserOpenShift'] = (userNameOrId) => {
    const target = (userNameOrId || actorName).trim().toLowerCase();
    return (
      cashShifts.find(
        (s) =>
          s.status === 'open' &&
          (s.openedByUserId === userNameOrId || s.openedByName.trim().toLowerCase() === target)
      ) ?? null
    );
  };

  const logSecurityEvent: BusinessContextValue['logSecurityEvent'] = (entry) => {
    const record: SecurityAuditLogRow = {
      ...entry,
      id: newUuid(),
      createdAt: new Date().toISOString(),
    };
    setSecurityAuditLogs((prev) => [record, ...prev].slice(0, 200));
    if (organizationId) {
      void syncSecurityAuditLogInsert(organizationId, entry);
    }
  };

  const heartbeatShift: BusinessContextValue['heartbeatShift'] = (sessionId) => {
    if (!organizationId || !sessionId || !isBrowserOnline()) return;
    void rpcHeartbeatCashShift(organizationId, sessionId, getOrCreateDeviceId());
  };

  const forceCloseCashShift: BusinessContextValue['forceCloseCashShift'] = async ({
    sessionId,
    actorName: forcedBy,
    reason,
  }) => {
    const who = forcedBy || actorName;
    const target = cashShifts.find((s) => s.id === sessionId);
    if (!target) return { ok: false, error: 'Turno no encontrado.' };

    if (organizationId) {
      const res = await rpcForceCloseCashShift(organizationId, {
        sessionId,
        actorName: who,
        reason,
      });
      if (!res.ok) return res;
    }

    const now = new Date().toISOString();
    setCashShifts((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              status: 'closed',
              closedByName: who,
              closingNotes: reason,
              forcedClosed: true,
              forcedByName: who,
              closedAt: now,
            }
          : s
      )
    );

    if (!organizationId) {
      logSecurityEvent({
        branchName: target.branch,
        registerName: target.registerName,
        shiftId: sessionId,
        action: 'force_close_shift',
        severity: 'critical',
        actorName: who,
        authorizedByName: who,
        reason,
        details: { openedBy: target.openedByName, openedAt: target.openedAt },
      });
    }

    return { ok: true };
  };

  const openCashShift: BusinessContextValue['openCashShift'] = async ({
    branch,
    registerName = 'Caja Principal',
    openingCash,
    notes,
    userName,
    requireOnline = true,
    oneShiftPerUser = true,
    masterOverrideBy,
  }) => {
    const existing = getActiveShift(branch, registerName);
    if (existing) {
      return {
        ok: false,
        error: `Ya existe un turno abierto en ${registerName} (${branch}) por ${existing.openedByName}${
          existing.deviceLabel ? ` (${existing.deviceLabel})` : ''
        }.`,
      };
    }

    const who = userName || actorName;

    if (oneShiftPerUser && !masterOverrideBy) {
      const otherOpen = cashShifts.find(
        (s) =>
          s.status === 'open' &&
          (s.openedByName.trim().toLowerCase() === who.trim().toLowerCase()) &&
          (s.branch !== branch || s.registerName !== registerName)
      );
      if (otherOpen) {
        return {
          ok: false,
          error: `Ya tienes un turno abierto en ${otherOpen.registerName} (${otherOpen.branch}). Ciérralo antes de abrir otra caja.`,
        };
      }
    }

    if (organizationId && requireOnline && !isBrowserOnline()) {
      return {
        ok: false,
        error:
          'Se requiere conexión a internet para aperturar la caja y evitar aperturas duplicadas en otra computadora.',
      };
    }

    const cleanCash = round2(Math.max(0, openingCash));
    const sessionId = newUuid();
    const now = new Date().toISOString();
    const deviceId = getOrCreateDeviceId();
    const deviceLabel = getDeviceLabel();

    if (organizationId && isBrowserOnline()) {
      const res = await rpcOpenCashShift(organizationId, {
        sessionId,
        branchName: branch,
        registerName,
        userName: who,
        openingCash: cleanCash,
        notes,
        deviceId,
        deviceLabel,
        masterOverrideBy,
      });
      if (!res.ok) return res;
    }

    const created: CashShiftRecord = {
      id: sessionId,
      branch,
      registerName,
      status: 'open',
      openedByName: who,
      openingCash: cleanCash,
      openingNotes: notes?.trim() || undefined,
      openedAt: now,
      deviceId,
      deviceLabel,
      lastSeenAt: now,
      conflictStatus: organizationId && !isBrowserOnline() ? 'offline_conflict' : 'none',
    };

    setCashShifts((prev) => [created, ...prev]);

    if (cleanCash > 0) {
      const initMov: MoneyMovement = {
        id: `mm-${Date.now()}-open`,
        date: now,
        concept: 'Apertura de turno (Fondo inicial)',
        method: 'Efectivo',
        type: 'entrada',
        category: 'inicio',
        amount: cleanCash,
        register: registerName,
        branch,
        user: who,
      };
      setState((prev) => ({ ...prev, moneyMovements: [initMov, ...prev.moneyMovements] }));
    }

    logSecurityEvent({
      branchName: branch,
      registerName,
      shiftId: sessionId,
      action: cleanCash === 0 ? 'open_shift_zero_cash' : 'open_shift',
      severity: cleanCash === 0 ? 'warning' : 'info',
      actorName: who,
      authorizedByName: masterOverrideBy,
      reason: notes?.trim() || (cleanCash === 0 ? 'Apertura sin fondo inicial ($0.00)' : undefined),
      details: { openingCash: cleanCash, deviceLabel },
    });

    return { ok: true, shift: created };
  };

  const addCashMovement: BusinessContextValue['addCashMovement'] = (
    kind,
    amount,
    reason,
    branch = 'Sucursal Centro',
    options
  ) => {
    const clean = round2(Math.max(0, amount));
    if (clean <= 0) return;
    const mov: MoneyMovement = {
      id: `mm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: new Date().toISOString(),
      concept: reason.trim() || (kind === 'ingreso' ? 'Ingreso de efectivo a caja' : 'Retiro de efectivo de caja'),
      method: options?.method || 'Efectivo',
      type: kind === 'ingreso' ? 'entrada' : 'salida',
      category: options?.category || kind,
      amount: kind === 'ingreso' ? clean : -clean,
      register: options?.register || 'Caja Principal',
      branch,
      user: options?.user || actorName,
    };
    setState((prev) => ({ ...prev, moneyMovements: [mov, ...prev.moneyMovements] }));
    if (organizationId) void queueCashMovementInsert(organizationId, mov);
  };

  const createCashCut: BusinessContextValue['createCashCut'] = (
    lines,
    withdrawnAtCut,
    comments,
    branch = 'Sucursal Centro',
    registerName = 'Caja Principal'
  ) => {
    const now = new Date().toISOString();
    const expectedTotal = round2(lines.reduce((s, l) => s + l.expected, 0));
    const countedTotal = round2(lines.reduce((s, l) => s + l.counted, 0));
    const differenceTotal = round2(countedTotal - expectedTotal);
    const cashLine = lines.find((l) => l.method === 'Efectivo');
    const remainingCash = round2(Math.max(0, (cashLine?.counted ?? 0) - withdrawnAtCut));
    const cutId = newUuid();
    const targetRegister = registerName || 'Caja Principal';

    const cut: CashCut = {
      id: cutId,
      date: now,
      register: targetRegister,
      branch,
      user: actorName,
      expectedTotal,
      countedTotal,
      differenceTotal,
      initialCash: cashLine?.expected ?? 0,
      withdrawnAtCut: round2(Math.max(0, withdrawnAtCut)),
      remainingCash,
      comments: comments?.trim() || undefined,
      lines,
    };

    setState((prev) => {
      // Asociar SOLO movimientos abiertos de ESTA sucursal y ESTA caja al corte
      const tagged = prev.moneyMovements.map((m) =>
        !m.cutId && m.branch === branch && m.register === targetRegister ? { ...m, cutId } : m
      );
      const extra: MoneyMovement[] = [];
      if (withdrawnAtCut > 0) {
        extra.push({
          id: `mm-${Date.now()}-w`,
          date: now,
          concept: 'Retiro por Corte en Caja',
          method: 'Efectivo',
          type: 'salida',
          category: 'corte',
          amount: -round2(withdrawnAtCut),
          register: targetRegister,
          branch,
          user: actorName,
          cutId,
        });
      }
      extra.unshift({
        id: `mm-${Date.now()}-init`,
        date: now,
        concept: 'Efectivo al inicio',
        method: 'Efectivo',
        type: 'entrada',
        category: 'inicio',
        amount: remainingCash,
        register: targetRegister,
        branch,
        user: actorName,
      });

      if (organizationId) {
        void queueAtomicCashCut(organizationId, cut);
        void rpcCloseCashShift(organizationId, {
          branchName: branch,
          registerName: cut.register,
          userName: actorName,
          closingCash: cashLine?.counted ?? countedTotal,
          expectedCash: cashLine?.expected ?? expectedTotal,
          differenceTotal,
          notes: comments,
          cashCutId: cutId,
        });
      }

      setCashShifts((prevShifts) =>
        prevShifts.map((s) =>
          s.status === 'open' && s.branch === branch && s.registerName === cut.register
            ? {
                ...s,
                status: 'closed',
                closedByName: actorName,
                closingCash: cashLine?.counted ?? countedTotal,
                expectedCash: cashLine?.expected ?? expectedTotal,
                differenceTotal,
                closingNotes: comments?.trim() || undefined,
                cashCutId: cutId,
                closedAt: now,
              }
            : s
        )
      );

      return {
        ...prev,
        cashCuts: [cut, ...prev.cashCuts],
        moneyMovements: [...extra, ...tagged],
      };
    });

    return cut;
  };

  const deleteCashCut = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({
      ...prev,
      cashCuts: prev.cashCuts.filter((c) => c.id !== id),
    }));
    if (organizationId) {
      const orgId = organizationId;
      void syncCashCutDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  /* ---------------- Facturas ---------------- */
  const emitInvoice: BusinessContextValue['emitInvoice'] = (payload) => {
    const nextNum = 15151 + state.invoices.length;
    const uuid = `${Date.now().toString(16).toUpperCase()}-4A1B-9C2D-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
    const created: InvoiceRecord = {
      ...payload,
      id: newUuid(),
      folio: `F${nextNum}`,
      uuid,
    };
    setState((prev) => ({
      ...prev,
      invoices: [created, ...prev.invoices],
      sales: prev.sales.map((s) => (created.saleIds.includes(s.id) ? { ...s, invoiceId: created.id } : s)),
    }));
    if (organizationId) void queueAtomicEmitInvoice(organizationId, created);
    return created;
  };

  const cancelInvoice = (id: string) => {
    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.map((i) => (i.id === id ? { ...i, status: 'Cancelada' } : i)),
      sales: prev.sales.map((s) => (s.invoiceId === id ? { ...s, invoiceId: undefined } : s)),
    }));
    if (organizationId) void syncInvoiceCancel(organizationId, id);
  };

  const updateBranchFiscalConfig: BusinessContextValue['updateBranchFiscalConfig'] = (branch, patch) => {
    if (organizationId) void syncBranchFiscalUpdate(organizationId, branch, patch);
    setState((prev) => {
      const exists = prev.branchFiscalConfigs.some((cfg) => cfg.branch === branch);
      if (!exists) {
        return {
          ...prev,
          branchFiscalConfigs: [
            ...prev.branchFiscalConfigs,
            {
              branch,
              rfc: '',
              razonSocial: '',
              taxRegime: SAT_TAX_REGIMES[0],
              postalCode: '',
              csdLoaded: false,
              ...patch,
            },
          ],
        };
      }
      return {
        ...prev,
        branchFiscalConfigs: prev.branchFiscalConfigs.map((cfg) =>
          cfg.branch === branch ? { ...cfg, ...patch } : cfg
        ),
      };
    });
  };

  /* ---------------- Bancos y Métodos de Pago ---------------- */
  const addBankAccount: BusinessContextValue['addBankAccount'] = (payload) => {
    const created: BankAccount = { ...payload, id: newUuid() };
    setState((prev) => ({ ...prev, bankAccounts: [...prev.bankAccounts, created] }));
    if (organizationId) void syncBankAccountUpsert(organizationId, created);
    return created;
  };

  const updateBankAccount: BusinessContextValue['updateBankAccount'] = (id, patch) => {
    setState((prev) => {
      const next = prev.bankAccounts.map((a) => (a.id === id ? { ...a, ...patch } : a));
      const target = next.find((a) => a.id === id);
      if (organizationId && target) void syncBankAccountUpsert(organizationId, target);
      return { ...prev, bankAccounts: next };
    });
  };

  const deleteBankAccount = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({
      ...prev,
      bankAccounts: prev.bankAccounts.filter((a) => a.id !== id),
      paymentMethods: prev.paymentMethods.map((pm) =>
        pm.bankAccountId === id ? { ...pm, bankAccountId: undefined } : pm
      ),
    }));
    if (organizationId) {
      const orgId = organizationId;
      void syncBankAccountDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const addPaymentMethod: BusinessContextValue['addPaymentMethod'] = (payload) => {
    const created: PaymentMethodConfig = { ...payload, id: newUuid() };
    setState((prev) => ({ ...prev, paymentMethods: [...prev.paymentMethods, created] }));
    if (organizationId) void syncPaymentMethodUpsert(organizationId, created);
    return created;
  };

  const updatePaymentMethod: BusinessContextValue['updatePaymentMethod'] = (id, patch) => {
    setState((prev) => {
      const next = prev.paymentMethods.map((pm) => (pm.id === id ? { ...pm, ...patch } : pm));
      const target = next.find((pm) => pm.id === id);
      if (organizationId && target) void syncPaymentMethodUpsert(organizationId, target);
      return { ...prev, paymentMethods: next };
    });
  };

  const deletePaymentMethod = (id: string) => {
    pendingDeleteIdsRef.current.add(id);
    setState((prev) => ({
      ...prev,
      paymentMethods: prev.paymentMethods.filter((pm) => pm.id !== id),
    }));
    if (organizationId) {
      const orgId = organizationId;
      void syncPaymentMethodDelete(orgId, id).then((res) => {
        pendingDeleteIdsRef.current.delete(id);
        if (!res.ok) void hydrateFromCloud(orgId);
      });
    } else {
      pendingDeleteIdsRef.current.delete(id);
    }
  };

  const importBankStatements: BusinessContextValue['importBankStatements'] = (accountId, monthKey, entries) => {
    const created: BankStatementEntry[] = entries.map((e) => ({
      id: newUuid(),
      accountId,
      monthKey,
      date: e.date,
      description: e.description,
      amount: e.amount,
      reconciled: false,
    }));
    setState((prev) => ({ ...prev, bankStatements: [...created, ...prev.bankStatements] }));
    if (organizationId) void syncBankStatementsInsert(organizationId, created);
  };

  const toggleStatementReconciled = (id: string) => {
    setState((prev) => {
      const next = prev.bankStatements.map((b) => (b.id === id ? { ...b, reconciled: !b.reconciled } : b));
      const target = next.find((b) => b.id === id);
      if (organizationId && target) void syncBankStatementToggle(organizationId, id, target.reconciled);
      return { ...prev, bankStatements: next };
    });
  };

  /* ---------------- Configuraciones ---------------- */
  const updateBankTransferInfo = (info: BankTransferInfo) => {
    setState((prev) => ({ ...prev, bankTransferInfo: info }));
    if (organizationId) {
      void queueOrgConfigPatch(organizationId, 'bank_transfer_info', info as unknown as Record<string, unknown>, 'Datos de transferencia bancaria');
    }
  };

  const updateCatalogConfig = (patch: Partial<OnlineCatalogConfig>) => {
    setState((prev) => {
      const next = { ...prev.catalogConfig, ...patch };
      if (organizationId) {
        void queueOrgConfigPatch(organizationId, 'catalog_config', patch as unknown as Record<string, unknown>, 'Configuración de catálogo en línea');
      }
      return { ...prev, catalogConfig: next };
    });
  };

  const updateWalletConfig = (patch: Partial<WalletConfig>) => {
    setState((prev) => {
      const next = { ...prev.walletConfig, ...patch };
      if (organizationId) {
        void queueOrgConfigPatch(organizationId, 'wallet_config', patch as unknown as Record<string, unknown>, 'Configuración de monedero');
      }
      return { ...prev, walletConfig: next };
    });
  };

  return (
    <BusinessContext.Provider
      value={{
        ...state,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        recordCustomerReminder,
        addSale,
        completePosSaleAtomic,
        updateSale,
        addSaleComment,
        deleteSale,
        returnSale,
        hasMoreSales,
        loadingMoreSales,
        loadMoreSales,
        registerSalePayment,
        registerCustomerBulkPayment,
        markSaleDelivered,
        addQuote,
        updateQuote,
        addQuoteComment,
        convertQuoteToSale,
        deleteQuote,
        addPromotion,
        finishPromotion,
        deletePromotion,
        cashShifts,
        securityAuditLogs,
        getActiveShift,
        getUserOpenShift,
        openCashShift,
        forceCloseCashShift,
        heartbeatShift,
        logSecurityEvent,
        addCashMovement,
        createCashCut,
        deleteCashCut,
        emitInvoice,
        cancelInvoice,
        updateBranchFiscalConfig,
        addBankAccount,
        updateBankAccount,
        deleteBankAccount,
        addPaymentMethod,
        updatePaymentMethod,
        deletePaymentMethod,
        importBankStatements,
        toggleStatementReconciled,
        updateBankTransferInfo,
        updateCatalogConfig,
        updateWalletConfig,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error('useBusiness debe usarse dentro de BusinessProvider');
  return ctx;
}
