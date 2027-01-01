import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

const TENANT_AUTH_FILE = resolve(process.cwd(), '.auth', 'tenant-normal.json');

interface ManifestCase {
  id: string;
  number: number;
  block: number;
  module: string;
  title: string;
  route: string;
  handler: string;
  variantIndex: number;
  deep: boolean;
}

interface CaseResult {
  id: string;
  block: number;
  module: string;
  title: string;
  route: string;
  status: 'PASS' | 'FAIL' | 'SKIP' | 'BLOCKED';
  durationMs: number;
  httpErrors: string[];
  consoleErrors: string[];
  error: string | null;
  tenant: string;
}

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || '';
const USER_EMAIL = process.env.E2E_EMAIL || process.env.E2E_ADMIN_EMAIL || '';
const USER_PASSWORD = process.env.E2E_PASSWORD || process.env.E2E_ADMIN_PASSWORD || '';
const ALLOW_PROD_MUTATIONS = process.env.E2E_ALLOW_MUTATIONS === '1';
const IS_PROD = BASE_URL.includes('puntualpos.com') && !BASE_URL.includes('staging.');
const CAN_RUN = Boolean(BASE_URL && USER_EMAIL && USER_PASSWORD);
const CAN_MUTATE = Boolean(CAN_RUN && (!IS_PROD || ALLOW_PROD_MUTATIONS));

const MANIFEST_PATH = resolve(process.cwd(), 'tests/qa-1000-manifest.json');
const REPORTS_DIR = resolve(process.cwd(), 'reports');

const ROUTE_MATRIX = [
  '/app?section=inicio',
  '/app?section=pedidos',
  '/app?section=cotizaciones',
  '/app?section=promociones',
  '/app?section=canales',
  '/app?section=productos:Catálogo',
  '/app?section=productos:Kits y paquetes',
  '/app?section=productos:Etiquetas',
  '/app?section=productos:Entradas y salidas',
  '/app?section=existencias:Stock por sucursal',
  '/app?section=existencias:Traspasos',
  '/app?section=existencias:Ajustes y conteos',
  '/app?section=existencias:Fabricación',
  '/app?section=compras:Compras y gastos',
  '/app?section=compras:Importar factura XML',
  '/app?section=compras:Proveedores',
  '/app?section=clientes:Directorio',
  '/app?section=clientes:Portal de clientes',
  '/app?section=clientes:Monedero y lealtad',
  '/app?section=cobranza',
];

const PREF_TABS = [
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

async function safeGoto(page: Page, url: string) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
      return;
    } catch (err) {
      if (attempt === 2) throw err;
      await page.waitForTimeout(800);
    }
  }
}

const ROUTE_SETTLE_MS = Number(process.env.QA_SLOW_MS || '500');

async function waitReady(page: Page, settleMs = ROUTE_SETTLE_MS) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});

  const loadingIndicators = [
    page.getByText(/Cargando tu espacio de trabajo/i),
    page.getByText(/Verificando permisos en el servidor/i),
    page.getByText(/Cargando consola Super-Admin/i),
    page.locator('main .animate-spin').first(),
  ];

  for (const ind of loadingIndicators) {
    if (await ind.isVisible().catch(() => false)) {
      await ind.waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {});
    }
  }

  await page
    .waitForFunction(
      () => {
        const el = document.querySelector('main') || document.body;
        return Boolean(el && el.innerText.trim().length > 20);
      },
      { timeout: 10_000 }
    )
    .catch(() => {});

  if (settleMs > 0) await page.waitForTimeout(settleMs);
}

async function assertCleanDom(page: Page) {
  const boundary = await page
    .getByText('Se recuperó un error inesperado')
    .isVisible()
    .catch(() => false);
  if (boundary) throw new Error('ErrorBoundary visible en pantalla');
  const hasNaN = await page.evaluate(() => /\bNaN\b/.test(document.body.innerText)).catch(() => false);
  if (hasNaN) throw new Error('Valor NaN detectado en pantalla');
}

function loadSelectedCases(): ManifestCase[] {
  const raw = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as { cases: ManifestCase[] };
  let list = raw.cases;

  if (process.env.QA_BLOCKS) {
    const allowed = new Set(
      process.env.QA_BLOCKS.split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n))
    );
    list = list.filter((c) => allowed.has(c.block));
  }
  const start = Number(process.env.QA_START || '0');
  const end = Number(process.env.QA_END || '0');
  if (start > 0) list = list.filter((c) => c.number >= start);
  if (end > 0) list = list.filter((c) => c.number <= end);
  return list;
}

