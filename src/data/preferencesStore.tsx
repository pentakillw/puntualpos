import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { BRANCHES } from './inventoryStore';
import { generateOfflineQrSvg } from '../lib/barcodeSvg';
import { useAuth } from './authStore';
import { supabase } from '../lib/supabase';
import {
  inviteOrgMemberViaEdge,
  isUuid,
  newUuid,
  queueOrgConfigPatch,
  queueOrgPatch,
  rpcGetOrgMembersSafe,
  rpcSetMemberPin,
  rpcVerifySecurityPin,
  syncBranchDelete,
  syncBranchUpsert,
  syncCashRegisterDelete,
  syncCashRegisterUpsert,
  syncCategoryUpsert,
  syncOrgMemberUpdate,
  syncPriceListDelete,
  syncPriceListQuantityTiers,
  syncPriceListUpsert,
  syncSaleNumberingDelete,
  syncSaleNumberingUpsert,
  syncSecurityAuditLogInsert,
  syncStandaloneSellerDelete,
  syncStandaloneSellerUpsert,
  syncWarehouseDelete,
  syncWarehouseUpsert,
} from '../lib/supabaseSync';
import {
  CASH_SECURITY_PRESETS,
  DEFAULT_CASH_SECURITY_CONFIG,
  getBoundRegisterForBranch,
  hashSecurityPin,
  isValidFourDigitPin,
  loadLocalPinLockState,
  saveLocalPinLockState,
  setBoundRegisterForBranch,
  type CashSecurityConfig,
  type CashSecurityProfile,
} from '../lib/cashSecurity';
import { hasPendingMutationFor, onNetworkReconnect } from '../lib/syncEngine';

/* ------------------------------------------------------------------ */
/* Catálogo de Unidades SAT para Unidades de Medida                    */
/* ------------------------------------------------------------------ */

export interface SatUnitItem {
  code: string;
  name: string;
}

export const SAT_UNITS_CATALOG: SatUnitItem[] = [
  { code: 'H87', name: 'Pieza' },
  { code: 'EA', name: 'Unidad' },
  { code: 'E48', name: 'Servicio' },
  { code: 'XBX', name: 'Caja' },
  { code: 'XBG', name: 'Bolsa' },
  { code: 'KGM', name: 'Kilogramo' },
  { code: 'GRM', name: 'Gramo' },
  { code: 'LTR', name: 'Litro' },
  { code: 'MLT', name: 'Mililitro' },
  { code: 'MTR', name: 'Metro' },
  { code: 'CMT', name: 'Centímetro' },
  { code: 'MTK', name: 'Metro Cuadrado' },
  { code: 'XPK', name: 'Paquete' },
  { code: 'XPL', name: 'Pallet o empaquetado' },
  { code: 'KT', name: 'Kit' },
  { code: 'SET', name: 'Conjunto' },
  { code: 'PR', name: 'Par' },
  { code: 'DZN', name: 'Docena' },
  { code: 'HUR', name: 'Hora' },
  { code: 'DAY', name: 'Día' },
  { code: 'TNE', name: 'Tonelada métrica' },
  { code: 'LTN', name: 'Tonelada (UK) o tonelada larga (estados unidos)' },
  { code: 'STN', name: 'Tonelada (estados unidos) o tonelada corta (UK y estados unidos)' },
  { code: 'C96', name: 'Reciprocidad Pascal o pascal a la potencia menos 1' },
  { code: 'M20', name: 'Recíproco de megakelvin o megakelvin a la potencia menos 1' },
  { code: 'XBO', name: 'Botella' },
  { code: 'XCA', name: 'Lata' },
  { code: 'XRO', name: 'Rollo' },
];

export interface PermissionItemDef {
  id: string;
  label: string;
  tooltip?: string;
  children?: PermissionItemDef[];
}

export interface PermissionSubgroupDef {
  title?: string;
  items: PermissionItemDef[];
}

export interface PermissionGroupDef {
  id: string;
  label: string;
  subgroups: PermissionSubgroupDef[];
}

export const PERMISSION_TREE: PermissionGroupDef[] = [
  {
    id: 'ventas',
    label: 'Ventas',
    subgroups: [
      {
        title: 'Punto de Venta',
        items: [
          { id: 'ventas.pos.vender', label: 'Vender' },
          {
            id: 'ventas.pos.promociones',
            label: 'Aplicar promociones',
            tooltip: 'Permite aplicar promociones manuales o automáticas en el Punto de Venta.',
            children: [
              { id: 'ventas.pos.descuentos_personalizados', label: 'Aplicar descuentos personalizados' },
            ],
          },
          { id: 'ventas.pos.entrada_manual', label: 'Entrada manual' },
          { id: 'ventas.pos.precios_personalizados', label: 'Aplicar precios personalizados' },
          { id: 'ventas.pos.credito', label: 'Vender a crédito' },
          { id: 'ventas.pos.recargas', label: 'Vender Recargas y Servicios' },
          { id: 'ventas.pos.asignar_vendedores', label: 'Asignar vendedores' },
          { id: 'ventas.pos.sin_impuestos', label: 'Vender sin impuestos' },
          { id: 'ventas.pos.posponer_entrega', label: 'Posponer entrega de productos' },
          { id: 'ventas.pos.crear_pedidos', label: 'Crear pedidos' },
          { id: 'ventas.pos.quitar_items', label: 'Quitar productos y vaciar carrito' },
        ],
      },
      {
        title: 'Ventas Pasadas',
        items: [
          { id: 'ventas.pasadas.ver', label: 'Ver' },
          { id: 'ventas.pasadas.editar', label: 'Editar' },
          { id: 'ventas.pasadas.cobros_entregas', label: 'Registrar cobros y entregas' },
          { id: 'ventas.pasadas.devolver', label: 'Devolver' },
          { id: 'ventas.pasadas.cancelar', label: 'Cancelar' },
          { id: 'ventas.pasadas.descargar', label: 'Descargar' },
        ],
      },
    ],
  },
  {
    id: 'cotizaciones',
    label: 'Cotizaciones',
    subgroups: [
      {
        items: [
          { id: 'cotizaciones.ver', label: 'Ver' },
          { id: 'cotizaciones.crear', label: 'Crear' },
          { id: 'cotizaciones.editar', label: 'Editar' },
          {
            id: 'cotizaciones.promociones',
            label: 'Aplicar promociones',
            tooltip: 'Permite aplicar promociones activas a cotizaciones.',
            children: [
              { id: 'cotizaciones.descuentos_personalizados', label: 'Aplicar descuentos personalizados' },
            ],
          },
          { id: 'cotizaciones.sin_impuestos', label: 'Cotizar sin impuestos' },
          { id: 'cotizaciones.entrada_manual', label: 'Entrada manual' },
          { id: 'cotizaciones.precios_personalizados', label: 'Aplicar precios personalizados' },
        ],
      },
    ],
  },
  {
    id: 'productos',
    label: 'Productos',
    subgroups: [
      {
        items: [
          {
            id: 'productos.ver',
            label: 'Ver',
            children: [
              { id: 'productos.ver_costo', label: 'Ver costo' },
              {
                id: 'productos.ver_existencias_todas',
                label: 'Ver existencias de todas las ubicaciones',
                tooltip: 'Permite consultar el stock en sucursales y almacenes distintos al asignado.',
              },
            ],
          },
          { id: 'productos.crear', label: 'Crear' },
          {
            id: 'productos.editar',
            label: 'Editar',
            children: [
              { id: 'productos.editar_costo', label: 'Editar costo' },
              { id: 'productos.editar_existencias', label: 'Editar existencias' },
            ],
          },
          { id: 'productos.descargar', label: 'Descargar' },
          { id: 'productos.importar', label: 'Importar', tooltip: 'Importar productos masivamente desde CSV o Excel.' },
          { id: 'productos.categorias_marcas', label: 'Editar categorías y marcas' },
        ],
      },
    ],
  },
  {
    id: 'ajustes',
    label: 'Ajustes de Inventario',
    subgroups: [
      {
        items: [
          { id: 'ajustes.ver', label: 'Ver' },
          { id: 'ajustes.borradores', label: 'Crear borradores' },
          { id: 'ajustes.aplicar', label: 'Aplicar ajustes', tooltip: 'Confirma y aplica cambios reales al stock.' },
        ],
      },
    ],
  },
  {
    id: 'traspasos',
    label: 'Traspasos',
    subgroups: [
      {
        items: [
          { id: 'traspasos.ver', label: 'Ver' },
          { id: 'traspasos.borradores', label: 'Crear, editar y eliminar borradores' },
          { id: 'traspasos.enviar', label: 'Marcar como enviados' },
          { id: 'traspasos.recibir', label: 'Marcar como recibidos' },
        ],
      },
    ],
  },
  {
    id: 'compras',
    label: 'Compras y Gastos',
    subgroups: [
      {
        items: [
          { id: 'compras.ver', label: 'Ver' },
          { id: 'compras.crear_compras', label: 'Crear compras' },
          { id: 'compras.crear_gastos', label: 'Crear gastos' },
          { id: 'compras.pagos_deuda', label: 'Registrar pagos de deuda' },
          { id: 'compras.proveedores', label: 'Crear y editar proveedores' },
          { id: 'compras.descargar', label: 'Descargar' },
        ],
      },
    ],
  },
  {
    id: 'facturas',
    label: 'Facturas',
    subgroups: [
      {
        items: [
          { id: 'facturas.ver', label: 'Ver' },
          { id: 'facturas.facturar', label: 'Facturar' },
          { id: 'facturas.cancelar', label: 'Cancelar facturas' },
          { id: 'facturas.descargar', label: 'Descargar' },
          { id: 'facturas.certificados', label: 'Configurar certificados y datos fiscales' },
        ],
      },
    ],
  },
  {
    id: 'cajas',
    label: 'Cajas',
    subgroups: [
      {
        items: [
          { id: 'cajas.abrir_turno', label: 'Abrir turno de caja' },
          { id: 'cajas.salir_pos', label: 'Salir de caja al panel administrativo' },
          { id: 'cajas.ver_actual', label: 'Ver caja actual' },
          { id: 'cajas.cortes', label: 'Hacer cortes de caja' },
          { id: 'cajas.ingresar_retirar', label: 'Ingresar y Retirar efectivo' },
          { id: 'cajas.ver_historicos', label: 'Ver cortes históricos' },
          { id: 'cajas.descargar_historicos', label: 'Descargar cortes históricos' },
          { id: 'cajas.forzar_cierre', label: 'Forzar cierre de turnos de otros cajeros' },
          { id: 'cajas.ver_auditoria', label: 'Ver bitácora de seguridad de caja' },
        ],
      },
    ],
  },
  {
    id: 'clientes',
    label: 'Clientes',
    subgroups: [
      {
        items: [
          { id: 'clientes.ver', label: 'Ver' },
          { id: 'clientes.crear', label: 'Crear' },
          { id: 'clientes.importar', label: 'Importar' },
          {
            id: 'clientes.editar',
            label: 'Editar',
            children: [{ id: 'clientes.editar_limite_credito', label: 'Editar Límite de Crédito' }],
          },
          { id: 'clientes.descargar', label: 'Descargar' },
        ],
      },
    ],
  },
  {
    id: 'catalogo',
    label: 'Catálogo en Línea',
    subgroups: [
      {
        items: [
          { id: 'catalogo.ver', label: 'Ver' },
          { id: 'catalogo.pagos_entregas', label: 'Editar métodos de pagos y entregas' },
          { id: 'catalogo.personalizar', label: 'Personalizar textos e imágenes de la tienda' },
          { id: 'catalogo.url', label: 'Editar URL' },
          { id: 'catalogo.activar', label: 'Activar o desactivar' },
        ],
      },
    ],
  },
  {
    id: 'promociones',
    label: 'Promociones',
    subgroups: [{ items: [{ id: 'promociones.gestionar', label: 'Ver, Crear y Editar' }] }],
  },
  {
    id: 'reportes',
    label: 'Reportes',
    subgroups: [
      {
        items: [
          { id: 'reportes.ventas', label: 'Ver reportes de Ventas' },
          { id: 'reportes.finanzas', label: 'Ver reportes de Finanzas' },
          { id: 'reportes.inventario', label: 'Ver reportes de Inventario' },
          { id: 'reportes.compras', label: 'Ver reportes de Compras' },
        ],
      },
    ],
  },
  {
    id: 'fabricacion',
    label: 'Fabricación',
    subgroups: [
      {
        items: [
          { id: 'fabricacion.ver', label: 'Ver' },
          { id: 'fabricacion.crear', label: 'Crear Órdenes' },
          { id: 'fabricacion.iniciar', label: 'Iniciar Órdenes' },
          { id: 'fabricacion.finalizar', label: 'Finalizar Órdenes' },
          { id: 'fabricacion.cancelar', label: 'Cancelar' },
          { id: 'fabricacion.descargar', label: 'Descargar' },
        ],
      },
    ],
  },
  {
    id: 'conciliacion',
    label: 'Conciliación Bancaria',
    subgroups: [{ items: [{ id: 'conciliacion.gestionar', label: 'Ver, Crear y Editar' }] }],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    subgroups: [{ items: [{ id: 'whatsapp.gestionar', label: 'Ver y Responder conversaciones' }] }],
  },
  {
    id: 'ia',
    label: 'Empleados IA',
    subgroups: [{ items: [{ id: 'ia.gestionar', label: 'Ver y Entrenar empleados IA' }] }],
  },
];

export function collectGroupPermissionIds(group: PermissionGroupDef): string[] {
  const out: string[] = [];
  for (const sg of group.subgroups) {
    for (const item of sg.items) {
      out.push(item.id);
      if (item.children) {
        for (const ch of item.children) out.push(ch.id);
      }
    }
  }
  return out;
}

export const ALL_PERMISSION_IDS: string[] = PERMISSION_TREE.flatMap(collectGroupPermissionIds);

export type PermissionModuleId = string;

/* ------------------------------------------------------------------ */
/* Tipos de Preferencias                                               */
/* ------------------------------------------------------------------ */

export interface GeneralPreferences {
  businessName: string;
  email: string;
  phone: string;
  logoUrl?: string;
  showPuntualBrand: boolean; // Marca Blanca
}

