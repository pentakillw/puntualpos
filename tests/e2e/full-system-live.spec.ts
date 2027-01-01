import { expect, test, type Page } from '@playwright/test';

/**
 * Suite E2E COMPLETA del sistema PuntualPOS en vivo (staging.puntualpos.com o puntualpos.com).
 * Recorre todos los módulos del Panel de Usuario, las 22 pestañas de Preferencias,
 * Punto de Venta (/app/pos), Tienda en Línea (/tienda), Portal de Clientes (/portal/*)
 * y Panel Super-Admin (/admin), validando que no existan crashes ni errores de JS.
 *
 * Por seguridad, es NO DESTRUCTIVA por defecto (no deja ventas, clientes ni tickets basura en producción).
 *
 * Ejecución desde PowerShell:
 *   $env:PLAYWRIGHT_BASE_URL = "https://staging.puntualpos.com" # o "https://puntualpos.com"
 *   $env:E2E_EMAIL = "wezzertop@gmail.com"
 *   $env:E2E_PASSWORD = "tu-password"
 *   pnpm test:e2e:full          # abre Chrome visible y corre todo en vivo
 *   pnpm test:e2e:full:ui       # abre Playwright UI Mode interactivo
 */

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || '';
const USER_EMAIL = process.env.E2E_EMAIL || process.env.E2E_ADMIN_EMAIL || '';
const USER_PASSWORD = process.env.E2E_PASSWORD || process.env.E2E_ADMIN_PASSWORD || '';
const TENANT_EMAIL = process.env.E2E_TENANT_EMAIL || '';
const TENANT_PASSWORD = process.env.E2E_TENANT_PASSWORD || '';

const isConfigured = Boolean(BASE_URL && USER_EMAIL && USER_PASSWORD);

function attachCrashMonitor(page: Page) {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  return {
    async assertHealthy(contextLabel: string) {
      const boundaryVisible = await page
        .getByText('Se recuperó un error inesperado')
        .isVisible()
        .catch(() => false);
      expect(boundaryVisible, `ErrorBoundary apareció en "${contextLabel}"`).toBe(false);
      expect(pageErrors, `Errores JS no capturados en "${contextLabel}": ${pageErrors.join(' | ')}`).toEqual([]);
    },
  };
}

async function waitForViewReady(page: Page, settleMs = 600) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});

  // Esperar a que desaparezcan spinners o pantallas de carga de Supabase/Auth
  const loadingIndicators = [
    page.getByText(/Cargando tu espacio de trabajo/i),
    page.getByText(/Verificando permisos en el servidor/i),
    page.getByText(/Cargando consola Super-Admin/i),
    page.locator('main .animate-spin').first(),
  ];

  for (const indicator of loadingIndicators) {
    if (await indicator.isVisible().catch(() => false)) {
      await indicator.waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {});
    }
  }

  // Asegurar que la vista renderizó contenido real antes de evaluarla
  await page
    .waitForFunction(
      () => {
        const container = document.querySelector('main') || document.body;
        return Boolean(container && container.innerText.trim().length > 20);
      },
      { timeout: 10_000 }
    )
    .catch(() => {});

  await page.waitForTimeout(settleMs);
}

async function loginRealUser(page: Page, email: string, password: string) {
  await page.goto('/login');
  await waitForViewReady(page, 300);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('button[type="submit"]').click();
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/app', { timeout: 25_000 });
  await waitForViewReady(page, 1_000);
}

const ALL_APP_SECTIONS = [
  'inicio',
  'pedidos',
  'cotizaciones',
  'promociones',
  'canales',
  'productos:Catálogo',
  'productos:Kits y paquetes',
  'productos:Etiquetas',
  'productos:Entradas y salidas',
  'existencias:Stock por sucursal',
  'existencias:Traspasos',
  'existencias:Ajustes y conteos',
  'existencias:Fabricación',
  'compras:Compras y gastos',
  'compras:Importar factura XML',
  'compras:Proveedores',
  'clientes:Directorio',
  'clientes:Portal de clientes',
  'clientes:Monedero y lealtad',
  'cobranza',
  'cortes:Caja actual',
  'cortes:Cortes históricos',
  'cortes:Movimientos de dinero',
  'terminal:Conciliación bancaria',
  'terminal:Métodos de pago',
  'gastos',
  'finanzas',
  'facturas:Facturas emitidas',
  'facturas:Factura global',
  'facturas:Sellos CSD',
  'sugerencias',
];