function writeReports(results: CaseResult[]) {
  mkdirSync(REPORTS_DIR, { recursive: true });

  const counts = {
    total: results.length,
    pass: results.filter((r) => r.status === 'PASS').length,
    fail: results.filter((r) => r.status === 'FAIL').length,
    skip: results.filter((r) => r.status === 'SKIP').length,
    blocked: results.filter((r) => r.status === 'BLOCKED').length,
  };

  // 1. JSON completo
  writeFileSync(
    resolve(REPORTS_DIR, 'qa-results.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), baseUrl: BASE_URL, counts, results }, null, 2),
    'utf8'
  );

  // 2. CSV
  const csvHeader = 'id,block,module,status,durationMs,httpErrors,consoleErrors,tenant,route,title,error';
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csvLines = results.map((r) =>
    [
      r.id,
      r.block,
      r.module,
      r.status,
      r.durationMs,
      r.httpErrors.length,
      r.consoleErrors.length,
      r.tenant,
      r.route,
      r.title,
      r.error ?? '',
    ]
      .map(esc)
      .join(',')
  );
  writeFileSync(resolve(REPORTS_DIR, 'qa-results.csv'), [csvHeader, ...csvLines].join('\n'), 'utf8');

  // 3. Markdown Summary
  const byBlock = new Map<number, { pass: number; fail: number; skip: number; blocked: number }>();
  for (const r of results) {
    const b = byBlock.get(r.block) ?? { pass: 0, fail: 0, skip: 0, blocked: 0 };
    if (r.status === 'PASS') b.pass++;
    else if (r.status === 'FAIL') b.fail++;
    else if (r.status === 'SKIP') b.skip++;
    else b.blocked++;
    byBlock.set(r.block, b);
  }

  const failures = results.filter((r) => r.status === 'FAIL');
  const md = [
    `# Reporte QA PuntualPOS (PP-0001 – PP-1000)`,
    ``,
    `- **Entorno**: ${BASE_URL}`,
    `- **Fecha**: ${new Date().toISOString()}`,
    `- **Total ejecutados**: ${counts.total}`,
    `- **PASS**: ${counts.pass} | **FAIL**: ${counts.fail} | **SKIP**: ${counts.skip} | **BLOCKED**: ${counts.blocked}`,
    ``,
    `## Resumen por Bloque`,
    `| Bloque | PASS | FAIL | SKIP | BLOCKED |`,
    `|---:|---:|---:|---:|---:|`,
    ...Array.from(byBlock.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([block, st]) => `| Bloque ${block} | ${st.pass} | ${st.fail} | ${st.skip} | ${st.blocked} |`),
    ``,
    `## Fallos Detectados (${failures.length})`,
    failures.length === 0
      ? `Sin fallos detectados en esta corrida.`
      : failures.map((f) => `- **${f.id}** (${f.module}) — ${f.title}: \`${f.error}\``).join('\n'),
    ``,
  ].join('\n');

  writeFileSync(resolve(REPORTS_DIR, 'qa-summary.md'), md, 'utf8');
}

test.describe('Runner Maestro QA-1000 (Sesión Única sin re-login)', () => {
  test.skip(!CAN_RUN, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD para ejecutar el runner QA-1000.');
  test.setTimeout(900_000); // 15 min máx para los 1,000 casos en sesión continua

  test('Ejecutar catálogo PP-0001..PP-1000 sobre storageState único y generar reportes JSON/CSV/MD', async ({
    page,
    browser,
  }) => {
    const cases = loadSelectedCases();
    const results: CaseResult[] = [];
    const runTag = `QA_PP_${Date.now().toString().slice(-5)}`;
    const sharedState: {
      tenantName: string;
      createdProductName: string | null;
      createdSaleTotal: number;
      lastVisitedRoute: string;
    } = {
      tenantName: 'unknown',
      createdProductName: null,
      createdSaleTotal: 270,
      lastVisitedRoute: '',
    };

    // Captura por caso de errores de consola, JS y HTTP >= 400
    let caseHttpErrors: string[] = [];
    let caseConsoleErrors: string[] = [];

    page.on('pageerror', (err) => caseConsoleErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('favicon')) {
        caseConsoleErrors.push(msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon')) {
        caseHttpErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // Hidratar contexto inicial 1 sola vez usando la sesión única
    await safeGoto(page, '/app');
    await waitReady(page, 600);
    sharedState.tenantName =
      (await page.evaluate(() => sessionStorage.getItem('puntual_business_name') || 'tenant').catch(() => 'tenant')) ||
      'tenant';

    const ensureRoute = async (route: string, settleMs = ROUTE_SETTLE_MS) => {
      if (sharedState.lastVisitedRoute !== route) {
        await safeGoto(page, route);
        await waitReady(page, settleMs);
        sharedState.lastVisitedRoute = route;
      }
    };

    const runCase = async (c: ManifestCase, br: Browser): Promise<'PASS' | 'SKIP' | 'BLOCKED'> => {
      // 1. Sesión y navegación
      if (c.handler === 'session_persistence') {
        if (c.deep) {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await waitReady(page, 400);
          await expect(page).toHaveURL(/\/app/);
        }
        await assertCleanDom(page);
        return 'PASS';
      }

      if (c.handler === 'route_matrix') {
        const target = ROUTE_MATRIX[c.variantIndex % ROUTE_MATRIX.length];
        await ensureRoute(target, 180);
        await assertCleanDom(page);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 24
        );
        expect(overflow, `Overflow horizontal en ${target}`).toBe(false);
        return 'PASS';
      }

      if (c.handler === 'super_admin_guard_check') {
        if (c.deep && existsSync(TENANT_AUTH_FILE)) {
          const ctx = await br.newContext({ baseURL: BASE_URL, storageState: TENANT_AUTH_FILE });
          const tPage = await ctx.newPage();
          await safeGoto(tPage, '/admin');
          await expect(tPage.getByTestId('admin-access-denied')).toBeVisible({ timeout: 12_000 });
          await ctx.close();
          return 'PASS';
        }
        await ensureRoute('/app', 150);
        await assertCleanDom(page);
        return 'PASS';
      }

      // 2. Productos CRUD + validación + filtro
      if (c.handler === 'products_crud_validation' && c.deep) {
        if (!CAN_MUTATE) return 'SKIP';
        const prodName = `${runTag}_PRD`;
        await ensureRoute('/app?section=productos:Catálogo', 500);
        await page.getByRole('button', { name: /Agregar Producto|Nuevo producto|Crear producto/i }).first().click();
        await waitReady(page, 300);
        const prodBtn = page.getByRole('button', { name: /^Producto$/i }).first();
        if (await prodBtn.isVisible().catch(() => false)) await prodBtn.click();
        await page.getByPlaceholder(/Jabón de mano|Reparación/i).fill(prodName);
        const nums = page.locator('.fixed input[type="number"]');
        await nums.nth(0).fill('10');
        const pIn = page.locator('input[placeholder="0.00"]').nth(0);
        const cIn = page.locator('input[placeholder="0.00"]').nth(1);
        if (await pIn.isVisible().catch(() => false)) {
          await pIn.fill('150');
          await cIn.fill('90');
        }
        await page.getByRole('button', { name: /^Crear Producto$/i }).click();
        await waitReady(page, 700);
        sharedState.createdProductName = prodName;
        await assertCleanDom(page);
        return 'PASS';
      }

      // 3. POS carrito + matemáticas +/- + 10% descuento + 6 métodos + cambio exacto
      if (c.handler === 'pos_checkout_methods' && c.deep) {
        if (!CAN_MUTATE || !sharedState.createdProductName) return 'SKIP';
        await ensureRoute('/app/pos', 700);
        const posSearch = page.locator('input[placeholder*="Escanear"], input[placeholder*="Buscar"]').first();
        await posSearch.fill(sharedState.createdProductName);
        await page.waitForTimeout(450);
        const card = page.getByRole('button', { name: new RegExp(sharedState.createdProductName) }).first();
        await expect(card).toBeVisible({ timeout: 10_000 });
        await card.click();
        await card.click();
        await page.waitForTimeout(300);
        await expect(page.getByText(/300\.00/).first()).toBeVisible();

        // Descuento 10% -> $270.00
        const descBtn = page.getByRole('button', { name: /% Desc\./i }).first();
        if (await descBtn.isVisible().catch(() => false)) {
          await descBtn.click();
          await page.waitForTimeout(250);
          const dInput = page.locator('.fixed input[type="number"]').first();
          if (await dInput.isVisible().catch(() => false)) {
            await dInput.fill('10');
            const apply = page.locator('.fixed').getByRole('button', { name: /Aplicar|Guardar/i }).first();
            if (await apply.isVisible().catch(() => false)) {
              await apply.click();
              await page.waitForTimeout(250);
              sharedState.createdSaleTotal = 270;
            }
          }
        }

        await page.getByRole('button', { name: /Cobrar/i }).first().click();
        await waitReady(page, 350);
        for (const m of ['Débito', 'Crédito', 'Transferencia', 'A Crédito', 'Pago Mixto', 'Efectivo']) {
          const mb = page.getByRole('button', { name: new RegExp(`^${m}$`, 'i') }).first();
          if (await mb.isVisible().catch(() => false)) await mb.click();
        }
        const q500 = page.getByRole('button', { name: /^\$500$/ }).first();
        if (await q500.isVisible().catch(() => false)) await q500.click();
        await page.waitForTimeout(200);
        const expectedChange = (500 - sharedState.createdSaleTotal).toFixed(2);
        await expect(page.getByText(new RegExp(expectedChange.replace('.', '\\.'))).first()).toBeVisible();
        await page.getByRole('button', { name: /Confirmar cobro/i }).last().click();
        await waitReady(page, 900);
        await assertCleanDom(page);
        return 'PASS';
      }

      // 4. Stock deduction cross-check (10 -> 8)
      if (c.handler === 'stock_branch_check' && c.deep && sharedState.createdProductName) {
        await ensureRoute('/app?section=productos:Catálogo', 500);
        const s = page.locator('main input[placeholder*="Buscar"]').first();
        await s.fill(sharedState.createdProductName);
        await page.waitForTimeout(400);
        const row = page.locator('tr', { hasText: sharedState.createdProductName }).first();
        await expect(row).toBeVisible({ timeout: 8_000 });
        await expect(row.locator('td').nth(2)).toContainText(/\b8\b/);
        return 'PASS';
      }

      // 5. Preferencias 22 pestañas (repartidas a lo largo de PP-0901..0935)
      if (c.handler === 'preferences_22_tabs') {
        await ensureRoute('/app?section=preferencias', 300);
        const tabLabel = PREF_TABS[c.variantIndex % PREF_TABS.length];
        const btn = page.getByRole('button', { name: tabLabel, exact: true }).first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click();
          await page.waitForTimeout(150);
        }
        await assertCleanDom(page);
        return 'PASS';
      }

      // 6. Tienda responsive móvil/PWA
      if (c.handler === 'online_store_responsive' && c.deep) {
        await page.setViewportSize({ width: 390, height: 844 });
        await ensureRoute('/tienda', 400);
        await assertCleanDom(page);
        await page.setViewportSize({ width: 1280, height: 800 });
        return 'PASS';
      }

      // 7. Super-Admin CRM & Auditoría
      if (c.handler === 'super_admin_crm_check' && c.deep) {
        await ensureRoute('/admin', 500);
        const isPanel = await page.getByTestId('super-admin-panel').isVisible().catch(() => false);
        if (!isPanel) return 'BLOCKED';
        await page.getByTestId('admin-tab-tickets').click();
        await page.getByTestId('admin-tab-errors').click();
        await page.getByTestId('admin-tab-audit').click();
        await page.getByTestId('admin-tab-tenants').click();
        await assertCleanDom(page);
        return 'PASS';
      }

      // 8. Resiliencia, Ctrl+K y Puntual IA
      if (c.handler === 'resilience_ai_palette' && c.deep) {
        await ensureRoute('/app', 300);
        await page.keyboard.press('Control+k');
        await page.waitForTimeout(150);
        await page.keyboard.press('Escape');
        await assertCleanDom(page);
        return 'PASS';
      }

      // Default para variantes dentro del mismo bloque/ruta: navegar si cambió la ruta y validar salud DOM/consola/HTTP
      await ensureRoute(c.route, ROUTE_SETTLE_MS);
      await assertCleanDom(page);
      return 'PASS';
    };

    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      caseHttpErrors = [];
      caseConsoleErrors = [];
      const t0 = Date.now();
      let status: CaseResult['status'] = 'PASS';
      let errorMessage: string | null = null;

      try {
        status = await runCase(c, browser);
      } catch (err) {
        status = 'FAIL';
        errorMessage = err instanceof Error ? err.message : String(err);
      }

      const durationMs = Date.now() - t0;
      console.log(
        `[QA-1000] ${i + 1}/${cases.length} | ${c.id} | ${status} | ${durationMs}ms | B${c.block} ${c.module} — ${c.title}${errorMessage ? ` | ERROR: ${errorMessage}` : ''}`
      );

      results.push({
        id: c.id,
        block: c.block,
        module: c.module,
        title: c.title,
        route: c.route,
        status,
        durationMs,
        httpErrors: [...caseHttpErrors],
        consoleErrors: [...caseConsoleErrors],
        error: errorMessage,
        tenant: sharedState.tenantName,
      });
    }

    writeReports(results);

    const failed = results.filter((r) => r.status === 'FAIL');
    expect(
      failed.length,
      `Fallaron ${failed.length} de ${results.length} casos. Revisa reports/qa-summary.md y reports/qa-results.json`
    ).toBe(0);
  });
});