export interface UserAccount {
  id: string;
  memberId?: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  role: 'propietario' | 'administrador' | 'limitado';
  permissions: PermissionModuleId[];
  isSeller: boolean;
  assignedBranches: string[]; // vacío = Todas las Sucursales
  assignedRegisters?: string[]; // vacío o undefined = Todas las Cajas
  hasPin?: boolean;
  pinHash?: string | null;
  isPinMaster?: boolean;
  maxDiscountPercent?: number | null;
  createdAt: string;
}

export interface StandaloneSeller {
  id: string;
  firstName: string;
  lastName: string;
  assignedBranches: string[]; // vacío = Todas las Sucursales
  commissionPercent?: number; // % de comisión sobre ventas
  createdAt: string;
}

export interface DevicesPreferences {
  deviceManagerInstalled: boolean;
  printerConnected: boolean;
  printerName: string;
  cashDrawerAutoOpen: boolean;
  lastScannedBarcode: string;
  scaleConnected: boolean;
  scaleModel: string;
}

export interface ClipPreferences {
  connected: boolean;
  accountEmail: string;
  terminalSerial: string;
}

export type TicketTemplateId =
  | 'eco_express'
  | 'clasico_pos'
  | 'ejecutivo_limpio'
  | 'boutique_elegante'
  | 'impacto_pro';

export interface TicketTemplateDefinition {
  id: TicketTemplateId;
  name: string;
  tagline: string;
  inkLevel: 'muy_bajo' | 'bajo' | 'equilibrado' | 'medio' | 'alto';
  inkLabel: string;
  inkScore: 1 | 2 | 3 | 4 | 5;
  paperSavingsLabel: string;
  benefits: string[];
  considerations: string[];
  recommended?: boolean;
}

export const WHITE_LABEL_MONTHLY_PRICE_MXN = 110; // IVA incluido

export const TICKET_TEMPLATES: TicketTemplateDefinition[] = [
  {
    id: 'eco_express',
    name: 'Ultra Ahorro Express',
    tagline: 'Compacto sin logo ni adornos para máximo rendimiento del rollo.',
    inkLevel: 'muy_bajo',
    inkLabel: 'Consumo Muy Bajo',
    inkScore: 1,
    paperSavingsLabel: 'Ahorra ~40% papel y calor térmico',
    benefits: [
      'Alarga al máximo la vida del cabezal térmico y ahorra rollo',
      'Impresión ultrarrápida ideal para alto volumen (abarrotes, farmacias)',
      'Excelente nitidez incluso en impresoras de 58mm económicas',
    ],
    considerations: [
      'Omite el logo gráfico y bloques decorativos para minimizar tinta/calor',
    ],
  },
  {
    id: 'clasico_pos',
    name: 'Clásico Térmico POS',
    tagline: 'Estilo monoespaciado tradicional con separadores punteados.',
    inkLevel: 'bajo',
    inkLabel: 'Consumo Bajo',
    inkScore: 2,
    paperSavingsLabel: 'Ahorra ~25% tinta / calor',
    benefits: [
      'Alineación perfecta de columnas en cualquier impresora 58mm u 80mm',
      'Incluye logo compacto en escala de grises y QR opcional',
      'Bajo desgaste térmico con apariencia familiar para el cliente',
    ],
    considerations: [
      'Estética más técnica/tradicional que una plantilla comercial moderna',
    ],
  },
  {
    id: 'ejecutivo_limpio',
    name: 'Ejecutivo Limpio',
    tagline: 'Diseño moderno en 2 columnas con QR de seguimiento y código de barras.',
    inkLevel: 'equilibrado',
    inkLabel: 'Consumo Equilibrado',
    inkScore: 3,
    paperSavingsLabel: 'Óptimo equilibrio imagen vs consumo',
    recommended: true,
    benefits: [
      'Presentación profesional con encabezado limpio, doble línea y datos en 2 columnas',
      'Sin fondos negros sólidos: luce premium sin sobrecalentar el cabezal',
      'Incluye QR de Portal de Clientes y código de barras del folio al pie',
    ],
    considerations: [
      'Consume ligeramente más papel que Ultra Ahorro por su espaciado limpio',
    ],
  },
  {
    id: 'boutique_elegante',
    name: 'Boutique / Marca',
    tagline: 'Marco editorial y totales destacados para tiendas de marca y servicios.',
    inkLevel: 'medio',
    inkLabel: 'Consumo Medio',
    inkScore: 4,
    paperSavingsLabel: 'Consumo moderado de tinta',
    benefits: [
      'Eleva la percepción de marca con marco superior y recuadro de totales',
      'Ideal para boutiques, cafeterías, clínicas, salones y entregas premium',
      'Jerarquía visual clara para notas, garantía o políticas de cambio',
    ],
    considerations: [
      'Mayor densidad de bordes y tipografía; usa más papel en ventas largas',
    ],
  },
  {
    id: 'impacto_pro',
    name: 'Alto Impacto Pro',
    tagline: 'Cabecera oscura invertida y barra de total de alto contraste.',
    inkLevel: 'alto',
    inkLabel: 'Consumo Alto',
    inkScore: 5,
    paperSavingsLabel: 'Máxima presencia visual (+tinta/calor)',
    benefits: [
      'Máximo impacto visual: tu marca destaca de inmediato en el ticket',
      'Total a pagar imposible de pasar por alto gracias a la banda invertida',
      'Ideal para tickets de entrega, pedidos especiales y comercios de lujo',
    ],
    considerations: [
      'Los bloques negros sólidos consumen más energía térmica/tinta y pueden imprimir más lento',
    ],
  },
];

export interface TicketPreferences {
  addressStreet: string;
  addressNumber: string;
  addressPostalCode: string;
  addressCity: string;
  ticketLogoUrl?: string;
  showPortalQr: boolean;
  autoPrintOnSale: boolean;
  autoPrintOnOrder: boolean;
  printDuplicate: boolean;
  headerText: string;
  footerText: string;
  templateId?: TicketTemplateId;
  paperWidthMm?: 58 | 80;
  showFolioBarcode?: boolean;
}

export interface BranchLocation {
  id: string;
  name: string;
  isDefault: boolean;
  defaultPriceList: string;
  street: string;
  extNumber: string;
  postalCode: string;
  country: string;
  email: string;
  phone: string;
}

export interface WarehouseLocation {
  id: string;
  name: string;
  street: string;
  extNumber: string;
  postalCode: string;
  country: string;
}

export interface SaleNumberingSeries {
  id: string;
  branchName: string;
  name: string;
  serie: string;
  nextNumber: number;
  isDefault: boolean;
}

export interface SalesPreferences {
  numberings: SaleNumberingSeries[];
  allowOutOfStockSales: boolean;
  enforceMinMargin: boolean;
  minMarginPercent: number;
}

export type QuoteValidityPreset = '1d' | '3d' | '7d' | '15d' | '30d' | 'none' | 'custom';

export interface QuotesPreferences {
  breakdownTaxes: boolean;
  alertLowStock: boolean;
  defaultValidity: QuoteValidityPreset;
  customValidityDays: number;
  defaultNote: string;
}

export interface CashRegisterConfig {
  id: string;
  branchName: string;
  name: string;
  isDefault: boolean;
}

export interface CategoryMeta {
  imageUrl?: string;
  showInCatalog: boolean;
}

export interface ProductPreferences {
  lotExitMode: 'manual' | 'auto';
  showLotsOnInvoices: boolean;
  allowNegativeStock: boolean;
  alertNegativeStock: boolean;
  showManufacturingSection: boolean;
  defaultManufacturingBranch: string;
  allowOutOfStockInputs: boolean;
  defaultChargeTaxes?: boolean;
  defaultIva?: '16' | '8' | '0' | 'none' | 'exempt';
  defaultIeps?: 'none' | '8' | '26.5' | '30' | '53';
  categoryMeta: Record<string, CategoryMeta>;
}

export interface QuantityPriceTier {
  id: string;
  minQty: number;
  unitPrice: number;
}

export interface PriceListDefinition {
  id: string;
  name: string;
  isDefault: boolean;
  // productId -> tiers por cantidad
  quantityTiers: Record<string, QuantityPriceTier[]>;
}

export interface PriceListsPreferences {
  lists: PriceListDefinition[];
  allowCustomPrices: boolean;
}

export interface CustomerPreferences {
  creditMode: 'unlimited' | 'fixed';
  defaultCreditLimit: number;
  defaultCreditDays?: number;
  restrictOverdueCredit: boolean;
  showPortalQrInTickets: boolean;
  showPortalQrInPdfs: boolean;
}

export interface RechargesPreferences {
  balance: number;
  recargasExtraFee: number;
  recargasBasePercent: number;
  serviciosExtraFee: number;
  serviciosFixedCost: number;
  giftCardsExtraFee: number;
  giftCardsBasePercent: number;
  receiveInvoices: boolean;
}

export interface BankingPreferences {
  showBankReconciliation: boolean;
}

export interface WhatsAppPreferences {
  connected: boolean;
  phoneNumber: string;
  aiAutoReply: boolean;
  showWhatsAppSection: boolean;
}

export interface EmailNotificationRule {
  id: 'cash_cut' | 'sales_summary' | 'catalog_orders' | 'self_invoiced' | 'subscription_invoice';
  title: string;
  description: string;
  recipients: string[]; // nombres o emails
}

export interface PreferencesState {
  general: GeneralPreferences;
  users: UserAccount[];
  standaloneSellers: StandaloneSeller[];
  devices: DevicesPreferences;
  clip: ClipPreferences;
  tickets: TicketPreferences;
  branches: BranchLocation[];
  warehouses: WarehouseLocation[];
  salesConfig: SalesPreferences;
  quotesConfig: QuotesPreferences;
  registers: CashRegisterConfig[];
  productPrefs: ProductPreferences;
  priceListsPrefs: PriceListsPreferences;
  customerPrefs: CustomerPreferences;
  rechargesConfig: RechargesPreferences;
  bankingPrefs: BankingPreferences;
  whatsappConfig: WhatsAppPreferences;
  cashSecurity: CashSecurityConfig;
  emailNotifications: EmailNotificationRule[];
  activeBranchName: string;
  activeRegisterName?: string;
  activeUserId?: string;
}

/* ------------------------------------------------------------------ */
/* Estado inicial                                                      */
/* ------------------------------------------------------------------ */

const PREFS_STORAGE_KEY = 'puntualpos_preferences_v1';

function buildInitialPreferences(): PreferencesState {
  const storedBizName =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('puntual_business_name') || 'Mi Negocio'
      : 'Mi Negocio';
  const storedUserEmail =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('puntual_user_email') || ''
      : '';
  const storedUserName =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('puntual_user_name') || 'Usuario'
      : 'Usuario';
  const [firstName, ...rest] = storedUserName.split(' ');
  const lastName = rest.join(' ') || '';

  const initialBranches: BranchLocation[] = BRANCHES.map((b, idx) => ({
    id: `br-${idx + 1}`,
    name: b,
    isDefault: idx === 0,
    defaultPriceList: 'Público',
    street: idx === 0 ? 'Av. Reforma' : idx === 1 ? '5 de Mayo' : 'Calz. Vallejo',
    extNumber: idx === 0 ? '250' : idx === 1 ? '14' : '820',
    postalCode: idx === 0 ? '06600' : idx === 1 ? '54800' : '02300',
    country: 'México',
    email: '',
    phone: '',
  }));

  const initialNumberings: SaleNumberingSeries[] = initialBranches.map((b, idx) => ({
    id: `num-${idx + 1}`,
    branchName: b.name,
    name: 'Principal',
    serie: '',
    nextNumber: idx === 0 ? 12 : 1,
    isDefault: true,
  }));

  const initialRegisters: CashRegisterConfig[] = initialBranches.map((b, idx) => ({
    id: `reg-${idx + 1}`,
    branchName: b.name,
    name: 'Caja Principal',
    isDefault: true,
  }));

  return {
    general: {
      businessName: storedBizName,
      email: storedUserEmail,
      phone: '',
      logoUrl: undefined,
      showPuntualBrand: true,
    },
    users: [
      {
        id: 'usr-owner',
        firstName: firstName || 'Usuario',
        lastName,
        phone: '',
        email: storedUserEmail,
        role: 'propietario',
        permissions: [...ALL_PERMISSION_IDS],
        isSeller: false,
        assignedBranches: [],
        assignedRegisters: [],
        createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
      },
    ],
    standaloneSellers: [],
    devices: {
      deviceManagerInstalled: false,
      printerConnected: false,
      printerName: 'Impresora Térmica 80mm',
      cashDrawerAutoOpen: true,
      lastScannedBarcode: '',
      scaleConnected: false,
      scaleModel: 'Báscula Serial USB',
    },
    clip: {
      connected: false,
      accountEmail: '',
      terminalSerial: '',
    },
    tickets: {
      addressStreet: '',
      addressNumber: '',
      addressPostalCode: '',
      addressCity: '',
      ticketLogoUrl: undefined,
      showPortalQr: true,
      autoPrintOnSale: true,
      autoPrintOnOrder: true,
      printDuplicate: false,
      headerText: '',
      footerText: `¡Gracias por tu compra en ${storedBizName}!`,
      templateId: 'ejecutivo_limpio',
      paperWidthMm: 80,
      showFolioBarcode: true,
    },
    branches: initialBranches,
    warehouses: [],
    salesConfig: {
      numberings: initialNumberings,
      allowOutOfStockSales: false,
      enforceMinMargin: false,
      minMarginPercent: 20,
    },
    quotesConfig: {
      breakdownTaxes: false,
      alertLowStock: true,
      defaultValidity: 'none',
      customValidityDays: 7,
      defaultNote: '',
    },
    registers: initialRegisters,
    productPrefs: {
      lotExitMode: 'manual',
      showLotsOnInvoices: false,
      allowNegativeStock: false,
      alertNegativeStock: true,
      showManufacturingSection: true,
      defaultManufacturingBranch: initialBranches[0].name,
      allowOutOfStockInputs: false,
      categoryMeta: {},
    },
    priceListsPrefs: {
      lists: [
        { id: 'pl-pub', name: 'Público', isDefault: true, quantityTiers: {} },
        { id: 'pl-may', name: 'Mayoreo (6+)', isDefault: false, quantityTiers: {} },
      ],
      allowCustomPrices: true,
    },
    customerPrefs: {
      creditMode: 'fixed',
      defaultCreditLimit: 5000,
      restrictOverdueCredit: false,
      showPortalQrInTickets: true,
      showPortalQrInPdfs: true,
    },
    rechargesConfig: {
      balance: 0,
      recargasExtraFee: 0,
      recargasBasePercent: 5.5,
      serviciosExtraFee: 10,
      serviciosFixedCost: 5,
      giftCardsExtraFee: 0,
      giftCardsBasePercent: 3,
      receiveInvoices: false,
    },
    bankingPrefs: {
      showBankReconciliation: true,
    },
    whatsappConfig: {
      connected: false,
      phoneNumber: '',
      aiAutoReply: true,
      showWhatsAppSection: true,
    },
    emailNotifications: [
      {
        id: 'cash_cut',
        title: 'Corte de Caja',
        description: 'Recibe los cortes de tus vendedores',
        recipients: [storedUserName],
      },
      {
        id: 'sales_summary',
        title: 'Resumen de Ventas',
        description: 'Recibe un resumen diario de tus ventas',
        recipients: [storedUserName],
      },
      {
        id: 'catalog_orders',
        title: 'Pedidos del Catálogo en Línea',
        description: 'Entérate cuando recibes un nuevo pedido',
        recipients: [storedUserName],
      },
      {
        id: 'self_invoiced',
        title: 'Ventas Autofacturadas',
        description: 'Entérate cuando se autofactura una venta',
        recipients: [storedUserName],
      },
      {
        id: 'subscription_invoice',
        title: 'Factura de tu Suscripción',
        description: 'Recibe la factura de tu pago en PuntualPOS',
        recipients: [storedUserName],
      },
    ],
    cashSecurity: { ...DEFAULT_CASH_SECURITY_CONFIG },
    activeBranchName: initialBranches[0].name,
  };
}

