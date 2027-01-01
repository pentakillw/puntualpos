import { expect, test } from '@playwright/test';
import {
  attachCrashMonitor,
  CAN_MUTATE,
  CAN_RUN_LIVE,
  goToSection,
  loginReal,
  uniqueTag,
  waitForViewReady,
} from './helpers';

test.describe('03 · Clientes: Directorio, Facturación CFDI, Portal de Clientes, Monedero y Cobranza', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(150_000);

  test('Directorio: crear cliente con Datos Básicos + Datos de Facturación CFDI + filtros', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);
    await goToSection(page, 'clientes:Directorio');
    await monitor.assertHealthy('Directorio de Clientes');

    if (!CAN_MUTATE) return;

    const tag = uniqueTag('CLI');
    await page.getByRole('button', { name: /Nuevo cliente|Agregar cliente/i }).first().click();
    await waitForViewReady(page, 400);

    // Botón deshabilitado sin nombre
    await expect(page.getByRole('button', { name: /^Crear Cliente$/i })).toBeDisabled();

    await page.getByPlaceholder('Ingresar nombre').fill('QA');
    await page.getByPlaceholder('Ingresar apellido').fill(tag);

    // Probar pestaña Datos de Facturación
    await page.getByRole('button', { name: 'Datos de Facturación' }).click();
    await page.waitForTimeout(300);
    const rfcInput = page.locator('input[placeholder*="RFC"], input[placeholder*="XAXX"]').first();
    if (await rfcInput.isVisible().catch(() => false)) {
      await rfcInput.fill('XAXX010101000');
    }

    await page.getByRole('button', { name: /^Crear Cliente$/i }).click();
    await waitForViewReady(page, 900);

    // Filtrar en directorio: negativo y positivo
    const search = page.locator('main input[placeholder*="Buscar"]').first();
    if (await search.isVisible().catch(() => false)) {
      await search.fill('NO_EXISTE_CLI_999');
      await page.waitForTimeout(300);
      await expect(page.getByText(tag)).toHaveCount(0);

      await search.fill(tag);
      await page.waitForTimeout(450);
      await expect(page.getByText(new RegExp(tag)).first()).toBeVisible({ timeout: 8_000 });
    }
    await monitor.assertHealthy('Cliente creado y filtrado');
  });

  test('Portal de clientes, Monedero y lealtad, y Cobranza', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    for (const sec of ['clientes:Portal de clientes', 'clientes:Monedero y lealtad', 'cobranza']) {
      await goToSection(page, sec);
      await monitor.assertHealthy(sec);
    }
  });
});
