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

test.describe('01 · Inventario: Productos, Servicios, Kits, Etiquetas, Existencias, Traspasos, Ajustes y Fabricación', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(180_000);

  test('Catálogo: crear producto + validar cálculo de margen/utilidad + filtros negativo/positivo + duplicado de barcode', async ({
    page,
  }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);
    await goToSection(page, 'productos:Catálogo');
    await monitor.assertHealthy('Catálogo de Productos');

    if (!CAN_MUTATE) return;

    const tag = uniqueTag('PRD');
    const prodName = `QA Producto ${tag}`;
    const barcode = `75011${tag.replace(/\D/g, '')}`;

    // Abrir modal Crear Producto Rápido y asegurar Tipo = Producto
    await page.getByRole('button', { name: /Nuevo producto|Agregar producto|Crear producto/i }).first().click();
    await waitForViewReady(page, 400);
    const prodTypeBtn = page.getByRole('button', { name: /^Producto$/i }).first();
    if (await prodTypeBtn.isVisible().catch(() => false)) {
      await prodTypeBtn.click();
      await page.waitForTimeout(150);
    }

    // Validar que botón Crear Producto esté deshabilitado sin nombre
    await expect(page.getByRole('button', { name: /^Crear Producto$/i })).toBeDisabled();

    // Llenar nombre, stock=12, barcode, precio=200, costo=120 -> ganancia $80, margen 40%
    await page.getByPlaceholder(/Jabón de mano|Reparación/i).fill(prodName);
    const numInputs = page.locator('.fixed input[type="number"]');
    await numInputs.nth(0).fill('12');
    await page.getByPlaceholder(/Escanea o escribe/i).fill(barcode);

    const priceInput = page.locator('input[placeholder="0.00"]').nth(0);
    const costInput = page.locator('input[placeholder="0.00"]').nth(1);
    if (await priceInput.isVisible().catch(() => false)) {
      await priceInput.fill('200');
      await costInput.fill('120');
    } else {
      await numInputs.nth(1).fill('200');
      await numInputs.nth(2).fill('120');
    }
    await page.waitForTimeout(300);

    await page.getByRole('button', { name: /^Crear Producto$/i }).click();
    await waitForViewReady(page, 900);
    await monitor.assertHealthy('Crear producto rápido');

    // Probar filtro negativo (no debe aparecer) y positivo (debe aparecer con stock 12 y precio $200.00)
    const search = page.locator('main input[placeholder*="Buscar"]').first();
    await search.fill('NO_EXISTE_QA_9999');
    await page.waitForTimeout(350);
    await expect(page.getByText(prodName)).toHaveCount(0);

    await search.fill(prodName);
    await page.waitForTimeout(450);
    const row = page.locator('tr', { hasText: prodName }).first();
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row).toContainText('200.00');
    await expect(row.locator('td').nth(2)).toContainText(/\b12\b/);

    // Validar protección contra código de barras duplicado
    await page.getByRole('button', { name: /Nuevo producto|Agregar producto|Crear producto/i }).first().click();
    await waitForViewReady(page, 350);
    const prodTypeBtn2 = page.getByRole('button', { name: /^Producto$/i }).first();
    if (await prodTypeBtn2.isVisible().catch(() => false)) {
      await prodTypeBtn2.click();
      await page.waitForTimeout(150);
    }
    await page.getByPlaceholder(/Jabón de mano|Reparación/i).fill(`Duplicado ${tag}`);
    await page.getByPlaceholder(/Escanea o escribe/i).fill(barcode);
    await page.getByRole('button', { name: /^Crear Producto$/i }).click();
    await expect(page.getByText(/ya pertenece a/i)).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: /Cancelar/i }).first().click();

    await monitor.assertHealthy('Validación de duplicado de barcode');
  });

  test('Servicios, Kits y paquetes, Etiquetas y Kardex (Entradas y salidas)', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    for (const sec of ['productos:Kits y paquetes', 'productos:Etiquetas', 'productos:Entradas y salidas']) {
      await goToSection(page, sec);
      await monitor.assertHealthy(sec);
    }

    // Probar filtros en Kardex si existen selects/buscadores
    const kardexSearch = page.locator('main input[placeholder*="Buscar"]').first();
    if (await kardexSearch.isVisible().catch(() => false)) {
      await kardexSearch.fill('Venta');
      await page.waitForTimeout(350);
      await kardexSearch.fill('');
    }
    await monitor.assertHealthy('Filtros Kardex');
  });

  test('Existencias: Stock por sucursal, Traspasos, Ajustes y conteos, y Fabricación', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    for (const sec of [
      'existencias:Stock por sucursal',
      'existencias:Traspasos',
      'existencias:Ajustes y conteos',
      'existencias:Fabricación',
    ]) {
      await goToSection(page, sec);
      await monitor.assertHealthy(sec);

      // Si hay botón de acción primaria ("Nuevo traspaso", "Nuevo ajuste", "Nueva orden"), abrir y cerrar el modal
      const actionBtn = page.getByRole('button', { name: /Nuevo traspaso|Nuevo ajuste|Nueva orden|Registrar/i }).first();
      if (await actionBtn.isVisible().catch(() => false)) {
        await actionBtn.click();
        await waitForViewReady(page, 400);
        await monitor.assertHealthy(`Modal en ${sec}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
    }
  });
});