function loadPreferencesState(): PreferencesState {
  const defaults = buildInitialPreferences();
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PreferencesState>;
      return {
        ...defaults,
        ...parsed,
        general: { ...defaults.general, ...(parsed.general ?? {}) },
        devices: { ...defaults.devices, ...(parsed.devices ?? {}) },
        clip: { ...defaults.clip, ...(parsed.clip ?? {}) },
        tickets: { ...defaults.tickets, ...(parsed.tickets ?? {}) },
        salesConfig: { ...defaults.salesConfig, ...(parsed.salesConfig ?? {}) },
        quotesConfig: { ...defaults.quotesConfig, ...(parsed.quotesConfig ?? {}) },
        productPrefs: { ...defaults.productPrefs, ...(parsed.productPrefs ?? {}) },
        priceListsPrefs: { ...defaults.priceListsPrefs, ...(parsed.priceListsPrefs ?? {}) },
        customerPrefs: { ...defaults.customerPrefs, ...(parsed.customerPrefs ?? {}) },
        rechargesConfig: { ...defaults.rechargesConfig, ...(parsed.rechargesConfig ?? {}) },
        bankingPrefs: { ...defaults.bankingPrefs, ...(parsed.bankingPrefs ?? {}) },
        whatsappConfig: { ...defaults.whatsappConfig, ...(parsed.whatsappConfig ?? {}) },
        cashSecurity: { ...defaults.cashSecurity, ...(parsed.cashSecurity ?? {}) },
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return defaults;
}

/* ------------------------------------------------------------------ */
/* Contexto                                                            */
/* ------------------------------------------------------------------ */

export interface CombinedSeller {
  id: string;
  name: string;
  source: 'user' | 'standalone';
  email?: string;
  assignedBranches: string[];
  commissionPercent?: number;
}

interface PreferencesContextValue extends PreferencesState {
  // Derived helpers
  allSellers: CombinedSeller[];
  allBranchNames: string[];
  activeUser: UserAccount;
  setActiveUserId: (id: string) => void;
  hasPermission: (permissionId: string) => boolean;
  canAccessBranch: (branchName: string) => boolean;
  canAccessRegister: (registerId: string) => boolean;
  setActiveBranchName: (name: string) => void;
  resolvedActiveRegisterName: string;
  setActiveRegisterName: (name: string) => void;
  // Seguridad de Caja y PINs
  updateCashSecurity: (patch: Partial<CashSecurityConfig>) => void;
  applyCashSecurityPreset: (profile: Exclude<CashSecurityProfile, 'personalizado'>) => void;
  setUserPin: (
    userId: string,
    pin4: string | null | undefined,
    opts?: { isPinMaster?: boolean; maxDiscountPercent?: number | null }
  ) => Promise<{ ok: boolean; error?: string }>;
  verifySecurityPin: (
    pin4: string,
    mode: 'unlock' | 'master'
  ) => Promise<{
    ok: boolean;
    locked?: boolean;
    lockedUntil?: number;
    remainingAttempts?: number;
    authorizedByName?: string;
    isMasterOverride?: boolean;
    error?: string;
  }>;
  hasAnyMasterPinConfigured: boolean;
  hasActiveUserPinConfigured: boolean;
  // General
  updateGeneral: (patch: Partial<GeneralPreferences>) => void;
  // Usuarios
  addUser: (u: Omit<UserAccount, 'id' | 'createdAt'>) => UserAccount;
  updateUser: (id: string, patch: Partial<UserAccount>) => void;
  deleteUser: (id: string) => void;
  // Vendedores
  addStandaloneSeller: (s: Omit<StandaloneSeller, 'id' | 'createdAt'>) => StandaloneSeller;
  updateStandaloneSeller: (id: string, patch: Partial<StandaloneSeller>) => void;
  deleteStandaloneSeller: (id: string) => void;
  // Dispositivos y Clip
  updateDevices: (patch: Partial<DevicesPreferences>) => void;
  updateClip: (patch: Partial<ClipPreferences>) => void;
  // Tickets
  updateTickets: (patch: Partial<TicketPreferences>) => void;
  // Sucursales y Almacenes
  addBranch: (b: Omit<BranchLocation, 'id' | 'isDefault'>) => BranchLocation;
  updateBranch: (id: string, patch: Partial<BranchLocation>) => void;
  deleteBranch: (id: string) => Promise<{ ok: boolean; error?: string }>;
  addWarehouse: (w: Omit<WarehouseLocation, 'id'>) => WarehouseLocation;
  updateWarehouse: (id: string, patch: Partial<WarehouseLocation>) => void;
  deleteWarehouse: (id: string) => Promise<{ ok: boolean; error?: string }>;
  // Ventas y Numeración
  updateSalesConfig: (patch: Partial<SalesPreferences>) => void;
  addSaleNumbering: (n: Omit<SaleNumberingSeries, 'id'>) => void;
  updateSaleNumbering: (id: string, patch: Partial<SaleNumberingSeries>) => void;
  deleteSaleNumbering: (id: string) => void;
  setDefaultSaleNumbering: (id: string) => void;
  consumeNextSaleFolio: (branchName?: string) => string;
  // Cotizaciones
  updateQuotesConfig: (patch: Partial<QuotesPreferences>) => void;
  // Cajas
  addCashRegister: (branchName: string, name: string) => void;
  updateCashRegister: (id: string, name: string) => void;
  deleteCashRegister: (id: string) => void;
  // Productos
  updateProductPrefs: (patch: Partial<ProductPreferences>) => void;
  setCategoryMeta: (categoryName: string, meta: Partial<CategoryMeta>) => void;
  renameCategoryMeta: (oldName: string, newName: string) => void;
  deleteCategoryMeta: (categoryName: string) => void;
  // Listas de Precios
  addPriceList: (name: string) => PriceListDefinition;
  renamePriceList: (id: string, name: string) => void;
  deletePriceList: (id: string) => void;
  setPriceListQuantityTiers: (listId: string, productId: string, tiers: QuantityPriceTier[]) => void;
  updatePriceListsPrefs: (patch: Partial<PriceListsPreferences>) => void;
  // Clientes
  updateCustomerPrefs: (patch: Partial<CustomerPreferences>) => void;
  // Recargas
  updateRechargesConfig: (patch: Partial<RechargesPreferences>) => void;
  // Bancos / WhatsApp / Notificaciones
  updateBankingPrefs: (patch: Partial<BankingPreferences>) => void;
  updateWhatsAppConfig: (patch: Partial<WhatsAppPreferences>) => void;
  updateNotificationRecipients: (id: EmailNotificationRule['id'], recipients: string[]) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { configured, loading, isAuthenticated, organizationId, organization, profile, patchLocalOrganization } = useAuth();
  const hydratedOrgIdRef = useRef<string | null>(null);
  const [state, setState] = useState<PreferencesState>(() => {
    const base = buildInitialPreferences();
    if (configured) {
      return {
        ...base,
        branches: [],
        warehouses: [],
        registers: [],
        standaloneSellers: [],
        priceListsPrefs: { ...base.priceListsPrefs, lists: [] },
        salesConfig: { ...base.salesConfig, numberings: [] },
      };
    }
    return loadPreferencesState();
  });

  useEffect(() => {
    // NUNCA sobreescribir localStorage del tenant antes de hidratar sus datos reales
    if (configured) {
      if (!isAuthenticated || !organizationId || hydratedOrgIdRef.current !== organizationId) return;
    }
    try {
      const storageKey = organizationId ? `${PREFS_STORAGE_KEY}_${organizationId}` : PREFS_STORAGE_KEY;
      localStorage.setItem(storageKey, JSON.stringify(state));
      sessionStorage.setItem('puntual_business_name', state.general.businessName);
    } catch {
      // ignore
    }
  }, [state, configured, isAuthenticated, organizationId]);

  // Hidratar preferencias limpias por tenant desde Supabase al iniciar sesión
  useEffect(() => {
    if (!configured) return;
    if (loading) return;
    if (!isAuthenticated || !organizationId || !organization || !supabase) {
      hydratedOrgIdRef.current = null;
      if (!isAuthenticated) {
        setState(buildInitialPreferences());
      }
      return;
    }
    let active = true;
    hydratedOrgIdRef.current = null;

    const ownerUser: UserAccount = {
      id: profile?.id || 'usr-owner',
      firstName: profile?.first_name || 'Usuario',
      lastName: profile?.last_name || '',
      phone: profile?.phone || organization.phone || '',
      email: profile?.email || organization.email || '',
      role: 'propietario',
      permissions: [...ALL_PERMISSION_IDS],
      isSeller: true,
      assignedBranches: [],
      assignedRegisters: [],
      createdAt: new Date().toISOString(),
    };

    const base = buildInitialPreferences();
    let tenantCached: Partial<PreferencesState> | null = null;
    try {
      const raw = localStorage.getItem(`${PREFS_STORAGE_KEY}_${organizationId}`);
      if (raw) tenantCached = JSON.parse(raw) as Partial<PreferencesState>;
    } catch {
      // ignore
    }

    setState((prev) => ({
      ...base,
      ...(tenantCached ?? {}),
      general: {
        ...base.general,
        businessName: organization.name || base.general.businessName,
        email: organization.email || profile?.email || '',
        phone: organization.phone ?? '',
        logoUrl: organization.logo_url ?? undefined,
        showPuntualBrand: organization.show_puntual_brand ?? true,
      },
      users: [ownerUser],
      standaloneSellers: (tenantCached?.standaloneSellers ?? []).filter((s) => isUuid(s.id)),
      branches: (tenantCached?.branches ?? []).filter((b) => isUuid(b.id)),
      warehouses: (tenantCached?.warehouses ?? []).filter((w) => isUuid(w.id)),
      registers: (tenantCached?.registers ?? []).filter((r) => isUuid(r.id)),
      priceListsPrefs: {
        ...base.priceListsPrefs,
        ...(tenantCached?.priceListsPrefs ?? {}),
        lists: (tenantCached?.priceListsPrefs?.lists ?? []).filter((pl) => isUuid(pl.id)),
      },
      activeBranchName: tenantCached?.activeBranchName ?? prev.activeBranchName,
      activeUserId: ownerUser.id,
      devices: { ...base.devices, ...(organization.devices_config ?? {}) },
      clip: { ...base.clip, ...(organization.clip_config ?? {}) },
      tickets: { ...base.tickets, ...(organization.tickets_config ?? {}) },
      salesConfig: {
        ...base.salesConfig,
        ...(tenantCached?.salesConfig ?? {}),
        ...(organization.sales_config ?? {}),
        numberings: (tenantCached?.salesConfig?.numberings ?? []).filter((n) => isUuid(n.id)),
      },
      quotesConfig: { ...base.quotesConfig, ...(organization.quotes_config ?? {}) },
      productPrefs: { ...base.productPrefs, ...(organization.product_prefs ?? {}) },
      customerPrefs: { ...base.customerPrefs, ...(organization.customer_prefs ?? {}) },
      rechargesConfig: { ...base.rechargesConfig, ...(organization.recharges_config ?? {}) },
      bankingPrefs: { ...base.bankingPrefs, ...(organization.banking_prefs ?? {}) },
      whatsappConfig: { ...base.whatsappConfig, ...(organization.whatsapp_config ?? {}) },
      cashSecurity: {
        ...base.cashSecurity,
        ...(tenantCached?.cashSecurity ?? {}),
        ...(organization.cash_security_config ?? {}),
      },
      emailNotifications:
        Array.isArray(organization.email_notifications) && organization.email_notifications.length > 0
          ? (organization.email_notifications as EmailNotificationRule[])
          : base.emailNotifications,
    }));

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const refreshTables = async () => {
      if (!supabase) return;
      const [
        { data: brs, error: brErr },
        { data: whs, error: whErr },
        { data: regs, error: regErr },
        { data: pls, error: plErr },
        { data: nums, error: numErr },
        { data: sellers, error: selErr },
        { data: members, error: memErr },
        { data: prodPrices },
      ] = await Promise.all([
        supabase.from('branches').select('*').eq('organization_id', organizationId).order('is_default', { ascending: false }),
        supabase.from('warehouses').select('*').eq('organization_id', organizationId).order('created_at', { ascending: true }),
        supabase.from('cash_registers').select('*').eq('organization_id', organizationId),
        supabase.from('price_lists').select('*').eq('organization_id', organizationId).order('is_default', { ascending: false }),
        supabase.from('sale_numbering_series').select('*').eq('organization_id', organizationId),
        supabase.from('standalone_sellers').select('*').eq('organization_id', organizationId),
        rpcGetOrgMembersSafe(organizationId),
        supabase.from('product_prices').select('price_list_id, product_id, quantity_tiers').eq('organization_id', organizationId),
      ]);
      if (!active) return;

      const brNameById = new Map<string, string>();
      (brs ?? []).forEach((b) => brNameById.set(b.id, b.name));
      const plNameById = new Map<string, string>();
      (pls ?? []).forEach((pl) => plNameById.set(pl.id, pl.name));

      const mappedBranches: BranchLocation[] | null = !brErr
        ? (brs ?? []).map((b) => ({
            id: b.id,
            name: b.name,
            isDefault: Boolean(b.is_default),
            defaultPriceList: plNameById.get(b.default_price_list_id) ?? 'Público',
            street: b.street || '',
            extNumber: b.ext_number || '',
            postalCode: b.postal_code || '',
            country: b.country || 'México',
            email: b.email || '',
            phone: b.phone || '',
          }))
        : null;

      const mappedUsers: UserAccount[] | null =
        !memErr && Array.isArray(members) && members.length > 0
          ? members.map((m: Record<string, any>) => {
              const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
              return {
                id: m.user_id,
                memberId: m.id,
                firstName: p?.first_name || 'Usuario',
                lastName: p?.last_name || '',
                phone: p?.phone || '',
                email: p?.email || '',
                role: m.role || 'limitado',
                permissions:
                  m.role === 'propietario' || m.role === 'administrador'
                    ? [...ALL_PERMISSION_IDS]
                    : Array.isArray(m.permissions)
                      ? m.permissions
                      : [],
                isSeller: Boolean(m.is_seller),
                assignedBranches: Array.isArray(m.assigned_branch_ids)
                  ? (m.assigned_branch_ids.map((id: string) => brNameById.get(id)).filter(Boolean) as string[])
                  : [],
                assignedRegisters: Array.isArray(m.assigned_register_ids) ? m.assigned_register_ids : [],
                hasPin: Boolean(m.has_pin),
                pinHash: null, // Nunca exponer pin_hash al navegador; verificación ocurre en servidor vía rpc_verify_security_pin
                isPinMaster:
                  typeof m.is_pin_master === 'boolean'
                    ? m.is_pin_master
                    : m.role === 'propietario',
                maxDiscountPercent:
                  m.max_discount_percent != null ? Number(m.max_discount_percent) : null,
                createdAt: m.created_at || new Date().toISOString(),
              };
            })
          : null;

      setState((prev) => {
        const nextBranches = mappedBranches ?? prev.branches;
        const activeBranchStillExists = nextBranches.some((b) => b.name === prev.activeBranchName);
        return {
          ...prev,
          users: mappedUsers ?? prev.users,
          branches: nextBranches,
          warehouses: !whErr
            ? (whs ?? []).map((w) => ({
                id: w.id,
                name: w.name,
                street: w.street || '',
                extNumber: w.ext_number || '',
                postalCode: w.postal_code || '',
                country: w.country || 'México',
              }))
            : prev.warehouses,
          standaloneSellers: !selErr
            ? (sellers ?? []).map((s) => ({
                id: s.id,
                firstName: s.first_name,
                lastName: s.last_name || '',
                assignedBranches: Array.isArray(s.assigned_branch_ids)
                  ? (s.assigned_branch_ids.map((id: string) => brNameById.get(id)).filter(Boolean) as string[])
                  : [],
                createdAt: s.created_at,
              }))
            : prev.standaloneSellers,
          registers: !regErr
            ? (regs ?? []).map((r) => ({
                id: r.id,
                branchName: brNameById.get(r.branch_id) ?? (nextBranches[0]?.name ?? 'Sucursal Principal'),
                name: r.name,
                isDefault: Boolean(r.is_default),
              }))
            : prev.registers,
          priceListsPrefs: !plErr
            ? {
                ...prev.priceListsPrefs,
                allowCustomPrices:
                  typeof (organization?.sales_config as Record<string, unknown> | undefined)?.allowCustomPrices === 'boolean'
                    ? Boolean((organization?.sales_config as Record<string, unknown>).allowCustomPrices)
                    : prev.priceListsPrefs.allowCustomPrices,
                lists: (pls ?? []).map((pl) => {
                  const tiersByProduct: Record<string, QuantityPriceTier[]> = {};
                  for (const pp of prodPrices ?? []) {
                    if (pp.price_list_id === pl.id && Array.isArray(pp.quantity_tiers) && pp.quantity_tiers.length > 0) {
                      tiersByProduct[pp.product_id] = pp.quantity_tiers as QuantityPriceTier[];
                    }
                  }
                  return {
                    id: pl.id,
                    name: pl.name,
                    isDefault: Boolean(pl.is_default),
                    quantityTiers:
                      Object.keys(tiersByProduct).length > 0
                        ? tiersByProduct
                        : prev.priceListsPrefs.lists.find((x) => x.name === pl.name)?.quantityTiers ?? {},
                  };
                }),
              }
            : prev.priceListsPrefs,
          salesConfig: !numErr
            ? {
                ...prev.salesConfig,
                numberings: (nums ?? []).map((n) => ({
                  id: n.id,
                  branchName: brNameById.get(n.branch_id) ?? (nextBranches[0]?.name ?? 'Sucursal Principal'),
                  name: n.name,
                  serie: n.serie || '',
                  nextNumber: Number(n.next_number) || 1,
                  isDefault: Boolean(n.is_default),
                })),
              }
            : prev.salesConfig,
          activeBranchName: activeBranchStillExists
            ? prev.activeBranchName
            : nextBranches[0]?.name ?? prev.activeBranchName,
        };
      });
      hydratedOrgIdRef.current = organizationId;
    };

    let dirtyWhileHidden = false;
    const scheduleRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void refreshTables();
      }, 180);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && dirtyWhileHidden) {
        dirtyWhileHidden = false;
        scheduleRefresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    void refreshTables();

    let channelHadDisconnect = false;
    const channel = supabase
      .channel(`prefs-${organizationId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'branches', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'warehouses', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cash_registers', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'price_lists', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sale_numbering_series', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'standalone_sellers', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'organization_members', filter: `organization_id=eq.${organizationId}` }, scheduleRefresh)
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          channelHadDisconnect = true;
        } else if (status === 'SUBSCRIBED' && channelHadDisconnect) {
          channelHadDisconnect = false;
          scheduleRefresh();
        }
      });

    const unsubReconnect = onNetworkReconnect(scheduleRefresh);

    return () => {
      active = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubReconnect();
      void supabase?.removeChannel(channel);
    };
  }, [configured, loading, isAuthenticated, organizationId, organization?.id]);

  // Propagar cambios en vivo de configuración de la organización recibidos por Realtime
  useEffect(() => {
    if (!organization || !organizationId || hydratedOrgIdRef.current !== organizationId) return;
    const generalPending = hasPendingMutationFor(`${organizationId}:general`);
    setState((prev) => ({
      ...prev,
      general: generalPending
        ? prev.general
        : {
            ...prev.general,
            businessName: organization.name || prev.general.businessName,
            email: organization.email ?? prev.general.email,
            phone: organization.phone ?? '',
            logoUrl: organization.logo_url ?? undefined,
            showPuntualBrand: organization.show_puntual_brand ?? prev.general.showPuntualBrand,
          },
      devices: { ...prev.devices, ...(organization.devices_config ?? {}) },
      clip: { ...prev.clip, ...(organization.clip_config ?? {}) },
      tickets: { ...prev.tickets, ...(organization.tickets_config ?? {}) },
      salesConfig: { ...prev.salesConfig, ...(organization.sales_config ?? {}) },
      quotesConfig: { ...prev.quotesConfig, ...(organization.quotes_config ?? {}) },
      productPrefs: { ...prev.productPrefs, ...(organization.product_prefs ?? {}) },
      customerPrefs: { ...prev.customerPrefs, ...(organization.customer_prefs ?? {}) },
      rechargesConfig: { ...prev.rechargesConfig, ...(organization.recharges_config ?? {}) },
      bankingPrefs: { ...prev.bankingPrefs, ...(organization.banking_prefs ?? {}) },
      whatsappConfig: { ...prev.whatsappConfig, ...(organization.whatsapp_config ?? {}) },
      cashSecurity: { ...prev.cashSecurity, ...(organization.cash_security_config ?? {}) },
    }));
  }, [organization, organizationId]);

  const allSellers: CombinedSeller[] = [
    ...state.users
      .filter((u) => u.isSeller)
      .map((u) => ({
        id: u.id,
        name: `${u.firstName} ${u.lastName}`.trim(),
        source: 'user' as const,
        email: u.email,
        assignedBranches: u.assignedBranches,
      })),
    ...state.standaloneSellers.map((s) => ({
      id: s.id,
      name: `${s.firstName} ${s.lastName}`.trim(),
      source: 'standalone' as const,
      assignedBranches: s.assignedBranches,
      commissionPercent: s.commissionPercent ?? 0,
    })),
  ];

  const allBranchNames = state.branches.map((b) => b.name);

  const activeUser =
    state.users.find((u) => u.id === state.activeUserId) ?? state.users[0];

  const setActiveUserId = (id: string) => {
    setState((prev) => ({ ...prev, activeUserId: id }));
  };

  const hasPermission = (permissionId: string): boolean => {
    if (!activeUser || activeUser.role === 'propietario' || activeUser.role === 'administrador') {
      return true;
    }
    return activeUser.permissions.includes(permissionId);
  };

  const canAccessBranch = (branchName: string): boolean => {
    if (!activeUser || activeUser.role !== 'limitado') return true;
    if (!activeUser.assignedBranches || activeUser.assignedBranches.length === 0) return true;
    return activeUser.assignedBranches.includes(branchName);
  };

  const canAccessRegister = (registerId: string): boolean => {
    if (!activeUser || activeUser.role !== 'limitado') return true;
    if (!activeUser.assignedRegisters || activeUser.assignedRegisters.length === 0) return true;
    return activeUser.assignedRegisters.includes(registerId);
  };

  const setActiveBranchName = (name: string) => {
    setState((prev) => ({ ...prev, activeBranchName: name, activeRegisterName: undefined }));
  };

  const effectiveBranchForReg = state.activeBranchName || state.branches[0]?.name || 'Sucursal Principal';
  const branchRegs = state.registers.filter((r) => r.branchName === effectiveBranchForReg && canAccessRegister(r.id));
  const boundReg = state.cashSecurity.bindRegisterToDevice
    ? getBoundRegisterForBranch(organizationId, effectiveBranchForReg)
    : null;
  const resolvedActiveRegisterName =
    (state.activeRegisterName && branchRegs.some((r) => r.name === state.activeRegisterName)
      ? state.activeRegisterName
      : null) ||
    (boundReg && branchRegs.some((r) => r.name === boundReg) ? boundReg : null) ||
    branchRegs.find((r) => r.isDefault)?.name ||
    branchRegs[0]?.name ||
    'Caja Principal';

  const setActiveRegisterName = (name: string) => {
    setState((prev) => ({ ...prev, activeRegisterName: name }));
    setBoundRegisterForBranch(organizationId, effectiveBranchForReg, name);
  };

  const updateCashSecurity = (patch: Partial<CashSecurityConfig>) => {
    setState((prev) => {
      const next: CashSecurityConfig = {
        ...prev.cashSecurity,
        ...patch,
        profile: patch.profile ?? 'personalizado',
      };
      patchLocalOrganization({ cash_security_config: next as unknown as Record<string, unknown> });
      if (organizationId) {
        void queueOrgConfigPatch(
          organizationId,
          'cash_security_config',
          { ...patch, profile: patch.profile ?? 'personalizado' } as Record<string, unknown>,
          'Seguridad de caja'
        );
        void syncSecurityAuditLogInsert(organizationId, {
          branchName: prev.activeBranchName,
          registerName: resolvedActiveRegisterName,
          action: 'config_cash_security_changed',
          severity: 'warning',
          actorName: activeUser ? `${activeUser.firstName} ${activeUser.lastName}`.trim() : 'Administrador',
          reason: `Cambio en Seguridad de Caja (${Object.keys(patch).join(', ')})`,
          details: patch as Record<string, unknown>,
        });
      }
      return { ...prev, cashSecurity: next };
    });
  };

  const applyCashSecurityPreset = (profile: Exclude<CashSecurityProfile, 'personalizado'>) => {
    const preset = { ...CASH_SECURITY_PRESETS[profile] };
    setState((prev) => ({ ...prev, cashSecurity: preset }));
    patchLocalOrganization({ cash_security_config: preset as unknown as Record<string, unknown> });
    if (organizationId) {
      void queueOrgConfigPatch(
        organizationId,
        'cash_security_config',
        preset as unknown as Record<string, unknown>,
        `Perfil de seguridad: ${profile}`
      );
    }
  };

  const setUserPin: PreferencesContextValue['setUserPin'] = async (userId, pin4, opts) => {
    if (pin4 !== null && pin4 !== undefined && !isValidFourDigitPin(pin4)) {
      return { ok: false, error: 'El PIN debe ser exactamente de 4 dígitos numéricos.' };
    }
    const targetUser = state.users.find((u) => u.id === userId);
    if (!targetUser) return { ok: false, error: 'Usuario no encontrado.' };
    const saltScope = organizationId || 'demo';
    const nextHash =
      pin4 === undefined
        ? (targetUser.pinHash ?? null)
        : pin4 === null
          ? null
          : await hashSecurityPin(pin4, saltScope);

    if (organizationId && targetUser.memberId) {
      const res = await rpcSetMemberPin(organizationId, {
        memberId: targetUser.memberId,
        pinHash: nextHash,
        isPinMaster: opts?.isPinMaster,
        maxDiscountPercent: opts?.maxDiscountPercent,
      });
      if (!res.ok) return { ok: false, error: res.error || 'No se pudo guardar el PIN.' };
    }

    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              hasPin: Boolean(nextHash),
              pinHash: organizationId ? null : nextHash,
              isPinMaster: opts?.isPinMaster !== undefined ? opts.isPinMaster : u.isPinMaster,
              maxDiscountPercent:
                opts?.maxDiscountPercent !== undefined ? opts.maxDiscountPercent : u.maxDiscountPercent,
            }
          : u
      ),
    }));

    // Limpiar cualquier bloqueo local al restablecer PIN
    saveLocalPinLockState(organizationId, userId, { isLocked: false, failedAttempts: 0 });
    return { ok: true };
  };

  const verifySecurityPin: PreferencesContextValue['verifySecurityPin'] = async (pin4, mode) => {
    if (!isValidFourDigitPin(pin4)) {
      return { ok: false, error: 'Ingresa 4 dígitos numéricos.' };
    }
    const uid = activeUser?.id || 'default';
    const saltScope = organizationId || 'demo';
    const pinHash = await hashSecurityPin(pin4, saltScope);
    const maxAttempts = Math.max(3, state.cashSecurity.pinMaxAttempts || 10);
    const lockoutMinutes = Math.max(1, state.cashSecurity.pinLockoutMinutes || 10);

    // 1. Intentar validación en servidor (autoritativa) si hay sesión Supabase y conexión
    if (organizationId) {
      const remote = await rpcVerifySecurityPin(organizationId, {
        pinHash,
        mode,
        maxAttempts,
        lockoutMinutes,
      });
      if (!remote.fallbackLocal) {
        if (remote.ok) {
          saveLocalPinLockState(organizationId, uid, { isLocked: false, failedAttempts: 0 });
          return {
            ok: true,
            authorizedByName: remote.authorizedByName,
            isMasterOverride: remote.isMasterOverride,
          };
        }
        const lockedUntilMs = remote.lockedUntil ? new Date(remote.lockedUntil).getTime() : undefined;
        if (mode === 'unlock') {
          const prevLocal = loadLocalPinLockState(organizationId, uid);
          saveLocalPinLockState(organizationId, uid, {
            isLocked: true,
            lockedAt: prevLocal.lockedAt || Date.now(),
            failedAttempts: remote.locked ? maxAttempts : maxAttempts - (remote.remainingAttempts ?? 0),
            lockoutUntil: lockedUntilMs,
          });
        }
        return {
          ok: false,
          locked: remote.locked,
          lockedUntil: lockedUntilMs,
          remainingAttempts: remote.remainingAttempts,
          error: remote.error || 'PIN incorrecto.',
        };
      }
    }

    // 2. Fallback offline / local con verificación criptográfica SHA-256 + persistencia de intentos
    const localState = loadLocalPinLockState(organizationId, uid);
    const now = Date.now();
    const masters = state.users.filter(
      (u) => (u.isPinMaster || u.role === 'propietario') && Boolean(u.pinHash)
    );
    const matchedMaster = masters.find((m) => m.pinHash === pinHash);

    if (mode === 'master') {
      if (matchedMaster) {
        saveLocalPinLockState(organizationId, uid, { isLocked: false, failedAttempts: 0 });
        return {
          ok: true,
          authorizedByName: `${matchedMaster.firstName} ${matchedMaster.lastName}`.trim() || matchedMaster.email,
          isMasterOverride: true,
        };
      }
      return { ok: false, error: 'PIN Master incorrecto.' };
    }

    // Modo unlock: si está bloqueado por 10 min, solo un PIN Master puede desbloquear de emergencia
    if (localState.lockoutUntil && localState.lockoutUntil > now) {
      if (matchedMaster) {
        saveLocalPinLockState(organizationId, uid, { isLocked: false, failedAttempts: 0 });
        return {
          ok: true,
          authorizedByName: `${matchedMaster.firstName} ${matchedMaster.lastName}`.trim() || matchedMaster.email,
          isMasterOverride: true,
        };
      }
      return {
        ok: false,
        locked: true,
        lockedUntil: localState.lockoutUntil,
        remainingAttempts: 0,
        error: 'Caja bloqueada temporalmente por exceso de intentos.',
      };
    }

    if (activeUser?.pinHash && activeUser.pinHash === pinHash) {
      saveLocalPinLockState(organizationId, uid, { isLocked: false, failedAttempts: 0 });
      return {
        ok: true,
        authorizedByName: `${activeUser.firstName} ${activeUser.lastName}`.trim() || activeUser.email,
        isMasterOverride: false,
      };
    }

    if (matchedMaster) {
      saveLocalPinLockState(organizationId, uid, { isLocked: false, failedAttempts: 0 });
      return {
        ok: true,
        authorizedByName: `${matchedMaster.firstName} ${matchedMaster.lastName}`.trim() || matchedMaster.email,
        isMasterOverride: true,
      };
    }

    const nextAttempts = (localState.failedAttempts || 0) + 1;
    if (nextAttempts >= maxAttempts) {
      const until = now + lockoutMinutes * 60_000;
      saveLocalPinLockState(organizationId, uid, {
        isLocked: true,
        lockedAt: localState.lockedAt || now,
        failedAttempts: nextAttempts,
        lockoutUntil: until,
      });
      return {
        ok: false,
        locked: true,
        lockedUntil: until,
        remainingAttempts: 0,
        error: `Límite de ${maxAttempts} intentos alcanzado. Caja bloqueada por ${lockoutMinutes} minutos.`,
      };
    }

    saveLocalPinLockState(organizationId, uid, {
      isLocked: true,
      lockedAt: localState.lockedAt || now,
      failedAttempts: nextAttempts,
    });
    return {
      ok: false,
      locked: false,
      remainingAttempts: Math.max(0, maxAttempts - nextAttempts),
      error: `PIN incorrecto. Te quedan ${Math.max(0, maxAttempts - nextAttempts)} intentos.`,
    };
  };

  const hasAnyMasterPinConfigured = state.users.some(
    (u) => (u.isPinMaster || u.role === 'propietario') && Boolean(u.hasPin || u.pinHash)
  );
  const hasActiveUserPinConfigured = Boolean(activeUser?.hasPin || activeUser?.pinHash);

  /* ---------------- General ---------------- */
  const updateGeneral = (patch: Partial<GeneralPreferences>) => {
    setState((prev) => ({ ...prev, general: { ...prev.general, ...patch } }));
    // Enviar ÚNICAMENTE los campos modificados para evitar re-escribir logo_url
    // (o columnas pesadas) en cada guardado y hacer el PATCH instantáneo.
    const dbPatch: Record<string, unknown> = {};
    if (patch.businessName !== undefined) dbPatch.name = patch.businessName;
    if (patch.email !== undefined) dbPatch.email = patch.email;
    if (patch.phone !== undefined) dbPatch.phone = patch.phone;
    if (patch.logoUrl !== undefined) dbPatch.logo_url = patch.logoUrl ?? null;
    if (patch.showPuntualBrand !== undefined) dbPatch.show_puntual_brand = patch.showPuntualBrand;
    if (Object.keys(dbPatch).length === 0) return;

    patchLocalOrganization(dbPatch);
    if (organizationId) {
      void queueOrgPatch(organizationId, dbPatch, 'Datos generales de Mi Tienda');
    }
  };

  /* ---------------- Usuarios ---------------- */
  const addUser: PreferencesContextValue['addUser'] = (payload) => {
    const tempId = `usr-${Date.now()}`;
    const created: UserAccount = {
      ...payload,
      id: tempId,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, users: [...prev.users, created] }));
    if (organizationId && payload.email?.trim()) {
      void inviteOrgMemberViaEdge(organizationId, {
        email: payload.email.trim(),
        firstName: payload.firstName,
        lastName: payload.lastName,
        phone: payload.phone,
        role: payload.role === 'administrador' ? 'administrador' : 'limitado',
        permissions: payload.permissions,
        isSeller: payload.isSeller,
      }).then((res) => {
        if (res.ok && res.userId) {
          setState((prev) => ({
            ...prev,
            users: prev.users.map((u) => (u.id === tempId ? { ...u, id: res.userId! } : u)),
          }));
        }
      });
    }
    return created;
  };

  const updateUser = (id: string, patch: Partial<UserAccount>) => {
    let resolvedBranchIds: string[] | undefined;
    if (patch.assignedBranches !== undefined) {
      resolvedBranchIds = patch.assignedBranches
        .map((name) => state.branches.find((b) => b.name === name)?.id)
        .filter((bid): bid is string => Boolean(bid && isUuid(bid)));
    }
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === id ? { ...u, ...patch } : u)),
    }));
    if (organizationId && isUuid(id)) {
      void syncOrgMemberUpdate(organizationId, id, {
        role: patch.role,
        permissions: patch.permissions,
        isSeller: patch.isSeller,
        assignedBranchIds: resolvedBranchIds,
        assignedRegisterIds: patch.assignedRegisters,
      });
      void syncSecurityAuditLogInsert(organizationId, {
        branchName: state.activeBranchName,
        registerName: resolvedActiveRegisterName,
        action: 'config_user_permissions_changed',
        severity: 'warning',
        actorName: activeUser ? `${activeUser.firstName} ${activeUser.lastName}`.trim() : 'Administrador',
        reason: `Actualización de usuario/permisos (${Object.keys(patch).join(', ')})`,
        details: { targetUserId: id, ...patch } as Record<string, unknown>,
      });
    }
  };

  const deleteUser = (id: string) => {
    setState((prev) => {
      const target = prev.users.find((u) => u.id === id);
      if (organizationId && target && target.role !== 'propietario' && isUuid(id)) {
        void syncOrgMemberUpdate(organizationId, id, { active: false });
      }
      return {
        ...prev,
        users: prev.users.filter((u) => u.id !== id || u.role === 'propietario'),
      };
    });
  };

  /* ---------------- Vendedores ---------------- */
  const addStandaloneSeller: PreferencesContextValue['addStandaloneSeller'] = (payload) => {
    const created: StandaloneSeller = {
      ...payload,
      id: newUuid(),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({ ...prev, standaloneSellers: [...prev.standaloneSellers, created] }));
    if (organizationId) void syncStandaloneSellerUpsert(organizationId, created);
    return created;
  };

  const updateStandaloneSeller = (id: string, patch: Partial<StandaloneSeller>) => {
    setState((prev) => {
      const next = prev.standaloneSellers.map((s) => (s.id === id ? { ...s, ...patch } : s));
      const target = next.find((s) => s.id === id);
      if (organizationId && target) void syncStandaloneSellerUpsert(organizationId, target);
      return { ...prev, standaloneSellers: next };
    });
  };

  const deleteStandaloneSeller = (id: string) => {
    setState((prev) => ({
      ...prev,
      standaloneSellers: prev.standaloneSellers.filter((s) => s.id !== id),
    }));
    if (organizationId) void syncStandaloneSellerDelete(organizationId, id);
  };

  /* ---------------- Dispositivos & Clip (Local por estación PC y Caja activa) ---------------- */
  const hardwareStorageKey = `puntual_local_hardware_v1_${organizationId || 'demo'}_${state.activeBranchName}_${resolvedActiveRegisterName}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(hardwareStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        devices?: Partial<DevicesPreferences>;
        clip?: Partial<ClipPreferences>;
      };
      if (parsed.devices || parsed.clip) {
        setState((prev) => ({
          ...prev,
          devices: parsed.devices ? { ...prev.devices, ...parsed.devices } : prev.devices,
          clip: parsed.clip ? { ...prev.clip, ...parsed.clip } : prev.clip,
        }));
      }
    } catch {
      // ignore corrupted local hardware config
    }
  }, [hardwareStorageKey]);

  const updateDevices = (patch: Partial<DevicesPreferences>) => {
    setState((prev) => {
      const next = { ...prev.devices, ...patch };
      try {
        localStorage.setItem(hardwareStorageKey, JSON.stringify({ devices: next, clip: prev.clip }));
      } catch {
        // ignore storage quota
      }
      return { ...prev, devices: next };
    });
  };

  const updateClip = (patch: Partial<ClipPreferences>) => {
    setState((prev) => {
      const next = { ...prev.clip, ...patch };
      try {
        localStorage.setItem(hardwareStorageKey, JSON.stringify({ devices: prev.devices, clip: next }));
      } catch {
        // ignore storage quota
      }
      return { ...prev, clip: next };
    });
  };

  /* ---------------- Tickets ---------------- */
  const updateTickets = (patch: Partial<TicketPreferences>) => {
    setState((prev) => {
      const nextTickets = { ...prev.tickets, ...patch };
      const nextCustomerPrefs =
        patch.showPortalQr !== undefined
          ? { ...prev.customerPrefs, showPortalQrInTickets: patch.showPortalQr }
          : prev.customerPrefs;
      if (organizationId) {
        void queueOrgConfigPatch(organizationId, 'tickets_config', patch as Record<string, unknown>, 'Configuración de tickets');
        if (patch.showPortalQr !== undefined) {
          void queueOrgConfigPatch(organizationId, 'customer_prefs', { showPortalQrInTickets: patch.showPortalQr }, 'Preferencias de clientes');
        }
      }
      return {
        ...prev,
        tickets: nextTickets,
        customerPrefs: nextCustomerPrefs,
      };
    });
  };

  /* ---------------- Sucursales y Almacenes ---------------- */
  const addBranch: PreferencesContextValue['addBranch'] = (payload) => {
    const created: BranchLocation = {
      ...payload,
      id: newUuid(),
      isDefault: false,
    };
    const newNum: SaleNumberingSeries = {
      id: newUuid(),
      branchName: created.name,
      name: 'Principal',
      serie: '',
      nextNumber: 1,
      isDefault: true,
    };
    const newReg: CashRegisterConfig = {
      id: newUuid(),
      branchName: created.name,
      name: 'Caja Principal',
      isDefault: true,
    };
    setState((prev) => ({
      ...prev,
      branches: [...prev.branches, created],
      salesConfig: {
        ...prev.salesConfig,
        numberings: [...prev.salesConfig.numberings, newNum],
      },
      registers: [...prev.registers, newReg],
    }));
    if (organizationId) {
      void (async () => {
        await syncBranchUpsert(organizationId, created);
        await syncCashRegisterUpsert(organizationId, newReg);
        await syncSaleNumberingUpsert(organizationId, newNum);
      })();
    }
    return created;
  };

  const updateBranch = (id: string, patch: Partial<BranchLocation>) => {
    setState((prev) => {
      const target = prev.branches.find((b) => b.id === id);
      const oldName = target?.name;
      const newName = patch.name ?? oldName;
      const nextBranches = prev.branches.map((b) => (b.id === id ? { ...b, ...patch } : b));
      const updated = nextBranches.find((b) => b.id === id);
      if (organizationId && updated) void syncBranchUpsert(organizationId, updated);
      return {
        ...prev,
        branches: nextBranches,
        salesConfig:
          oldName && newName && oldName !== newName
            ? {
                ...prev.salesConfig,
                numberings: prev.salesConfig.numberings.map((n) =>
                  n.branchName === oldName ? { ...n, branchName: newName } : n
                ),
              }
            : prev.salesConfig,
        registers:
          oldName && newName && oldName !== newName
            ? prev.registers.map((r) => (r.branchName === oldName ? { ...r, branchName: newName } : r))
            : prev.registers,
        activeBranchName: prev.activeBranchName === oldName && newName ? newName : prev.activeBranchName,
      };
    });
  };

  const deleteBranch: PreferencesContextValue['deleteBranch'] = async (id) => {
    const target = state.branches.find((b) => b.id === id);
    if (!target) return { ok: false, error: 'Sucursal no encontrada.' };
    if (target.isDefault) return { ok: false, error: 'No puedes eliminar la sucursal predeterminada.' };

    if (organizationId) {
      const res = await syncBranchDelete(organizationId, id);
      if (!res.ok) return res;
    }

    setState((prev) => {
      const remainingBranches = prev.branches.filter((b) => b.id !== id);
      return {
        ...prev,
        branches: remainingBranches,
        activeBranchName:
          prev.activeBranchName === target.name
            ? remainingBranches[0]?.name ?? prev.activeBranchName
            : prev.activeBranchName,
        salesConfig: {
          ...prev.salesConfig,
          numberings: prev.salesConfig.numberings.filter((n) => n.branchName !== target.name),
        },
        registers: prev.registers.filter((r) => r.branchName !== target.name),
      };
    });
    return { ok: true };
  };

  const addWarehouse: PreferencesContextValue['addWarehouse'] = (payload) => {
    const created: WarehouseLocation = { ...payload, id: newUuid() };
    setState((prev) => ({ ...prev, warehouses: [...prev.warehouses, created] }));
    if (organizationId) void syncWarehouseUpsert(organizationId, created);
    return created;
  };

  const updateWarehouse = (id: string, patch: Partial<WarehouseLocation>) => {
    setState((prev) => {
      const next = prev.warehouses.map((w) => (w.id === id ? { ...w, ...patch } : w));
      const target = next.find((w) => w.id === id);
      if (organizationId && target) void syncWarehouseUpsert(organizationId, target);
      return { ...prev, warehouses: next };
    });
  };

  const deleteWarehouse: PreferencesContextValue['deleteWarehouse'] = async (id) => {
    if (organizationId) {
      const res = await syncWarehouseDelete(organizationId, id);
      if (!res.ok) return res;
    }
    setState((prev) => ({ ...prev, warehouses: prev.warehouses.filter((w) => w.id !== id) }));
    return { ok: true };
  };

  /* ---------------- Ventas y Numeración ---------------- */
  const updateSalesConfig = (patch: Partial<SalesPreferences>) => {
    setState((prev) => {
      const next = { ...prev.salesConfig, ...patch };
      if (organizationId) {
        const cleanPatch: Record<string, unknown> = {};
        if (patch.allowOutOfStockSales !== undefined) cleanPatch.allowOutOfStockSales = patch.allowOutOfStockSales;
        if (patch.enforceMinMargin !== undefined) cleanPatch.enforceMinMargin = patch.enforceMinMargin;
        if (patch.minMarginPercent !== undefined) cleanPatch.minMarginPercent = patch.minMarginPercent;
        if (Object.keys(cleanPatch).length > 0) {
          void queueOrgConfigPatch(organizationId, 'sales_config', cleanPatch, 'Configuración de ventas');
        }
      }
      return { ...prev, salesConfig: next };
    });
  };

  const addSaleNumbering = (payload: Omit<SaleNumberingSeries, 'id'>) => {
    const created: SaleNumberingSeries = { ...payload, id: newUuid() };
    setState((prev) => ({
      ...prev,
      salesConfig: {
        ...prev.salesConfig,
        numberings: [...prev.salesConfig.numberings, created],
      },
    }));
    if (organizationId) void syncSaleNumberingUpsert(organizationId, created);
  };

  const updateSaleNumbering = (id: string, patch: Partial<SaleNumberingSeries>) => {
    setState((prev) => {
      const nextNums = prev.salesConfig.numberings.map((n) => (n.id === id ? { ...n, ...patch } : n));
      const target = nextNums.find((n) => n.id === id);
      if (organizationId && target) void syncSaleNumberingUpsert(organizationId, target);
      return {
        ...prev,
        salesConfig: { ...prev.salesConfig, numberings: nextNums },
      };
    });
  };

  const deleteSaleNumbering = (id: string) => {
    setState((prev) => {
      const target = prev.salesConfig.numberings.find((n) => n.id === id);
      if (target && !target.isDefault && organizationId) {
        void syncSaleNumberingDelete(organizationId, id);
      }
      return {
        ...prev,
        salesConfig: {
          ...prev.salesConfig,
          numberings: prev.salesConfig.numberings.filter((n) => n.id !== id || n.isDefault),
        },
      };
    });
  };

  const setDefaultSaleNumbering = (id: string) => {
    setState((prev) => {
      const target = prev.salesConfig.numberings.find((n) => n.id === id);
      if (!target) return prev;
      const nextNums = prev.salesConfig.numberings.map((n) =>
        n.branchName === target.branchName ? { ...n, isDefault: n.id === id } : n
      );
      if (organizationId) {
        nextNums
          .filter((n) => n.branchName === target.branchName)
          .forEach((n) => void syncSaleNumberingUpsert(organizationId, n));
      }
      return {
        ...prev,
        salesConfig: { ...prev.salesConfig, numberings: nextNums },
      };
    });
  };

  const consumeNextSaleFolio = (branchName?: string): string => {
    const targetBranch = branchName || state.activeBranchName || state.branches[0]?.name || 'Sucursal Centro';
    const series =
      state.salesConfig.numberings.find((n) => n.branchName === targetBranch && n.isDefault) ||
      state.salesConfig.numberings.find((n) => n.branchName === targetBranch) ||
      state.salesConfig.numberings[0];
    if (!series) return `#${Date.now().toString().slice(-4)}`;
    const folio = series.serie ? `${series.serie}-${series.nextNumber}` : `#${series.nextNumber}`;
    const updatedSeries = { ...series, nextNumber: series.nextNumber + 1 };
    setState((prev) => ({
      ...prev,
      salesConfig: {
        ...prev.salesConfig,
        numberings: prev.salesConfig.numberings.map((n) => (n.id === series.id ? updatedSeries : n)),
      },
    }));
    // En modo nube, rpc_complete_pos_sale_v2 incrementa sale_numbering_series atómicamente con FOR UPDATE;
    // evitar sobrescribirlo desde el cliente para no provocar saltos dobles de folio.
    return folio;
  };

  /* ---------------- Cotizaciones ---------------- */
  const updateQuotesConfig = (patch: Partial<QuotesPreferences>) => {
    setState((prev) => {
      const next = { ...prev.quotesConfig, ...patch };
      if (organizationId) void queueOrgConfigPatch(organizationId, 'quotes_config', patch as Record<string, unknown>, 'Configuración de cotizaciones');
      return { ...prev, quotesConfig: next };
    });
  };

  /* ---------------- Cajas ---------------- */
  const addCashRegister = (branchName: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const created: CashRegisterConfig = { id: newUuid(), branchName, name: clean, isDefault: false };
    setState((prev) => ({
      ...prev,
      registers: [...prev.registers, created],
    }));
    if (organizationId) void syncCashRegisterUpsert(organizationId, created);
  };

  const updateCashRegister = (id: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setState((prev) => {
      const next = prev.registers.map((r) => (r.id === id ? { ...r, name: clean } : r));
      const target = next.find((r) => r.id === id);
      if (organizationId && target) void syncCashRegisterUpsert(organizationId, target);
      return { ...prev, registers: next };
    });
  };

  const deleteCashRegister = (id: string) => {
    setState((prev) => {
      const target = prev.registers.find((r) => r.id === id);
      if (target && !target.isDefault && organizationId) {
        void syncCashRegisterDelete(organizationId, id);
      }
      return {
        ...prev,
        registers: prev.registers.filter((r) => r.id !== id || r.isDefault),
      };
    });
  };

  /* ---------------- Productos ---------------- */
  const updateProductPrefs = (patch: Partial<ProductPreferences>) => {
    setState((prev) => {
      const next = { ...prev.productPrefs, ...patch };
      if (organizationId) void queueOrgConfigPatch(organizationId, 'product_prefs', patch as Record<string, unknown>, 'Preferencias de productos');
      return { ...prev, productPrefs: next };
    });
  };

  const setCategoryMeta = (categoryName: string, meta: Partial<CategoryMeta>) => {
    const existing = state.productPrefs.categoryMeta[categoryName] ?? { showInCatalog: true };
    const merged: CategoryMeta = { ...existing, ...meta };
    const nextCategoryMeta = {
      ...state.productPrefs.categoryMeta,
      [categoryName]: merged,
    };
    setState((prev) => ({
      ...prev,
      productPrefs: {
        ...prev.productPrefs,
        categoryMeta: nextCategoryMeta,
      },
    }));
    if (organizationId) {
      void queueOrgConfigPatch(organizationId, 'product_prefs', { categoryMeta: nextCategoryMeta }, 'Visibilidad de categoría');
      void syncCategoryUpsert(organizationId, categoryName, merged);
    }
  };

  const renameCategoryMeta = (oldName: string, newName: string) => {
    const clean = newName.trim();
    if (!clean || clean === oldName) return;
    const nextCategoryMeta = { ...state.productPrefs.categoryMeta };
    if (nextCategoryMeta[oldName]) {
      nextCategoryMeta[clean] = nextCategoryMeta[oldName];
      delete nextCategoryMeta[oldName];
      setState((prev) => ({
        ...prev,
        productPrefs: {
          ...prev.productPrefs,
          categoryMeta: nextCategoryMeta,
        },
      }));
      if (organizationId) {
        void queueOrgConfigPatch(organizationId, 'product_prefs', { categoryMeta: nextCategoryMeta }, 'Renombrar categoría');
      }
    }
  };

  const deleteCategoryMeta = (categoryName: string) => {
    if (!state.productPrefs.categoryMeta[categoryName]) return;
    const nextCategoryMeta = { ...state.productPrefs.categoryMeta };
    delete nextCategoryMeta[categoryName];
    setState((prev) => ({
      ...prev,
      productPrefs: {
        ...prev.productPrefs,
        categoryMeta: nextCategoryMeta,
      },
    }));
    if (organizationId) {
      void queueOrgConfigPatch(organizationId, 'product_prefs', { categoryMeta: nextCategoryMeta }, 'Eliminar categoría');
    }
  };

  /* ---------------- Listas de Precios ---------------- */
  const addPriceList = (name: string): PriceListDefinition => {
    const created: PriceListDefinition = {
      id: newUuid(),
      name: name.trim(),
      isDefault: false,
      quantityTiers: {},
    };
    setState((prev) => ({
      ...prev,
      priceListsPrefs: {
        ...prev.priceListsPrefs,
        lists: [...prev.priceListsPrefs.lists, created],
      },
    }));
    if (organizationId) void syncPriceListUpsert(organizationId, created);
    return created;
  };

  const renamePriceList = (id: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setState((prev) => {
      const target = prev.priceListsPrefs.lists.find((l) => l.id === id);
      const oldName = target?.name;
      const nextLists = prev.priceListsPrefs.lists.map((l) => (l.id === id ? { ...l, name: clean } : l));
      const updated = nextLists.find((l) => l.id === id);
      if (organizationId && updated) void syncPriceListUpsert(organizationId, updated);
      return {
        ...prev,
        priceListsPrefs: { ...prev.priceListsPrefs, lists: nextLists },
        branches:
          oldName
            ? prev.branches.map((b) => (b.defaultPriceList === oldName ? { ...b, defaultPriceList: clean } : b))
            : prev.branches,
      };
    });
  };

  const deletePriceList = (id: string) => {
    setState((prev) => {
      const target = prev.priceListsPrefs.lists.find((l) => l.id === id);
      if (!target || target.isDefault) return prev;
      if (organizationId) void syncPriceListDelete(organizationId, id);
      return {
        ...prev,
        priceListsPrefs: {
          ...prev.priceListsPrefs,
          lists: prev.priceListsPrefs.lists.filter((l) => l.id !== id),
        },
        branches: prev.branches.map((b) =>
          b.defaultPriceList === target.name ? { ...b, defaultPriceList: 'Público' } : b
        ),
      };
    });
  };

  const setPriceListQuantityTiers = (listId: string, productId: string, tiers: QuantityPriceTier[]) => {
    setState((prev) => ({
      ...prev,
      priceListsPrefs: {
        ...prev.priceListsPrefs,
        lists: prev.priceListsPrefs.lists.map((l) =>
          l.id === listId ? { ...l, quantityTiers: { ...l.quantityTiers, [productId]: tiers } } : l
        ),
      },
    }));
    if (organizationId) {
      void syncPriceListQuantityTiers(organizationId, listId, productId, tiers);
    }
  };

  const updatePriceListsPrefs = (patch: Partial<PriceListsPreferences>) => {
    setState((prev) => ({
      ...prev,
      priceListsPrefs: { ...prev.priceListsPrefs, ...patch },
    }));
    if (organizationId && patch.allowCustomPrices !== undefined) {
      void queueOrgConfigPatch(
        organizationId,
        'sales_config',
        { allowCustomPrices: patch.allowCustomPrices },
        'Precios personalizados'
      );
    }
  };

  /* ---------------- Clientes ---------------- */
  const updateCustomerPrefs = (patch: Partial<CustomerPreferences>) => {
    setState((prev) => {
      const nextCust = { ...prev.customerPrefs, ...patch };
      const nextTickets =
        patch.showPortalQrInTickets !== undefined
          ? { ...prev.tickets, showPortalQr: patch.showPortalQrInTickets }
          : prev.tickets;
      if (organizationId) {
        void queueOrgConfigPatch(organizationId, 'customer_prefs', patch as Record<string, unknown>, 'Preferencias de clientes');
        if (patch.showPortalQrInTickets !== undefined) {
          void queueOrgConfigPatch(organizationId, 'tickets_config', { showPortalQr: patch.showPortalQrInTickets }, 'Configuración de tickets');
        }
      }
      return { ...prev, customerPrefs: nextCust, tickets: nextTickets };
    });
  };

  /* ---------------- Recargas / Bancos / WhatsApp / Notificaciones ---------------- */
  const updateRechargesConfig = (patch: Partial<RechargesPreferences>) => {
    setState((prev) => {
      const next = { ...prev.rechargesConfig, ...patch };
      if (organizationId) void queueOrgConfigPatch(organizationId, 'recharges_config', patch as Record<string, unknown>, 'Configuración de recargas');
      return { ...prev, rechargesConfig: next };
    });
  };

  const updateBankingPrefs = (patch: Partial<BankingPreferences>) => {
    setState((prev) => {
      const next = { ...prev.bankingPrefs, ...patch };
      if (organizationId) void queueOrgConfigPatch(organizationId, 'banking_prefs', patch as Record<string, unknown>, 'Preferencias bancarias');
      return { ...prev, bankingPrefs: next };
    });
  };

  const updateWhatsAppConfig = (patch: Partial<WhatsAppPreferences>) => {
    setState((prev) => {
      const next = { ...prev.whatsappConfig, ...patch };
      if (organizationId) void queueOrgConfigPatch(organizationId, 'whatsapp_config', patch as Record<string, unknown>, 'Configuración de WhatsApp');
      return { ...prev, whatsappConfig: next };
    });
  };

  const updateNotificationRecipients = (id: EmailNotificationRule['id'], recipients: string[]) => {
    const next = state.emailNotifications.map((r) => (r.id === id ? { ...r, recipients } : r));
    setState((prev) => ({ ...prev, emailNotifications: next }));
    patchLocalOrganization({ email_notifications: next });
    if (organizationId) void queueOrgPatch(organizationId, { email_notifications: next }, 'Notificaciones por correo');
  };

  return (
    <PreferencesContext.Provider
      value={{
        ...state,
        allSellers,
        allBranchNames,
        activeUser,
        setActiveUserId,
        hasPermission,
        canAccessBranch,
        canAccessRegister,
        setActiveBranchName,
        resolvedActiveRegisterName,
        setActiveRegisterName,
        updateCashSecurity,
        applyCashSecurityPreset,
        setUserPin,
        verifySecurityPin,
        hasAnyMasterPinConfigured,
        hasActiveUserPinConfigured,
        updateGeneral,
        addUser,
        updateUser,
        deleteUser,
        addStandaloneSeller,
        updateStandaloneSeller,
        deleteStandaloneSeller,
        updateDevices,
        updateClip,
        updateTickets,
        addBranch,
        updateBranch,
        deleteBranch,
        addWarehouse,
        updateWarehouse,
        deleteWarehouse,
        updateSalesConfig,
        addSaleNumbering,
        updateSaleNumbering,
        deleteSaleNumbering,
        setDefaultSaleNumbering,
        consumeNextSaleFolio,
        updateQuotesConfig,
        addCashRegister,
        updateCashRegister,
        deleteCashRegister,
        updateProductPrefs,
        setCategoryMeta,
        renameCategoryMeta,
        deleteCategoryMeta,
        addPriceList,
        renamePriceList,
        deletePriceList,
        setPriceListQuantityTiers,
        updatePriceListsPrefs,
        updateCustomerPrefs,
        updateRechargesConfig,
        updateBankingPrefs,
        updateWhatsAppConfig,
        updateNotificationRecipients,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences debe usarse dentro de PreferencesProvider');
  return ctx;
}

/**
 * Devuelve las sucursales reales configuradas por el tenant (con fallback seguro a BRANCHES).
 */
export function useTenantBranches() {
  const { allBranchNames, activeBranchName } = usePreferences();
  const branchList: string[] = allBranchNames.length > 0 ? allBranchNames : [...BRANCHES];
  const defaultBranch: string =
    (activeBranchName && branchList.includes(activeBranchName) ? activeBranchName : branchList[0]) ||
    BRANCHES[0];
  return { branchList, defaultBranch };
}

/* ------------------------------------------------------------------ */
/* Generador unificado de HTML para Tickets configurado en Preferencias*/
/* ------------------------------------------------------------------ */

function buildMiniBarcodeSvg(codeText: string): string {
  const clean = codeText.replace(/[^A-Za-z0-9-]/g, '').toUpperCase() || 'PP-0000001';
  const bars: string[] = [];
  let x = 4;
  // Patrón determinista visualmente fiel a Code-128 para el folio
  const seedStr = `*${clean}*`;
  for (let i = 0; i < seedStr.length; i++) {
    const code = seedStr.charCodeAt(i);
    const pattern = [
      (code & 1) ? 2 : 1,
      (code & 2) ? 1 : 2,
      (code & 4) ? 3 : 1,
      (code & 8) ? 1 : 2,
      (code & 16) ? 2 : 1,
      1,
    ];
    for (let j = 0; j < pattern.length; j++) {
      const w = pattern[j];
      if (j % 2 === 0) {
        bars.push(`<rect x="${x}" y="0" width="${w}" height="28" fill="#09090b" />`);
      }
      x += w;
    }
  }
  const totalW = x + 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} 28" style="height:26px;max-width:170px;width:auto;display:block;margin:6px auto 2px;">${bars.join('')}</svg>`;
}

export function buildConfiguredTicketHtml(params: {
  general: GeneralPreferences;
  tickets: TicketPreferences;
  folio: string;
  saleId?: string;
  isOrder?: boolean;
  isReprint?: boolean;
  branchName?: string;
  branchLocation?: Partial<BranchLocation>;
  registerName?: string;
  sellerName?: string;
  customerName: string;
  customerId?: string;
  methodLabel: string;
  deliveryText?: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  subtotal: number;
  discount: number;
  total: number;
  paidAmount?: number;
  change?: number;
}) {
  const { general, tickets } = params;
  const tpl: TicketTemplateId = tickets.templateId ?? 'ejecutivo_limpio';
  const showBarcode = tickets.showFolioBarcode !== false && tpl !== 'eco_express';
  const logoSrc = tpl === 'eco_express' ? undefined : (tickets.ticketLogoUrl || general.logoUrl);
  // Nunca referenciar PuntualPOS en el texto de agradecimiento al pie: siempre usar el nombre del negocio
  const rawFooter = (tickets.footerText || '').trim();
  const resolvedFooterText =
    !rawFooter || /puntualpos/i.test(rawFooter)
      ? `¡Gracias por tu compra en ${general.businessName}!`
      : rawFooter;
  const branchAddr = params.branchLocation
    ? [
        params.branchLocation.street,
        params.branchLocation.extNumber,
        params.branchLocation.postalCode ? `CP ${params.branchLocation.postalCode}` : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  const globalAddr = [
    tickets.addressStreet,
    tickets.addressNumber,
    tickets.addressCity,
    tickets.addressPostalCode ? `CP ${tickets.addressPostalCode}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const address = branchAddr || globalAddr;

  const nowStr = new Date().toLocaleString('es-MX', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const resolvedPhone = params.branchLocation?.phone || general.phone;
  const resolvedEmail = params.branchLocation?.email || general.email;
  const contactLine = [
    resolvedPhone ? `Tel: ${resolvedPhone}` : '',
    resolvedEmail || '',
  ]
    .filter(Boolean)
    .join(' · ');

  const portalUrl =
    typeof window !== 'undefined' && params.customerId
      ? `${window.location.origin}/portal/${params.customerId}`
      : typeof window !== 'undefined' && params.saleId
        ? `${window.location.origin}/portal/venta/${params.saleId}`
        : typeof window !== 'undefined'
          ? `${window.location.origin}/tienda`
          : 'puntualpos.mx/tienda';

  const shortPortalLabel = portalUrl.replace(/^https?:\/\//, '');
  const paidShown = params.paidAmount !== undefined ? params.paidAmount : params.total;
  const balanceDue = Math.max(0, params.total - paidShown);
  const changeShown = params.change ?? 0;

  const folioCode = `PP-${params.folio.replace(/[^0-9A-Za-z]/g, '').padStart(7, '0')}`;

  const brandFooterHtml = general.showPuntualBrand
    ? `<div style="text-align:center;font-size:9px;color:#52525b;margin-top:4px;line-height:1.35;">
         <div>PuntualPOS · El software para administrar tu negocio</div>
         <div style="font-size:8.5px;">www.puntualpos.com</div>
       </div>`
    : '';

  const barcodeFooterHtml = showBarcode
    ? `<div style="text-align:center;margin-top:4px;">
         ${buildMiniBarcodeSvg(folioCode)}
         <div style="font-size:8.5px;letter-spacing:0.08em;color:#3f3f46;font-family:monospace;">${folioCode}</div>
       </div>`
    : '';

  const qrBlockHtml = (compact = false) =>
    tickets.showPortalQr && portalUrl
      ? `<div style="margin-top:${compact ? '6px' : '10px'};text-align:center;">
           <div style="display:flex;align-items:center;gap:6px;justify-content:center;font-size:${compact ? '9px' : '9.5px'};font-weight:800;letter-spacing:0.04em;color:#09090b;">
             <span style="flex:1;height:1px;background:#d4d4d8;max-width:26px;"></span>
             <span>PORTAL DE CLIENTES Y SEGUIMIENTO</span>
             <span style="flex:1;height:1px;background:#d4d4d8;max-width:26px;"></span>
           </div>
           ${!compact ? `<div style="font-size:9.5px;color:#52525b;margin-top:2px;">Escanea para facturar y ver tu historial</div>` : ''}
           ${generateOfflineQrSvg(portalUrl, compact ? 76 : 96)}
           <div style="font-size:8.5px;color:#3f3f46;word-break:break-all;">${shortPortalLabel}</div>
         </div>`
      : '';

  const itemBlocks = params.items
    .map(
      (it) => `
      <div class="t-item" style="margin:${tpl === 'eco_express' ? '2px 0' : '5px 0'};">
        <div class="t-item-name" style="font-weight:700;">${it.name}</div>
        <div class="t-item-sub" style="display:flex;justify-content:space-between;">
          <span>${it.quantity} × $${it.unitPrice.toFixed(2)}</span>
          <span style="font-weight:700;">$${(it.unitPrice * it.quantity).toFixed(2)}</span>
        </div>
      </div>`
    )
    .join('');

  let singleTicket = '';

  if (tpl === 'ejecutivo_limpio') {
    // Plantilla Ejecutivo Limpio (diseño moderno en 2 columnas)
    singleTicket = `
      <div style="font-family:Inter,system-ui,-apple-system,sans-serif;color:#111827;line-height:1.38;">
        ${params.isReprint ? `<div class="t-reprint">*** REIMPRESIÓN / COPIA ***</div>` : ''}
        <div style="text-align:center;padding-bottom:8px;">
          ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="max-height:48px;max-width:110px;object-fit:contain;filter:grayscale(100%) contrast(1.25);margin:0 auto 6px;display:block;" />` : ''}
          <div style="font-size:17px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">${general.businessName}</div>
          ${contactLine ? `<div style="font-size:9.5px;color:#3f3f46;margin-top:2px;">${contactLine}</div>` : ''}
          ${address ? `<div style="font-size:9px;color:#52525b;margin-top:1px;">${address}</div>` : ''}
          ${tickets.headerText ? `<div style="font-size:10px;font-weight:600;margin-top:4px;">${tickets.headerText}</div>` : ''}
        </div>

        <div style="border-top:1px solid #a1a1aa;border-bottom:1px dotted #a1a1aa;height:3px;margin:4px 0 8px;"></div>

        <div style="text-align:center;margin-bottom:8px;">
          <div style="font-size:12px;font-weight:800;letter-spacing:0.03em;text-transform:uppercase;">
            ${params.isOrder ? 'COMPROBANTE DE PEDIDO' : 'TICKET DE VENTA'} ${params.folio}
          </div>
          <div style="font-size:10px;color:#3f3f46;margin-top:1px;">${nowStr}</div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:9.8px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #e4e4e7;">
          <div style="padding-right:6px;border-right:1px dotted #a1a1aa;">
            ${params.branchName ? `<div>Sucursal: <strong>${params.branchName}</strong></div>` : ''}
            <div>Cliente: <strong>${params.customerName}</strong></div>
            <div>Método de Pago: <strong>${params.methodLabel}</strong></div>
            ${params.deliveryText ? `<div>Entrega: ${params.deliveryText}</div>` : ''}
          </div>
          <div style="text-align:right;">
            ${params.registerName ? `<div>Caja: <strong>${params.registerName}</strong></div>` : ''}
            ${params.sellerName ? `<div>Atendió: <strong>${params.sellerName}</strong></div>` : ''}
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;font-size:9.5px;font-weight:800;letter-spacing:0.03em;padding-bottom:4px;border-bottom:1px solid #d4d4d8;">
          <span>ARTÍCULO / CANT × PRECIO</span>
          <span>IMPORTE</span>
        </div>

        <div style="padding:4px 0;font-size:10.5px;">${itemBlocks}</div>

        <div style="border-top:1px solid #d4d4d8;padding-top:5px;font-size:10.5px;">
          <div style="display:flex;justify-content:space-between;">
            <span>Subtotal:</span>
            <span>$${params.subtotal.toFixed(2)}</span>
          </div>
          ${params.discount > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Descuento:</span><span>-$${params.discount.toFixed(2)}</span></div>` : ''}
        </div>

        <div style="border-top:1px solid #18181b;margin-top:5px;padding-top:5px;">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;">
            <span>TOTAL MXN:</span>
            <span>$${params.total.toFixed(2)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:10px;color:#27272a;margin-top:2px;">
            <span>Pagado (${params.methodLabel}):</span>
            <span>$${paidShown.toFixed(2)}</span>
          </div>
          ${balanceDue > 0.01 ? `<div style="display:flex;justify-content:space-between;font-size:10px;font-weight:700;"><span>Saldo pendiente:</span><span>$${balanceDue.toFixed(2)}</span></div>` : ''}
          <div style="display:flex;justify-content:space-between;font-size:10px;color:#27272a;">
            <span>Cambio:</span>
            <span>$${changeShown.toFixed(2)}</span>
          </div>
        </div>

        ${qrBlockHtml(false)}

        <div style="border-top:1px solid #d4d4d8;margin-top:8px;padding-top:6px;text-align:center;">
          ${resolvedFooterText ? `<div style="font-size:10px;font-weight:700;color:#18181b;">${resolvedFooterText}</div>` : ''}
          ${brandFooterHtml}
          ${barcodeFooterHtml}
        </div>
      </div>
    `;
  } else if (tpl === 'eco_express') {
    // Plantilla Ultra Ahorro Express (mínima tinta / calor)
    singleTicket = `
      <div style="font-size:10.5px;line-height:1.25;">
        ${params.isReprint ? `<div class="t-reprint">COPIA / REIMPRESION</div>` : ''}
        <div class="t-center t-bold" style="font-size:12px;">${general.businessName.toUpperCase()}</div>
        ${general.phone ? `<div class="t-center" style="font-size:9.5px;">${general.phone}</div>` : ''}
        ${tickets.headerText ? `<div class="t-center" style="font-size:9.5px;">${tickets.headerText}</div>` : ''}
        <hr class="t-sep" />
        <div class="t-row"><span>${params.isOrder ? 'PEDIDO' : 'TICKET'} ${params.folio}</span><span>${nowStr}</span></div>
        <div class="t-row"><span>Cli: ${params.customerName}</span><span>${params.methodLabel}</span></div>
        ${params.deliveryText ? `<div>Ent: ${params.deliveryText}</div>` : ''}
        <hr class="t-sep" />
        <div>${itemBlocks}</div>
        <hr class="t-sep" />
        ${params.discount > 0 ? `<div class="t-row"><span>Desc:</span><span>-$${params.discount.toFixed(2)}</span></div>` : ''}
        <div class="t-row t-bold" style="font-size:12px;"><span>TOTAL MXN:</span><span>$${params.total.toFixed(2)}</span></div>
        ${changeShown > 0 ? `<div class="t-row"><span>Cambio:</span><span>$${changeShown.toFixed(2)}</span></div>` : ''}
        ${balanceDue > 0.01 ? `<div class="t-row t-bold"><span>Saldo:</span><span>$${balanceDue.toFixed(2)}</span></div>` : ''}
        ${qrBlockHtml(true)}
        ${resolvedFooterText ? `<div class="t-center" style="font-size:9.5px;margin-top:4px;">${resolvedFooterText}</div>` : ''}
        ${general.showPuntualBrand ? `<div class="t-center" style="font-size:8.5px;margin-top:2px;">PuntualPOS · puntualpos.com</div>` : ''}
      </div>
    `;
  } else if (tpl === 'boutique_elegante') {
    // Plantilla Boutique / Marca (marco editorial y recuadro de total)
    singleTicket = `
      <div style="font-family:Georgia,'Times New Roman',serif;color:#111827;line-height:1.4;">
        ${params.isReprint ? `<div class="t-reprint" style="font-family:sans-serif;">*** REIMPRESIÓN / COPIA ***</div>` : ''}
        <div style="border:1.5px solid #18181b;padding:8px 6px;text-align:center;margin-bottom:8px;">
          ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="max-height:44px;max-width:110px;object-fit:contain;filter:grayscale(100%) contrast(1.2);margin:0 auto 5px;display:block;" />` : ''}
          <div style="font-size:16px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">${general.businessName}</div>
          ${address ? `<div style="font-family:sans-serif;font-size:9px;color:#3f3f46;margin-top:2px;">${address}</div>` : ''}
          ${contactLine ? `<div style="font-family:sans-serif;font-size:9px;color:#52525b;">${contactLine}</div>` : ''}
          ${tickets.headerText ? `<div style="font-style:italic;font-size:10px;margin-top:4px;">${tickets.headerText}</div>` : ''}
        </div>

        <div style="font-family:Inter,system-ui,sans-serif;font-size:9.8px;">
          <div style="text-align:center;font-weight:700;letter-spacing:0.06em;margin-bottom:4px;">
            ${params.isOrder ? 'ORDEN DE PEDIDO' : 'NOTA DE COMPRA'} · ${params.folio}
          </div>
          <div style="text-align:center;font-size:9px;color:#52525b;margin-bottom:8px;">${nowStr}</div>

          <div style="border-top:1px solid #d4d4d8;border-bottom:1px solid #d4d4d8;padding:5px 0;margin-bottom:8px;font-size:9.5px;">
            <div class="t-row"><span>Cliente:</span><strong>${params.customerName}</strong></div>
            ${params.branchName ? `<div class="t-row"><span>Sucursal:</span><span>${params.branchName}</span></div>` : ''}
            ${params.sellerName ? `<div class="t-row"><span>Asesor:</span><span>${params.sellerName}</span></div>` : ''}
            <div class="t-row"><span>Pago:</span><strong>${params.methodLabel}</strong></div>
            ${params.deliveryText ? `<div><strong>Entrega:</strong> ${params.deliveryText}</div>` : ''}
          </div>

          <div style="font-size:10px;">${itemBlocks}</div>

          <div style="border:1.5px solid #18181b;padding:6px 8px;margin-top:8px;">
            <div class="t-row" style="font-size:10px;"><span>Subtotal</span><span>$${params.subtotal.toFixed(2)}</span></div>
            ${params.discount > 0 ? `<div class="t-row" style="font-size:10px;"><span>Descuento</span><span>-$${params.discount.toFixed(2)}</span></div>` : ''}
            <div class="t-row" style="font-size:13px;font-weight:800;margin-top:3px;padding-top:3px;border-top:1px dashed #71717a;">
              <span>TOTAL MXN</span><span>$${params.total.toFixed(2)}</span>
            </div>
            ${changeShown > 0 ? `<div class="t-row" style="font-size:9.5px;margin-top:2px;"><span>Cambio</span><span>$${changeShown.toFixed(2)}</span></div>` : ''}
            ${balanceDue > 0.01 ? `<div class="t-row" style="font-size:9.5px;font-weight:700;"><span>Saldo pendiente</span><span>$${balanceDue.toFixed(2)}</span></div>` : ''}
          </div>

          ${qrBlockHtml(false)}
          ${resolvedFooterText ? `<div style="text-align:center;font-family:Georgia,serif;font-style:italic;font-size:10.5px;margin-top:8px;">${resolvedFooterText}</div>` : ''}
          ${brandFooterHtml}
          ${barcodeFooterHtml}
        </div>
      </div>
    `;
  } else if (tpl === 'impacto_pro') {
    // Plantilla Alto Impacto Pro (cabecera oscura invertida + banda de total)
    singleTicket = `
      <div style="font-family:Inter,system-ui,-apple-system,sans-serif;color:#09090b;line-height:1.35;">
        ${params.isReprint ? `<div class="t-reprint">*** REIMPRESIÓN / COPIA ***</div>` : ''}
        <div style="background:#09090b;color:#ffffff;padding:10px 8px;text-align:center;border-radius:4px;margin-bottom:8px;">
          ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="max-height:42px;max-width:100px;object-fit:contain;background:#fff;padding:3px;border-radius:4px;margin:0 auto 6px;display:block;" />` : ''}
          <div style="font-size:15px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;">${general.businessName}</div>
          ${contactLine ? `<div style="font-size:9px;opacity:0.85;margin-top:2px;">${contactLine}</div>` : ''}
          ${address ? `<div style="font-size:8.5px;opacity:0.75;">${address}</div>` : ''}
        </div>

        ${tickets.headerText ? `<div style="text-align:center;font-size:10px;font-weight:700;margin-bottom:6px;">${tickets.headerText}</div>` : ''}

        <div style="display:flex;justify-content:space-between;align-items:center;font-size:10px;font-weight:800;border-bottom:2px solid #09090b;padding-bottom:4px;margin-bottom:6px;">
          <span>${params.isOrder ? 'PEDIDO' : 'VENTA'} ${params.folio}</span>
          <span style="font-weight:600;">${nowStr}</span>
        </div>

        <div style="font-size:9.8px;margin-bottom:8px;">
          <div class="t-row"><span>Cliente:</span><strong>${params.customerName}</strong></div>
          ${params.branchName ? `<div class="t-row"><span>Sucursal / Caja:</span><span>${params.branchName}${params.registerName ? ` · ${params.registerName}` : ''}</span></div>` : ''}
          ${params.sellerName ? `<div class="t-row"><span>Atendió:</span><span>${params.sellerName}</span></div>` : ''}
          <div class="t-row"><span>Forma de Pago:</span><strong>${params.methodLabel}</strong></div>
          ${params.deliveryText ? `<div><strong>Entrega:</strong> ${params.deliveryText}</div>` : ''}
        </div>

        <div style="border-top:1px dashed #18181b;border-bottom:1px dashed #18181b;padding:4px 0;font-size:10.5px;">
          ${itemBlocks}
        </div>

        <div style="font-size:10px;margin-top:6px;">
          <div class="t-row"><span>Subtotal:</span><span>$${params.subtotal.toFixed(2)}</span></div>
          ${params.discount > 0 ? `<div class="t-row"><span>Descuento:</span><span>-$${params.discount.toFixed(2)}</span></div>` : ''}
        </div>

        <div style="background:#09090b;color:#ffffff;padding:7px 9px;border-radius:4px;margin-top:6px;display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:800;">
          <span>TOTAL MXN</span>
          <span>$${params.total.toFixed(2)}</span>
        </div>

        <div style="font-size:9.8px;margin-top:4px;">
          <div class="t-row"><span>Pagado (${params.methodLabel}):</span><span>$${paidShown.toFixed(2)}</span></div>
          ${balanceDue > 0.01 ? `<div class="t-row t-bold"><span>Saldo pendiente:</span><span>$${balanceDue.toFixed(2)}</span></div>` : ''}
          ${changeShown > 0 ? `<div class="t-row t-bold"><span>Cambio:</span><span>$${changeShown.toFixed(2)}</span></div>` : ''}
        </div>

        ${qrBlockHtml(false)}
        <div style="border-top:1px dashed #71717a;margin-top:8px;padding-top:6px;text-align:center;">
          ${resolvedFooterText ? `<div style="font-size:10px;font-weight:700;">${resolvedFooterText}</div>` : ''}
          ${brandFooterHtml}
          ${barcodeFooterHtml}
        </div>
      </div>
    `;
  } else {
    // Plantilla Clásico Térmico POS (monoespaciado estándar)
    singleTicket = `
      <div>
        ${params.isReprint ? `<div class="t-reprint">*** REIMPRESIÓN / COPIA ***</div>` : ''}
        <div class="t-center">
          ${logoSrc ? `<img src="${logoSrc}" alt="Logo" style="max-height:44px;max-width:110px;object-fit:contain;filter:grayscale(100%) contrast(1.2);margin:0 auto 5px;display:block;" />` : ''}
          <div style="font-size:14px;font-weight:800;letter-spacing:0.02em;text-transform:uppercase;">${general.businessName}</div>
          ${address ? `<div style="font-size:10px;margin-top:2px;">${address}</div>` : ''}
          ${contactLine ? `<div style="font-size:10px;">${contactLine}</div>` : ''}
          ${tickets.headerText ? `<div style="font-size:10.5px;margin-top:4px;font-weight:700;">${tickets.headerText}</div>` : ''}
        </div>

        <hr class="t-sep-double" />
        <div class="t-center t-bold" style="font-size:11px;letter-spacing:0.06em;">
          ${params.isOrder ? 'COMPROBANTE DE PEDIDO' : 'TICKET DE VENTA'} ${params.folio}
        </div>
        <div class="t-center" style="font-size:10px;">${nowStr}</div>
        <hr class="t-sep" />

        <div style="font-size:10.5px;">
          ${params.branchName ? `<div class="t-row"><span>Sucursal:</span><span class="t-bold">${params.branchName}</span></div>` : ''}
          ${params.registerName ? `<div class="t-row"><span>Caja:</span><span>${params.registerName}</span></div>` : ''}
          <div class="t-row"><span>Cliente:</span><span class="t-bold">${params.customerName}</span></div>
          ${params.sellerName ? `<div class="t-row"><span>Atendió:</span><span>${params.sellerName}</span></div>` : ''}
          <div class="t-row"><span>Pago:</span><span class="t-bold">${params.methodLabel}</span></div>
          ${params.deliveryText ? `<div style="margin-top:2px;"><span class="t-bold">Entrega:</span> ${params.deliveryText}</div>` : ''}
        </div>

        <hr class="t-sep" />
        <div class="t-row t-bold" style="font-size:10px;text-transform:uppercase;">
          <span>Artículo / Cant × Precio</span>
          <span>Importe</span>
        </div>
        <hr class="t-sep" />

        <div>${itemBlocks}</div>

        <hr class="t-sep" />
        <div style="font-size:11px;">
          <div class="t-row"><span>Subtotal:</span><span>$${params.subtotal.toFixed(2)}</span></div>
          ${params.discount > 0 ? `<div class="t-row"><span>Descuento:</span><span>-$${params.discount.toFixed(2)}</span></div>` : ''}
          <div class="t-row t-total"><span>TOTAL MXN:</span><span>$${params.total.toFixed(2)}</span></div>
          <div class="t-row" style="margin-top:2px;"><span>Pagado (${params.methodLabel}):</span><span>$${paidShown.toFixed(2)}</span></div>
          ${balanceDue > 0.01 ? `<div class="t-row t-bold"><span>Saldo pendiente:</span><span>$${balanceDue.toFixed(2)}</span></div>` : ''}
          <div class="t-row t-bold"><span>Cambio:</span><span>$${changeShown.toFixed(2)}</span></div>
        </div>

        ${qrBlockHtml(false)}
        <hr class="t-sep" />
        ${resolvedFooterText ? `<div class="t-center" style="font-size:10.5px;margin-top:4px;">${resolvedFooterText}</div>` : ''}
        ${brandFooterHtml}
        ${barcodeFooterHtml}
      </div>
    `;
  }

  return tickets.printDuplicate
    ? `${singleTicket}<div class="t-cut">✂ - - - COPIA / DUPLICADO - - - ✂</div>${singleTicket}`
    : singleTicket;
}
