import { expect, type Page } from '@playwright/test';

export const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || '';
export const USER_EMAIL = process.env.E2E_EMAIL || process.env.E2E_ADMIN_EMAIL || '';
export const USER_PASSWORD = process.env.E2E_PASSWORD || process.env.E2E_ADMIN_PASSWORD || '';
export const TENANT_EMAIL = process.env.E2E_TENANT_EMAIL || '';
export const TENANT_PASSWORD = process.env.E2E_TENANT_PASSWORD || '';
export const ALLOW_PROD_MUTATIONS = process.env.E2E_ALLOW_MUTATIONS === '1';

export const IS_PRODUCTION_URL = BASE_URL.includes('puntualpos.com') && !BASE_URL.includes('staging.');
export const CAN_RUN_LIVE = Boolean(BASE_URL && USER_EMAIL && USER_PASSWORD);
export const CAN_MUTATE = Boolean(CAN_RUN_LIVE && (!IS_PRODUCTION_URL || ALLOW_PROD_MUTATIONS));

export function uniqueTag(prefix = 'QA') {
  return `${prefix}${Date.now().toString().slice(-5)}`;
}

export function attachCrashMonitor(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignorar 404 esperados de recursos opcionales o favicon
      if (!txt.includes('favicon')) {
        consoleErrors.push(txt);
      }
    }
  });

  return {
    pageErrors,
    consoleErrors,
    async assertHealthy(stepLabel: string) {
      const hasBoundary = await page
        .getByText('Se recuperó un error inesperado')
        .isVisible()
        .catch(() => false);
      expect(hasBoundary, `ErrorBoundary activado en "${stepLabel}"`).toBe(false);
      expect(pageErrors, `Excepciones JS en "${stepLabel}": ${pageErrors.join(' | ')}`).toEqual([]);
      const hasNaN = await page
        .evaluate(() => /\bNaN\b/.test(document.body.innerText))
        .catch(() => false);
      expect(hasNaN, `Se detectó "NaN" en pantalla en "${stepLabel}"`).toBe(false);
    },
  };
}

export async function waitForViewReady(page: Page, settleMs = 600) {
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

  await page
    .waitForFunction(
      () => {
        const el = document.querySelector('main') || document.body;
        return Boolean(el && el.innerText.trim().length > 15);
      },
      { timeout: 10_000 }
    )
    .catch(() => {});

  await page.waitForTimeout(settleMs);
}

export async function safeGoto(page: Page, url: string) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
      return;
    } catch (err) {
      if (attempt === 2) throw err;
      await page.waitForTimeout(1_000);
    }
  }
}

export async function loginReal(page: Page, email = USER_EMAIL, password = USER_PASSWORD) {
  await safeGoto(page, '/login');
  await waitForViewReady(page, 300);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('button[type="submit"]').click();
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/app', { timeout: 25_000 });
  await waitForViewReady(page, 1_000);
}

export async function goToSection(page: Page, section: string, settleMs = 650) {
  await safeGoto(page, `/app?section=${encodeURIComponent(section)}`);
  await waitForViewReady(page, settleMs);
}
