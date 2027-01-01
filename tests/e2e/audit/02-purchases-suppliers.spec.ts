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

test.describe('02 · Compras, Proveedores, Gastos e Importación XML', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(150_000);

  test('Proveedores: crear proveedor, filtrar y validar listado', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);
    await goToSection(page, 'compras:Proveedores');
    await monitor.assertHealthy('Proveedores');

    if (!CAN_MUTATE) return;

    const tag = uniqueTag('PRV');
    const supplierName = `QA Proveedor ${tag}`;
    const addBtn = page.getByRole('button', { name: /Nuevo proveedor|Agregar proveedor/i }).first();
    if (await addBtn.isVisible().catch(() => false)) {
      await addBtn.click();
      await waitForViewReady(page, 400);

      const nameInput = page.locator('.fixed input[type="text"]').first();
      if (await nameInput.isVisible().catch(() => false)) {
        await nameInput.fill(supplierName);
        const saveBtn = page
          .locator('.fixed')
          .getByRole('button', { name: /Agregar Proveedor|Guardar|Crear proveedor/i })
          .last();
        await expect(saveBtn).toBeEnabled({ timeout: 5_000 });
        await saveBtn.click();
        await waitForViewReady(page, 700);
        await expect(page.getByText(supplierName).first()).toBeVisible({ timeout: 8_000 });
      }
    }
    await monitor.assertHealthy('Crear proveedor');
  });

  test('Compras y gastos, Importar XML y sección Gastos: filtros y modales', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    for (const sec of ['compras:Compras y gastos', 'compras:Importar factura XML', 'gastos']) {
      await goToSection(page, sec);
      await monitor.assertHealthy(sec);

      const search = page.locator('main input[placeholder*="Buscar"]').first();
      if (await search.isVisible().catch(() => false)) {
        await search.fill('QA');
        await page.waitForTimeout(300);
        await search.fill('');
      }
    }

    // Abrir modal de Nueva Compra / Nuevo Gasto y cerrarlo limpiamente
    await goToSection(page, 'compras:Compras y gastos');
    const newPurchaseBtn = page.getByRole('button', { name: /Nueva compra|Registrar compra|Nuevo gasto/i }).first();
    if (await newPurchaseBtn.isVisible().catch(() => false)) {
      await newPurchaseBtn.click();
      await waitForViewReady(page, 450);
      await monitor.assertHealthy('Modal Nueva Compra/Gasto');
      await page.keyboard.press('Escape');
    }
  });
});