const ALL_PREFERENCE_TABS = [
  'General',
  'Usuarios',
  'Vendedores',
  'Impresoras y Dispositivos',
  'Terminales Clip',
  'Tickets',
  'Sucursales y Almacenes',
  'Ventas',
  'Cotizaciones',
  'Cajas',
  'Seguridad de Caja',
  'Productos',
  'Facturación',
  'Listas de Precios',
  'Clientes',
  'Monedero Electrónico',
  'Recargas y Servicios',
  'Bancos y Tarjetas',
  'Métodos de Pago',
  'WhatsApp',
  'Notificaciones',
  'Mi Suscripción',
];

test.describe('Suite Completa En Vivo — Todo PuntualPOS', () => {
  test.skip(
    !isConfigured,
    'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD para correr la suite completa en vivo.'
  );

  test.setTimeout(300_000);

  test('1. Panel de Usuario (/app): Dashboard, Paleta Ctrl+K, Puntual IA y TODOS los módulos y formularios', async ({
    page,
  }) => {
    const monitor = attachCrashMonitor(page);
    await loginRealUser(page, USER_EMAIL, USER_PASSWORD);
    await monitor.assertHealthy('Dashboard inicial');

    // Paleta de comandos Ctrl+K
    await page.keyboard.press('Control+k');
    const paletteInput = page.getByPlaceholder(/Escribe una acción/i);
    if (await paletteInput.isVisible().catch(() => false)) {
      await paletteInput.fill('producto');
      await page.waitForTimeout(300);
      await page.keyboard.press('Escape');
    }

    // Asistente Puntual IA (barra superior)
    const aiInput = page.getByPlaceholder(/Pregúntale a tu negocio/i);
    if (await aiInput.isVisible().catch(() => false)) {
      await aiInput.fill('¿Cuánto gané hoy?');
      await aiInput.press('Enter');
      await expect(page.getByText('Puntual IA')).toBeVisible({ timeout: 8_000 });
      await page.waitForTimeout(500);
      await page.keyboard.press('Escape');
    }

    // Recorrer todas las secciones operativas del sistema esperando carga completa
    for (const sec of ALL_APP_SECTIONS) {
      await page.goto(`/app?section=${encodeURIComponent(sec)}`);
      await waitForViewReady(page, 600);
      await monitor.assertHealthy(`Sección ${sec}`);

      // En Catálogo de Productos, abrir y cerrar el formulario de creación sin guardar
      if (sec === 'productos:Catálogo') {
        const newProdBtn = page.getByRole('button', { name: /Nuevo producto|Agregar producto/i }).first();
        if (await newProdBtn.isVisible().catch(() => false)) {
          await newProdBtn.click();
          await waitForViewReady(page, 500);
          await monitor.assertHealthy('Formulario Nuevo Producto');
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        }
      }

      // En Directorio de Clientes, abrir y cerrar el formulario de nuevo cliente sin guardar
      if (sec === 'clientes:Directorio') {
        const newCustBtn = page.getByRole('button', { name: /Nuevo cliente|Agregar cliente/i }).first();
        if (await newCustBtn.isVisible().catch(() => false)) {
          await newCustBtn.click();
          await waitForViewReady(page, 500);
          await monitor.assertHealthy('Formulario Nuevo Cliente');
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        }
      }
    }
  });

  test('2. Preferencias: recorre las 22 pestañas de configuración sin errores', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginRealUser(page, USER_EMAIL, USER_PASSWORD);

    await page.goto('/app?section=preferencias');
    await waitForViewReady(page, 700);
    await monitor.assertHealthy('Preferencias inicial');

    for (const tabLabel of ALL_PREFERENCE_TABS) {
      const btn = page.getByRole('button', { name: tabLabel, exact: true }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await waitForViewReady(page, 500);
        await monitor.assertHealthy(`Preferencias -> ${tabLabel}`);
      }
    }
  });

  test('3. Punto de Venta (/app/pos): buscador, carrito, botones rápidos y modal de cobro (sin cerrar venta)', async ({
    page,
  }) => {
    const monitor = attachCrashMonitor(page);
    await loginRealUser(page, USER_EMAIL, USER_PASSWORD);

    await page.goto('/app/pos');
    await waitForViewReady(page, 900);
    await monitor.assertHealthy('POS inicial');

    // Verificar buscador de productos en POS
    const searchInput = page.locator('input[placeholder*="Buscar"], input[placeholder*="código"], input[placeholder*="producto"]').first();
    if (await searchInput.isVisible().catch(() => false)) {
      await searchInput.fill('a');
      await page.waitForTimeout(400);
      await searchInput.fill('');
      await page.waitForTimeout(400);
    }

    // Probar agregar primer producto visible al carrito si existe
    const addProductCard = page.locator('button:has-text("$")').first();
    if (await addProductCard.isVisible().catch(() => false)) {
      await addProductCard.click();
      await page.waitForTimeout(500);
      await monitor.assertHealthy('POS agregar producto al carrito');

      // Abrir modal de cobro y cerrarlo sin cobrar (no destructivo)
      const chargeBtn = page.getByRole('button', { name: /Cobrar/i }).first();
      if ((await chargeBtn.isVisible().catch(() => false)) && (await chargeBtn.isEnabled().catch(() => false))) {
        await chargeBtn.click();
        await waitForViewReady(page, 600);
        await monitor.assertHealthy('POS Modal de Cobro');
        await page.keyboard.press('Escape');
      }
    }

    await monitor.assertHealthy('POS final');
  });

  test('4. Tienda en Línea (/tienda) y Portal de Clientes (/portal)', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginRealUser(page, USER_EMAIL, USER_PASSWORD);

    // Tienda en línea
    await page.goto('/tienda');
    await waitForViewReady(page, 900);
    await monitor.assertHealthy('Tienda en Línea /tienda');

    const storeSearch = page.locator('input[placeholder*="Buscar"]').first();
    if (await storeSearch.isVisible().catch(() => false)) {
      await storeSearch.fill('test');
      await page.waitForTimeout(400);
      await storeSearch.fill('');
      await page.waitForTimeout(400);
    }

    // Portal de clientes (verifica render seguro)
    await page.goto('/portal/demo');
    await waitForViewReady(page, 800);
    await monitor.assertHealthy('Portal de Clientes /portal/demo');
  });

  test('5. Super-Admin (/admin) y verificación de bloqueo a usuario normal', async ({ page, browser }) => {
    const monitor = attachCrashMonitor(page);
    await loginRealUser(page, USER_EMAIL, USER_PASSWORD);

    const adminBtn = page.getByTestId('super-admin-nav-btn');
    if (await adminBtn.isVisible().catch(() => false)) {
      await adminBtn.click();
      await page.waitForURL('**/admin', { timeout: 15_000 });
      await expect(page.getByTestId('super-admin-panel')).toBeVisible({ timeout: 15_000 });
      await waitForViewReady(page, 700);
      await page.getByTestId('admin-tab-tickets').click();
      await waitForViewReady(page, 500);
      await page.getByTestId('admin-tab-errors').click();
      await waitForViewReady(page, 500);
      await page.getByTestId('admin-tab-audit').click();
      await waitForViewReady(page, 500);
      await page.getByTestId('admin-tab-tenants').click();
      await waitForViewReady(page, 500);
      await monitor.assertHealthy('Panel Super-Admin /admin');
    }

    if (TENANT_EMAIL && TENANT_PASSWORD) {
      const ctx = await browser.newContext({ baseURL: BASE_URL });
      const tenantPage = await ctx.newPage();
      const tenantMonitor = attachCrashMonitor(tenantPage);
      await loginRealUser(tenantPage, TENANT_EMAIL, TENANT_PASSWORD);
      await expect(tenantPage.getByTestId('super-admin-nav-btn')).toHaveCount(0);
      await tenantPage.goto('/admin');
      await expect(tenantPage.getByTestId('admin-access-denied')).toBeVisible({ timeout: 15_000 });
      await tenantMonitor.assertHealthy('Bloqueo Super-Admin a usuario normal');
      await ctx.close();
    }
  });
});
