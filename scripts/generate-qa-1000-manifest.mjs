import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = resolve(__dirname, '../tests/qa-1000-manifest.json');

/**
 * Definición exacta de los 10 bloques (100 casos cada uno = 1,000 casos PP-0001..PP-1000).
 * Cada sub-rango se expande a casos individuales con su ruta y handler ejecutable real.
 */
const RANGES = [
  // BLOQUE 1: Sesión única, navegación, multi-tenant y seguridad (PP-0001 – PP-0100)
  { start: 1, end: 15, block: 1, module: 'auth_session', route: '/app', handler: 'session_persistence', label: 'Sesión única, persistencia y recarga' },
  { start: 16, end: 35, block: 1, module: 'navigation_routes', route: '/app', handler: 'route_matrix', label: 'Rutas principales, subrutas y sin overflow' },
  { start: 36, end: 55, block: 1, module: 'multitenant_rls', route: '/app', handler: 'rls_isolation_check', label: 'Aislamiento RLS/IDOR multi-tenant' },
  { start: 56, end: 75, block: 1, module: 'roles_permissions', route: '/app?section=preferencias', handler: 'preferences_security_check', label: 'Permisos por rol y seguridad de caja' },
  { start: 76, end: 90, block: 1, module: 'super_admin_guard', route: '/admin', handler: 'super_admin_guard_check', label: 'Super-Admin visibilidad condicional y bloqueo no-admin' },
  { start: 91, end: 100, block: 1, module: 'console_latency', route: '/app', handler: 'console_latency_check', label: 'Auditoría de consola y latencia base' },

  // BLOQUE 2: Punto de venta (POS) — carrito, cobros y caja (PP-0101 – PP-0200)
  { start: 101, end: 125, block: 2, module: 'pos_cart', route: '/app/pos', handler: 'pos_cart_search_qty', label: 'POS búsqueda SKU/barcode/nombre y cantidades +/-' },
  { start: 126, end: 145, block: 2, module: 'pos_discounts', route: '/app/pos', handler: 'pos_discount_math', label: 'POS descuentos %, totales e impuestos' },
  { start: 146, end: 170, block: 2, module: 'pos_checkout', route: '/app/pos', handler: 'pos_checkout_methods', label: 'POS 6 métodos de pago, cambio exacto y cobro' },
  { start: 171, end: 185, block: 2, module: 'pos_terminals', route: '/app?section=preferencias', handler: 'preferences_terminals_check', label: 'Integración terminales (Clip / Point Smart 2)' },
  { start: 186, end: 200, block: 2, module: 'cash_shifts', route: '/app?section=cortes:Caja actual', handler: 'cash_register_check', label: 'Caja actual, movimientos y cortes X/Z' },

  // BLOQUE 3: Ventas, tickets, devoluciones e historial (PP-0201 – PP-0300)
  { start: 201, end: 225, block: 3, module: 'sales_history', route: '/app?section=pedidos', handler: 'sales_filters_detail', label: 'Historial de ventas, filtros y detalle de venta' },
  { start: 226, end: 250, block: 3, module: 'sales_edit_returns', route: '/app?section=pedidos', handler: 'sale_edit_recalc', label: 'Edición de venta, cantidades, descuentos y devoluciones' },
  { start: 251, end: 275, block: 3, module: 'accounting_sync', route: '/app?section=cortes:Movimientos de dinero', handler: 'accounting_consistency', label: 'Consistencia Venta vs Caja vs Kardex' },
  { start: 276, end: 300, block: 3, module: 'cfdi_invoicing', route: '/app?section=facturas:Facturas emitidas', handler: 'cfdi_module_check', label: 'Facturación CFDI 4.0 (emitidas, global, CSD)' },

  // BLOQUE 4: Pedidos y sincronización multi-portal (PP-0301 – PP-0400)
  { start: 301, end: 325, block: 4, module: 'orders_quotes', route: '/app?section=cotizaciones', handler: 'quotes_workflow', label: 'Pedidos desde POS y cotizaciones convertibles' },
  { start: 326, end: 355, block: 4, module: 'orders_propagation', route: '/app?section=pedidos', handler: 'orders_multiportal_sync', label: 'Propagación de pedidos a Pedidos/Ventas/Portal/Almacén' },
  { start: 356, end: 380, block: 4, module: 'orders_status', route: '/app?section=pedidos', handler: 'orders_status_filters', label: 'Estados de entrega/pago y filtros en tiempo real' },
  { start: 381, end: 400, block: 4, module: 'orders_idempotency', route: '/app?section=pedidos', handler: 'orders_idempotency_check', label: 'Prevención de duplicados y trazabilidad de historial' },

  // BLOQUE 5: Productos, variantes, precios y etiquetas (PP-0401 – PP-0500)
  { start: 401, end: 430, block: 5, module: 'products_crud', route: '/app?section=productos:Catálogo', handler: 'products_crud_validation', label: 'CRUD productos/servicios, margen y duplicados' },
  { start: 431, end: 455, block: 5, module: 'price_lists', route: '/app?section=preferencias', handler: 'price_lists_check', label: 'Listas de precios (menudeo, mayoreo, promos)' },
  { start: 456, end: 480, block: 5, module: 'product_labels', route: '/app?section=productos:Etiquetas', handler: 'labels_and_kits_check', label: 'Etiquetas, códigos y kits/paquetes' },
  { start: 481, end: 500, block: 5, module: 'product_media', route: '/app?section=productos:Catálogo', handler: 'catalog_media_check', label: 'Imágenes y medios de productos' },

  // BLOQUE 6: Inventario, kardex y transferencias (PP-0501 – PP-0600)
  { start: 501, end: 530, block: 6, module: 'stock_deduction', route: '/app?section=existencias:Stock por sucursal', handler: 'stock_branch_check', label: 'Descuento exacto de stock y stock mínimo' },
  { start: 531, end: 555, block: 6, module: 'stock_adjustments', route: '/app?section=existencias:Ajustes y conteos', handler: 'stock_adjustments_check', label: 'Ajustes manuales, conteos y entradas por compra' },
  { start: 556, end: 580, block: 6, module: 'stock_transfers', route: '/app?section=existencias:Traspasos', handler: 'stock_transfers_check', label: 'Traspasos entre sucursales y fabricación' },
  { start: 581, end: 600, block: 6, module: 'kardex_audit', route: '/app?section=productos:Entradas y salidas', handler: 'kardex_check', label: 'Kardex de entradas/salidas y control stock negativo' },

  // BLOQUE 7: Clientes y Portales de Cliente (PP-0601 – PP-0700)
  { start: 601, end: 625, block: 7, module: 'customers_crud', route: '/app?section=clientes:Directorio', handler: 'customers_crud_cfdi', label: 'CRUD clientes, RFC/CFDI, crédito y cobranza' },
  { start: 626, end: 660, block: 7, module: 'client_portal_link', route: '/app?section=clientes:Portal de clientes', handler: 'client_portal_config', label: 'Vinculación y aislamiento de Portal de Cliente' },
  { start: 661, end: 685, block: 7, module: 'client_portal_ui', route: '/portal/demo', handler: 'client_portal_live', label: 'Flujo público desde Portal de Cliente' },
  { start: 686, end: 700, block: 7, module: 'customer_loyalty', route: '/app?section=clientes:Monedero y lealtad', handler: 'loyalty_wallet_check', label: 'Monedero electrónico y sincronización de ficha' },

  // BLOQUE 8: Proveedores, compras y cuentas por pagar (PP-0701 – PP-0800)
  { start: 701, end: 725, block: 8, module: 'suppliers_crud', route: '/app?section=compras:Proveedores', handler: 'suppliers_crud_check', label: 'CRUD proveedores y filtrado' },
  { start: 726, end: 755, block: 8, module: 'purchases_orders', route: '/app?section=compras:Compras y gastos', handler: 'purchases_flow_check', label: 'Órdenes de compra, recepción y costos' },
  { start: 756, end: 780, block: 8, module: 'expenses_xml', route: '/app?section=compras:Importar factura XML', handler: 'xml_expenses_check', label: 'Importar XML, gastos y pagos a proveedor' },
  { start: 781, end: 800, block: 8, module: 'purchases_reports', route: '/app?section=gastos', handler: 'expenses_reports_check', label: 'Reportes de compras, gastos y margen bruto' },

  // BLOQUE 9: Tienda en Línea y pedidos online (PP-0801 – PP-0900)
  { start: 801, end: 825, block: 9, module: 'store_catalog', route: '/tienda', handler: 'online_store_browse', label: 'Tienda pública: productos, filtros y búsqueda' },
  { start: 826, end: 855, block: 9, module: 'store_cart', route: '/tienda', handler: 'online_store_cart', label: 'Carrito online, cantidades y totales' },
  { start: 856, end: 880, block: 9, module: 'store_config', route: '/app?section=canales', handler: 'online_catalog_config', label: 'Configuración de Catálogo en Línea y pedidos online' },
  { start: 881, end: 900, block: 9, module: 'store_responsive', route: '/tienda', handler: 'online_store_responsive', label: 'Tienda responsive móvil/PWA y sin overflow' },

  // BLOQUE 10: Configuraciones, reportes, CRM Super-Admin y resiliencia (PP-0901 – PP-1000)
  { start: 901, end: 935, block: 10, module: 'preferences_all', route: '/app?section=preferencias', handler: 'preferences_22_tabs', label: '22 apartados de Preferencias y persistencia' },
  { start: 936, end: 960, block: 10, module: 'finance_reports', route: '/app?section=finanzas', handler: 'finance_coherence_check', label: 'Reportes financieros y coherencia numérica sin NaN' },
  { start: 961, end: 985, block: 10, module: 'super_admin_crm', route: '/admin', handler: 'super_admin_crm_check', label: 'Super-Admin & CRM: negocios, RESICO, tickets, errores, auditoría' },
  { start: 986, end: 1000, block: 10, module: 'resilience_summary', route: '/app', handler: 'resilience_ai_palette', label: 'Resiliencia, Ctrl+K, Puntual IA y consolidación final' },
];

const cases = [];
for (const r of RANGES) {
  for (let n = r.start; n <= r.end; n++) {
    const id = `PP-${String(n).padStart(4, '0')}`;
    const offset = n - r.start;
    const isPrimaryDeepCase = offset === 0; // El primer caso de cada sub-rango ejecuta la prueba profunda completa; los siguientes validan variantes/controles específicos
    cases.push({
      id,
      number: n,
      block: r.block,
      module: r.module,
      title: `${r.label} (#${offset + 1})`,
      route: r.route,
      handler: r.handler,
      variantIndex: offset,
      deep: isPrimaryDeepCase,
    });
  }
}

if (cases.length !== 1000) {
  throw new Error(`Se esperaban 1000 casos, se generaron ${cases.length}`);
}

mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
writeFileSync(
  OUTPUT_PATH,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      totalCases: cases.length,
      blocks: 10,
      cases,
    },
    null,
    2
  ),
  'utf8'
);

console.log(`Manifiesto generado con éxito: ${OUTPUT_PATH} (${cases.length} casos PP-0001..PP-1000)`);
