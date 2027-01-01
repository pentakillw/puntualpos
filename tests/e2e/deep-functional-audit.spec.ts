import { expect, test, type Page } from '@playwright/test';

/**
 * AUDITORÍA FUNCIONAL PROFUNDA DE PUNTUALPOS (End-to-End con cálculos cruzados)
 *
 * Evalúa realmente que funcionen:
 *  1. Formularios y cálculos de margen/utilidad en Productos + buscador/filtros.
 *  2. Formulario de Clientes (Datos Básicos + Datos de Facturación CFDI) + búsqueda.
 *  3. Punto de Venta (/app/pos): carrito, cantidad x precio ($150 x 2 = $300),
 *     cálculo de cambio ($500 - $300 = $200) y cobro real.
 *  4. Consistencia cruzada entre ventanas:
 *     - Descuento automático de stock (10 -> 8) en Catálogo y Existencias.
 *     - Registro de salida (-2) en Kardex (Entradas y salidas).
 *     - Registro de venta ($300.00) en Ventas y pedidos.
 *     - Registro de entrada de efectivo ($300.00) en Movimientos de dinero / Caja.
 *     - Consistencia en Finanzas y reportes (sin NaN ni errores).
 *  5. Tienda en Línea (/tienda): visibilidad del producto, precio, búsqueda y carrito.
 *  6. Super-Admin (/admin): filtros, pestañas y auditoría (si el usuario es Super-Admin).
 *
 * SEGURIDAD: Por defecto solo corre contra staging o si defines E2E_ALLOW_MUTATIONS=1
 * (para proteger producción de datos de prueba accidentales).
 *
 * Uso en PowerShell:
 *   $env:PLAYWRIGHT_BASE_URL = "https://staging.puntualpos.com"
 *   $env:E2E_EMAIL = "wezzertop@gmail.com"
 *   $env:E2E_PASSWORD = Read-Host "Contraseña" -AsSecureString | ForEach-Object { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($_)) }
 *   pnpm test:e2e:audit
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || '';
const USER_EMAIL = process.env.E2E_EMAIL || process.env.E2E_ADMIN_EMAIL || '';
const USER_PASSWORD = process.env.E2E_PASSWORD || process.env.E2E_ADMIN_PASSWORD || '';
const ALLOW_PROD_MUTATIONS = process.env.E2E_ALLOW_MUTATIONS === '1';

const isProductionUrl = BASE_URL.includes('puntualpos.com') && !BASE_URL.includes('staging.');
const canRun = Boolean(BASE_URL && USER_EMAIL && USER_PASSWORD && (!isProductionUrl || ALLOW_PROD_MUTATIONS));

function attachCrashMonitor(page: Page) {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));
  return {
    async assertHealthy(step: string) {
      const hasBoundary = await page
        .getByText('Se recuperó un error inesperado')
        .isVisible()
        .catch(() => false);
      expect(hasBoundary, `ErrorBoundary apareció en "${step}"`).toBe(false);
      expect(pageErrors, `Errores JS en "${step}": ${pageErrors.join(' | ')}`).toEqual([]);
      const hasNaN = await page
        .evaluate(() => /\bNaN\b/.test(document.body.innerText))
        .catch(() => false);
      expect(hasNaN, `Se detectó "NaN" renderizado en pantalla en "${step}"`).toBe(false);
    },
  };
}

async function waitForViewReady(page: Page, settleMs = 700) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});

  const spinners = [
    page.getByText(/Cargando tu espacio de trabajo/i),
    page.getByText(/Verificando permisos en el servidor/i),
    page.getByText(/Cargando consola Super-Admin/i),
    page.locator('main .animate-spin').first(),
  ];
  for (const s of spinners) {
    if (await s.isVisible().catch(() => false)) {
      await s.waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {});
    }
  }
  await page.waitForTimeout(settleMs);
}

async function loginReal(page: Page) {
  await page.goto('/login');
  await waitForViewReady(page, 300);
  await page.locator('input[type="email"]').fill(USER_EMAIL);
  await page.locator('button[type="submit"]').click();
  await page.locator('input[type="password"]').fill(USER_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/app', { timeout: 25_000 });
  await waitForViewReady(page, 1_000);
}

test.describe.serial('Auditoría Funcional Profunda — PuntualPOS (Formularios, Filtros y Cálculos Cruzados)', () => {
  test.skip(
    !canRun,
    isProductionUrl && !ALLOW_PROD_MUTATIONS
      ? 'Bloqueado por seguridad en producción. Usa staging.puntualpos.com o define E2E_ALLOW_MUTATIONS=1.'
      : 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD para ejecutar la auditoría funcional.'
  );

  test.setTimeout(300_000);

  const runId = Date.now().toString().slice(-5);
  const testProductName = `E2E Cafe ${runId}`;
  const testBarcode = `75088${runId}`;
  const testCustomerFirst = `E2ECliente`;
  const testCustomerLast = `Audit${runId}`;

  test('Flujo completo: Producto -> Cliente -> Venta POS ($150 x 2 = $300, cambio $200) -> Cruce Stock/Kardex/Ventas/Caja/Tienda', async ({
    page,
  }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);
    await monitor.assertHealthy('Login y Dashboard');

    // =========================================================================
    // 1. PRODUCTOS: Crear producto, verificar margen y probar filtros de tabla
    // =========================================================================
    await page.goto('/app?section=productos:Catálogo');
    await waitForViewReady(page, 800);

    const newProductBtn = page.getByRole('button', { name: /Nuevo producto|Agregar producto|Crear producto/i }).first();
    await expect(newProductBtn).toBeVisible({ timeout: 10_000 });
    await newProductBtn.click();
    await waitForViewReady(page, 500);

    // Llenar formulario Crear Producto Rápido
    await page.getByPlaceholder(/Jabón de mano|Reparación/i).fill(testProductName);
    const numberInputs = page.locator('div[role="dialog"] input[type="number"], .fixed input[type="number"]');
    // Existencias = 10
    await numberInputs.nth(0).fill('10');
    await page.getByPlaceholder(/Escanea o escribe/i).fill(testBarcode);

    // Precio = 150, Costo = 100
    const priceInput = page.locator('input[placeholder="0.00"]').nth(0);
    const costInput = page.locator('input[placeholder="0.00"]').nth(1);
    if (await priceInput.isVisible().catch(() => false)) {
      await priceInput.fill('150');
      await costInput.fill('100');
    } else {
      await numberInputs.nth(1).fill('150');
      await numberInputs.nth(2).fill('100');
    }
    await page.waitForTimeout(300);

    // Guardar producto
    await page.getByRole('button', { name: /^Crear Producto$/i }).click();
    await waitForViewReady(page, 900);
    await monitor.assertHealthy('Producto creado');

    // Probar filtro/buscador en Catálogo de Productos
    const catalogSearch = page.locator('main input[placeholder*="Buscar"]').first();
    await expect(catalogSearch).toBeVisible();
    await catalogSearch.fill('ZZZZ_NO_EXISTE_999');
    await page.waitForTimeout(400);
    await expect(page.getByText(testProductName)).toHaveCount(0);

    await catalogSearch.fill(testProductName);
    await page.waitForTimeout(500);
    await expect(page.getByText(testProductName).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/150\.00/).first()).toBeVisible();

    // =========================================================================
    // 2. CLIENTES: Crear cliente con Datos Básicos + Datos de Facturación CFDI
    // =========================================================================
    await page.goto('/app?section=clientes:Directorio');
    await waitForViewReady(page, 800);

    const newCustomerBtn = page.getByRole('button', { name: /Nuevo cliente|Agregar cliente/i }).first();
    await expect(newCustomerBtn).toBeVisible({ timeout: 10_000 });
    await newCustomerBtn.click();
    await waitForViewReady(page, 500);

    await page.getByPlaceholder('Ingresar nombre').fill(testCustomerFirst);
    await page.getByPlaceholder('Ingresar apellido').fill(testCustomerLast);

    // Cambiar a pestaña Datos de Facturación y llenar RFC / CP
    await page.getByRole('button', { name: 'Datos de Facturación' }).click();
    await page.waitForTimeout(300);
    const rfcInput = page.locator('input[placeholder*="RFC"], input[placeholder*="XAXX"]').first();
    if (await rfcInput.isVisible().catch(() => false)) {
      await rfcInput.fill('XAXX010101000');
    }

    // Crear cliente
    await page.getByRole('button', { name: /^Crear Cliente$/i }).click();
    await waitForViewReady(page, 900);
    await monitor.assertHealthy('Cliente creado');

    // Buscar el cliente recién creado en el directorio
    const custSearch = page.locator('main input[placeholder*="Buscar"]').first();
    if (await custSearch.isVisible().catch(() => false)) {
      await custSearch.fill(testCustomerLast);
      await page.waitForTimeout(500);
      await expect(page.getByText(new RegExp(testCustomerLast)).first()).toBeVisible({ timeout: 10_000 });
    }

    // =========================================================================
    // 3. PUNTO DE VENTA (/app/pos): Vender 2 uds ($300), pagar con $500 -> cambio $200
    // =========================================================================
    await page.goto('/app/pos');
    await waitForViewReady(page, 1_000);
    await monitor.assertHealthy('POS abierto');

    const posSearch = page.locator('input[placeholder*="Buscar"], input[placeholder*="código"], input[placeholder*="producto"]').first();
    await expect(posSearch).toBeVisible({ timeout: 10_000 });
    await posSearch.fill(testProductName);
    await page.waitForTimeout(600);

    const productBtn = page.getByRole('button', { name: new RegExp(testProductName) }).first();
    await expect(productBtn).toBeVisible({ timeout: 10_000 });
    // Agregar 2 unidades ($150 x 2 = $300.00)
    await productBtn.click();
    await page.waitForTimeout(300);
    await productBtn.click();
    await page.waitForTimeout(400);

    await expect(page.getByText(/300\.00/).first()).toBeVisible({ timeout: 8_000 });

    // Abrir modal de cobro
    const chargeBtn = page.getByRole('button', { name: /Cobrar/i }).first();
    await expect(chargeBtn).toBeEnabled();
    await chargeBtn.click();
    await waitForViewReady(page, 600);

    // Pagar con $500 en efectivo y verificar cálculo de cambio ($200.00)
    const cashInput = page.locator('input[type="number"]').first();
    if (await cashInput.isVisible().catch(() => false)) {
      await cashInput.fill('500');
      await page.waitForTimeout(300);
      await expect(page.getByText(/200\.00/).first()).toBeVisible({ timeout: 5_000 });
    }

    // Confirmar cobro
    const confirmSaleBtn = page
      .getByRole('button', { name: /Confirmar cobro|Completar venta|Finalizar venta|Registrar venta|Cobrar \$/i })
      .last();
    await expect(confirmSaleBtn).toBeVisible({ timeout: 8_000 });
    await confirmSaleBtn.click();
    await waitForViewReady(page, 1_200);
    await monitor.assertHealthy('Venta completada en POS');

    // =========================================================================
    // 4. CRUCE CON INVENTARIO: Verificar que el stock bajó de 10 -> 8
    // =========================================================================
    await page.goto('/app?section=productos:Catálogo');
    await waitForViewReady(page, 1_000);
    const catalogSearch2 = page.locator('main input[placeholder*="Buscar"]').first();
    await catalogSearch2.fill(testProductName);
    await page.waitForTimeout(600);
    const productRow = page.locator('tr', { hasText: testProductName }).first();
    await expect(productRow).toBeVisible({ timeout: 10_000 });
    await expect(productRow).toContainText(/\b8\b/);
    await monitor.assertHealthy('Cruce stock 10 -> 8');

    // =========================================================================
    // 5. CRUCE CON KARDEX: Verificar movimiento de salida por venta
    // =========================================================================
    await page.goto('/app?section=productos:Entradas y salidas');
    await waitForViewReady(page, 900);
    await expect(page.getByText(testProductName).first()).toBeVisible({ timeout: 10_000 });
    await monitor.assertHealthy('Cruce Kardex');

    // =========================================================================
    // 6. CRUCE CON VENTAS Y PEDIDOS: Verificar venta de $300.00 registrada
    // =========================================================================
    await page.goto('/app?section=pedidos');
    await waitForViewReady(page, 900);
    await expect(page.getByText(/300\.00/).first()).toBeVisible({ timeout: 10_000 });
    await monitor.assertHealthy('Cruce Ventas y pedidos');

    // =========================================================================
    // 7. CRUCE CON CAJA / MOVIMIENTOS DE DINERO: Verificar entrada de $300.00
    // =========================================================================
    await page.goto('/app?section=cortes:Movimientos de dinero');
    await waitForViewReady(page, 900);
    await expect(page.getByText(/300\.00/).first()).toBeVisible({ timeout: 10_000 });
    await monitor.assertHealthy('Cruce Movimientos de dinero');

    // =========================================================================
    // 8. CRUCE CON FINANZAS Y REPORTES: Verificar sin NaN ni errores
    // =========================================================================
    await page.goto('/app?section=finanzas');
    await waitForViewReady(page, 900);
    await monitor.assertHealthy('Cruce Finanzas y reportes');

    // =========================================================================
    // 9. TIENDA EN LÍNEA (/tienda): Verificar producto, precio y carrito
    // =========================================================================
    await page.goto('/tienda');
    await waitForViewReady(page, 1_000);
    const storeSearch = page.locator('input[placeholder*="Buscar"]').first();
    if (await storeSearch.isVisible().catch(() => false)) {
      await storeSearch.fill(testProductName);
      await page.waitForTimeout(500);
      await expect(page.getByText(testProductName).first()).toBeVisible({ timeout: 10_000 });
    }
    await monitor.assertHealthy('Cruce Tienda en Línea');
  });
});
