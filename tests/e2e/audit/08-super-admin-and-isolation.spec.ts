import { expect, test } from '@playwright/test';
import {
  attachCrashMonitor,
  BASE_URL,
  CAN_RUN_LIVE,
  goToSection,
  loginReal,
  TENANT_EMAIL,
  TENANT_PASSWORD,
  waitForViewReady,
} from './helpers';

test.describe('08 · Super-Admin (/admin), CRM de Soporte, Auditoría y Aislamiento Multi-Tenant', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(180_000);

  test('Super-Admin verificado en servidor: 4 pestañas, buscador, filtros y soporte de cliente', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    // Verificar sección de Soporte/Sugerencias en /app
    await goToSection(page, 'sugerencias');
    await expect(page.getByText('Soporte y sugerencias')).toBeVisible({ timeout: 8_000 });
    await monitor.assertHealthy('Soporte cliente en /app');

    // Verificar botón de Administración del sistema (solo si el servidor confirmó super_admin)
    const adminBtn = page.getByTestId('super-admin-nav-btn');
    if (await adminBtn.isVisible().catch(() => false)) {
      await adminBtn.click();
      await page.waitForURL('**/admin', { timeout: 15_000 });
      await expect(page.getByTestId('super-admin-panel')).toBeVisible({ timeout: 15_000 });
      await waitForViewReady(page, 700);

      // Probar buscador y filtro de estado en negocios
      await page.getByTestId('admin-tenant-search').fill('ZZZZ_NO_EXISTE');
      await page.waitForTimeout(300);
      await page.getByTestId('admin-tenant-search').fill('');
      await page.getByTestId('admin-tenant-status-filter').selectOption('active');
      await page.waitForTimeout(300);
      await page.getByTestId('admin-tenant-status-filter').selectOption('all');

      // Recorrer pestañas CRM, Errores y Auditoría
      await page.getByTestId('admin-tab-tickets').click();
      await waitForViewReady(page, 450);
      await page.getByTestId('admin-tab-errors').click();
      await waitForViewReady(page, 450);
      await page.getByTestId('admin-tab-audit').click();
      await waitForViewReady(page, 450);
      await expect(page.getByText('Bitácora inmutable de acciones administrativas')).toBeVisible();

      await monitor.assertHealthy('Panel Super-Admin /admin');
    }
  });

  test('Usuario normal de negocio NO ve botón de admin y es bloqueado en /admin y /super-admin', async ({
    browser,
  }) => {
    test.skip(!TENANT_EMAIL || !TENANT_PASSWORD, 'Define E2E_TENANT_EMAIL y E2E_TENANT_PASSWORD para probar bloqueo.');

    const ctx = await browser.newContext({ baseURL: BASE_URL });
    const page = await ctx.newPage();
    const monitor = attachCrashMonitor(page);

    await loginReal(page, TENANT_EMAIL, TENANT_PASSWORD);
    await expect(page.getByTestId('super-admin-nav-btn')).toHaveCount(0);

    await page.goto('/admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);

    await page.goto('/super-admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);

    await monitor.assertHealthy('Bloqueo multi-tenant /admin');
    await ctx.close();
  });
});
