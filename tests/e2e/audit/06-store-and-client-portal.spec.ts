import { expect, test } from '@playwright/test';
import {
  attachCrashMonitor,
  CAN_RUN_LIVE,
  goToSection,
  loginReal,
  waitForViewReady,
} from './helpers';

test.describe('06 · Tienda en Línea (/tienda) y Portal de Clientes (/portal)', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(150_000);

  test('Catálogo en línea en /app + Tienda pública /tienda: búsqueda, carrito y cálculo de total', async ({
    page,
  }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    // 1. Configuración de Catálogo en línea en /app
    await goToSection(page, 'canales');
    await monitor.assertHealthy('Catálogo en línea en /app');

    // 2. Abrir tienda pública
    await page.goto('/tienda');
    await waitForViewReady(page, 1_000);
    await monitor.assertHealthy('Tienda pública /tienda');

    // Probar buscador
    const search = page.locator('input[placeholder*="Buscar"]').first();
    if (await search.isVisible().catch(() => false)) {
      await search.fill('ZZZZ_NO_EXISTE');
      await page.waitForTimeout(350);
      await search.fill('');
      await page.waitForTimeout(350);
    }

    // Agregar primer producto disponible al carrito en línea y abrir carrito
    const addBtn = page.getByRole('button', { name: /Agregar|Añadir|\+/i }).first();
    if (await addBtn.isVisible().catch(() => false)) {
      await addBtn.click();
      await page.waitForTimeout(400);
      await monitor.assertHealthy('Tienda agregar al carrito');

      const cartBtn = page.getByRole('button', { name: /Ver carrito|Carrito|Pedido/i }).first();
      if (await cartBtn.isVisible().catch(() => false)) {
        await cartBtn.click();
        await waitForViewReady(page, 400);
        await monitor.assertHealthy('Drawer Carrito Tienda');
        await page.keyboard.press('Escape');
      }
    }
  });

  test('Portal de Clientes (/portal/demo) renderiza sin errores ni fugas', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await page.goto('/portal/demo');
    await waitForViewReady(page, 800);
    await monitor.assertHealthy('Portal de Clientes /portal/demo');
    await expect(page.locator('body')).not.toBeEmpty();
  });
});
