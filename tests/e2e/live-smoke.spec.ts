import { expect, test } from '@playwright/test';

/**
 * Suite de pruebas REALES (solo lectura / no destructivas) contra staging.puntualpos.com
 * o puntualpos.com usando credenciales locales en variables de entorno (NUNCA subir a Git).
 *
 * Uso recomendado desde PowerShell (sin escribir contraseñas en archivos rastreados):
 *   $env:PLAYWRIGHT_BASE_URL="https://staging.puntualpos.com"
 *   $env:E2E_ADMIN_EMAIL="wezzertop@gmail.com"
 *   $env:E2E_ADMIN_PASSWORD="tu-password"
 *   $env:E2E_TENANT_EMAIL="cliente-prueba@tu-negocio.com"   # opcional
 *   $env:E2E_TENANT_PASSWORD="password-cliente"             # opcional
 *   pnpm test:e2e:live
 */

const isLiveMode = Boolean(process.env.PLAYWRIGHT_BASE_URL && process.env.E2E_ADMIN_EMAIL && process.env.E2E_ADMIN_PASSWORD);

test.describe('Pruebas en vivo (solo lectura) — Super-Admin y Aislamiento Multi-Tenant', () => {
  test.skip(
    !isLiveMode,
    'Define PLAYWRIGHT_BASE_URL, E2E_ADMIN_EMAIL y E2E_ADMIN_PASSWORD para ejecutar contra staging o producción.'
  );

  test('Super-Admin inicia sesión real, ve el botón de Administración del sistema y recorre /admin sin mutar datos', async ({
    page,
  }) => {
    const email = process.env.E2E_ADMIN_EMAIL!;
    const password = process.env.E2E_ADMIN_PASSWORD!;

    await page.goto('/login');
    await page.locator('input[type="email"]').fill(email);
    await page.locator('button[type="submit"]').click();
    await page.locator('input[type="password"]').fill(password);
    await page.locator('button[type="submit"]').click();

    await page.waitForURL('**/app', { timeout: 20_000 });

    // Confirmar botón autorizado por servidor
    const adminBtn = page.getByTestId('super-admin-nav-btn');
    await expect(adminBtn).toBeVisible({ timeout: 15_000 });
    await adminBtn.click();

    await page.waitForURL('**/admin', { timeout: 15_000 });
    await expect(page.getByTestId('super-admin-panel')).toBeVisible({ timeout: 15_000 });

    // Verificar que las 4 pestañas cargan sin errores
    await expect(page.getByTestId('admin-tenant-search')).toBeVisible();
    await page.getByTestId('admin-tab-tickets').click();
    await page.getByTestId('admin-tab-errors').click();
    await page.getByTestId('admin-tab-audit').click();
    await expect(page.getByText('Bitácora inmutable de acciones administrativas')).toBeVisible();
  });

  test('Usuario normal de negocio entra a /app, NO ve botón de admin y es bloqueado en /admin y /super-admin', async ({
    page,
  }) => {
    const tenantEmail = process.env.E2E_TENANT_EMAIL;
    const tenantPassword = process.env.E2E_TENANT_PASSWORD;
    test.skip(!tenantEmail || !tenantPassword, 'Define E2E_TENANT_EMAIL y E2E_TENANT_PASSWORD para probar usuario normal.');

    await page.goto('/login');
    await page.locator('input[type="email"]').fill(tenantEmail!);
    await page.locator('button[type="submit"]').click();
    await page.locator('input[type="password"]').fill(tenantPassword!);
    await page.locator('button[type="submit"]').click();

    await page.waitForURL('**/app', { timeout: 20_000 });
    await expect(page.getByTestId('super-admin-nav-btn')).toHaveCount(0);

    await page.goto('/admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);

    await page.goto('/super-admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);
  });
});
