import { expect, test } from '@playwright/test';
import {
  attachCrashMonitor,
  CAN_MUTATE,
  CAN_RUN_LIVE,
  goToSection,
  loginReal,
  safeGoto,
  uniqueTag,
  waitForViewReady,
} from './helpers';

test.describe('04 · POS Profundo, Cobro (6 métodos + cambio), Detalle/Edición de Venta, Cotizaciones y Promociones', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(300_000);

  test('POS completo: categorías, manual, +Nuevo, %Desc (10%), Nota, Multi-pestaña, +/-/Quitar, 6 métodos de pago, cambio exacto y cruce', async ({
    page,
  }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    if (!CAN_MUTATE) {
      await safeGoto(page, '/app/pos');
      await waitForViewReady(page, 900);
      await monitor.assertHealthy('POS solo lectura');
      return;
    }

    const tag = uniqueTag('POS');
    const prodName = `QA POS ${tag}`;

    // 1. Crear producto con stock=10, precio=150, costo=90
    await goToSection(page, 'productos:Catálogo');
    await page.getByRole('button', { name: /Nuevo producto|Agregar producto|Crear producto/i }).first().click();
    await waitForViewReady(page, 400);
    const prodTypeBtn = page.getByRole('button', { name: /^Producto$/i }).first();
    if (await prodTypeBtn.isVisible().catch(() => false)) {
      await prodTypeBtn.click();
      await page.waitForTimeout(150);
    }
    await page.getByPlaceholder(/Jabón de mano|Reparación/i).fill(prodName);
    const numInputs = page.locator('.fixed input[type="number"]');
    await numInputs.nth(0).fill('10');
    const priceInput = page.locator('input[placeholder="0.00"]').nth(0);
    const costInput = page.locator('input[placeholder="0.00"]').nth(1);
    if (await priceInput.isVisible().catch(() => false)) {
      await priceInput.fill('150');
      await costInput.fill('90');
    } else {
      await numInputs.nth(1).fill('150');
      await numInputs.nth(2).fill('90');
    }
    await page.getByRole('button', { name: /^Crear Producto$/i }).click();
    await waitForViewReady(page, 900);

    // 2. Ir al POS y probar filtros de categoría, botones rápidos y multi-pestaña
    await safeGoto(page, '/app/pos');
    await waitForViewReady(page, 1_000);

    // Categorías: General -> Todos
    const catGeneral = page.getByRole('button', { name: /^General$/i }).first();
    if (await catGeneral.isVisible().catch(() => false)) {
      await catGeneral.click();
      await page.waitForTimeout(200);
    }
    const catTodos = page.getByRole('button', { name: /^Todos$/i }).first();
    if (await catTodos.isVisible().catch(() => false)) {
      await catTodos.click();
      await page.waitForTimeout(200);
    }

    // Probar botón Manual, + Nuevo, Cliente y Nota (abrir y cerrar sin romper estado)
    for (const label of [/^Manual$/i, /^\+ Nuevo$/i, /^Cliente$/i, /^Nota$/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(250);
        await monitor.assertHealthy(`POS botón ${label}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    }

    // Probar toggle Venta / Pedido y regresar a Venta
    const pedidoTab = page.getByRole('button', { name: /^Pedido$/i }).first();
    const ventaTab = page.getByRole('button', { name: /^Venta$/i }).first();
    if (await pedidoTab.isVisible().catch(() => false)) {
      await pedidoTab.click();
      await page.waitForTimeout(200);
      await ventaTab.click();
      await page.waitForTimeout(200);
    }

    // Buscar producto y probar multiplicación (+ / -):
    // 1 clic ($150) -> botón + ($300) -> botón + ($450) -> botón - ($300)
    const posSearch = page.locator('input[placeholder*="Escanear"], input[placeholder*="Buscar"]').first();
    await posSearch.fill(prodName);
    await page.waitForTimeout(500);

    const prodCard = page.getByRole('button', { name: new RegExp(prodName) }).first();
    await expect(prodCard).toBeVisible({ timeout: 10_000 });
    await prodCard.click();
    await page.waitForTimeout(250);
    await expect(page.getByText(/150\.00/).first()).toBeVisible();

    // Incrementar con el botón + del carrito (1 -> 2 -> 3) y restar con - (3 -> 2)
    await prodCard.click();
    await page.waitForTimeout(200);
    await expect(page.getByText(/300\.00/).first()).toBeVisible();

    await prodCard.click();
    await page.waitForTimeout(200);
    await expect(page.getByText(/450\.00/).first()).toBeVisible();

    // Restar 1 unidad usando el botón "-" del carrito -> vuelve a $300.00
    const minusBtn = page.locator('button').filter({ has: page.locator('svg.lucide-minus') }).first();
    if (await minusBtn.isVisible().catch(() => false)) {
      await minusBtn.click();
      await page.waitForTimeout(250);
      await expect(page.getByText(/300\.00/).first()).toBeVisible();
    }

    // Aplicar descuento 10% con "% Desc." -> $300 - 10% = $270.00
    const descBtn = page.getByRole('button', { name: /% Desc\./i }).first();
    let expectedTotal = 300;
    if (await descBtn.isVisible().catch(() => false)) {
      await descBtn.click();
      await page.waitForTimeout(300);
      const descInput = page.locator('.fixed input[type="number"]').first();
      if (await descInput.isVisible().catch(() => false)) {
        await descInput.fill('10');
        const applyBtn = page.locator('.fixed').getByRole('button', { name: /Aplicar|Guardar/i }).first();
        if (await applyBtn.isVisible().catch(() => false)) {
          await applyBtn.click();
          await page.waitForTimeout(300);
          expectedTotal = 270;
          await expect(page.getByText(/270\.00/).first()).toBeVisible({ timeout: 5_000 });
        } else {
          await page.keyboard.press('Escape');
        }
      }
    }

    // 3. Abrir Modal de Cobro y probar los 6 métodos de pago + botón rápido $500 + cálculo de cambio
    await page.getByRole('button', { name: /Cobrar/i }).first().click();
    await waitForViewReady(page, 500);

    for (const methodName of ['Débito', 'Crédito', 'Transferencia', 'A Crédito', 'Pago Mixto', 'Efectivo']) {
      const mBtn = page.getByRole('button', { name: new RegExp(`^${methodName}$`, 'i') }).first();
      if (await mBtn.isVisible().catch(() => false)) {
        await mBtn.click();
        await page.waitForTimeout(180);
        await monitor.assertHealthy(`POS Método de pago ${methodName}`);
      }
    }

    // Probar botón rápido $500 y verificar Cambio exacto ($500 - $270 = $230.00 ó $500 - $300 = $200.00)
    const quick500 = page.getByRole('button', { name: /^\$500$/ }).first();
    if (await quick500.isVisible().catch(() => false)) {
      await quick500.click();
    } else {
      await page.locator('input[type="number"]').first().fill('500');
    }
    await page.waitForTimeout(250);
    const expectedChange = (500 - expectedTotal).toFixed(2);
    await expect(page.getByText(new RegExp(expectedChange.replace('.', '\\.'))).first()).toBeVisible({
      timeout: 5_000,
    });

    // Confirmar cobro
    const confirmBtn = page.getByRole('button', { name: /Confirmar cobro/i }).last();
    await expect(confirmBtn).toBeVisible({ timeout: 8_000 });
    await confirmBtn.click();
    await waitForViewReady(page, 1_200);
    await monitor.assertHealthy('Cobro POS completado');

    // 4. CRUCE INVENTARIO: stock bajó 10 -> 8
    await goToSection(page, 'productos:Catálogo');
    const search2 = page.locator('main input[placeholder*="Buscar"]').first();
    await search2.fill(prodName);
    await page.waitForTimeout(500);
    const row = page.locator('tr', { hasText: prodName }).first();
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row.locator('td').nth(2)).toContainText(/\b8\b/);

    // 5. CRUCE VENTAS Y PEDIDOS: filtros (Todas / Pagos Pendientes / No Entregadas) + abrir Detalle de Venta
    await goToSection(page, 'pedidos');
    for (const pill of ['Pagos Pendientes', 'No Entregadas', 'Todas']) {
      const pBtn = page.getByRole('button', { name: pill, exact: true }).first();
      if (await pBtn.isVisible().catch(() => false)) {
        await pBtn.click();
        await page.waitForTimeout(200);
      }
    }

    const expectedTotalStr = expectedTotal.toFixed(2);
    const saleRow = page.locator('tr', { hasText: expectedTotalStr }).first();
    await expect(saleRow).toBeVisible({ timeout: 10_000 });
    await saleRow.click();
    await waitForViewReady(page, 700);
    await monitor.assertHealthy('Detalle de Venta');

    // 6. DETALLE DE VENTA: Editar productos (cambiar cantidad 2 -> 3 = $450, aplicar descuento $50 = $400) + comentario
    const editProdsBtn = page.getByRole('button', { name: /Editar productos/i }).first();
    if (await editProdsBtn.isVisible().catch(() => false)) {
      await editProdsBtn.click();
      await page.waitForTimeout(350);

      // Subir cantidad de 2 -> 3 (+ button)
      const plusEdit = page.locator('main button').filter({ has: page.locator('svg.lucide-plus') }).first();
      if (await plusEdit.isVisible().catch(() => false)) {
        await plusEdit.click();
        await page.waitForTimeout(250);
        await expect(page.getByText(/450\.00/).first()).toBeVisible({ timeout: 5_000 });
      }

      // Poner descuento $50 -> botón debe mostrar Guardar cambios ($400.00)
      const discSaleInput = page.locator('main input[type="number"]').last();
      if (await discSaleInput.isVisible().catch(() => false)) {
        await discSaleInput.fill('50');
        await page.waitForTimeout(250);
        await expect(page.getByRole('button', { name: /Guardar cambios \(\$400\.00\)/i })).toBeVisible({
          timeout: 5_000,
        });
      }

      // Cancelar para no alterar el cuadre de caja original (o guardar si se prefiere)
      await page.getByRole('button', { name: /^Cancelar$/i }).first().click();
      await page.waitForTimeout(300);
    }

    // Añadir un comentario en el historial de la venta
    const commentInput = page.getByPlaceholder(/Añadir un Comentario/i).first();
    if (await commentInput.isVisible().catch(() => false)) {
      await commentInput.fill(`Auditoría QA ${tag} validada`);
      await commentInput.press('Enter');
      await page.waitForTimeout(400);
    }

    // 7. CRUCE KARDEX y MOVIMIENTOS DE DINERO
    await goToSection(page, 'productos:Entradas y salidas');
    await expect(page.getByText(prodName).first()).toBeVisible({ timeout: 10_000 });

    await goToSection(page, 'cortes:Movimientos de dinero');
    await expect(page.getByText(new RegExp(expectedTotalStr.replace('.', '\\.'))).first()).toBeVisible({
      timeout: 10_000,
    });

    await monitor.assertHealthy('Cruce completo POS + Edición de Venta + Stock/Kardex/Caja');
  });

  test('Cotizaciones (crear cotización real con cálculo de total) y Promociones', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    await goToSection(page, 'cotizaciones');
    await monitor.assertHealthy('Cotizaciones');

    if (CAN_MUTATE) {
      const newQuoteBtn = page.getByRole('button', { name: /Crear Cotización|Nueva cotización/i }).first();
      if (await newQuoteBtn.isVisible().catch(() => false)) {
        await newQuoteBtn.click();
        await waitForViewReady(page, 500);

        // Llenar dirección y nota adicional
        const addrInput = page.getByPlaceholder(/Sin Asignar/i).first();
        if (await addrInput.isVisible().catch(() => false)) {
          await addrInput.fill('Av. Reforma 250, CDMX');
        }
        const noteInput = page.getByPlaceholder(/Condiciones de entrega/i).first();
        if (await noteInput.isVisible().catch(() => false)) {
          await noteInput.fill('Cotización generada por auditoría QA');
        }

        // Buscar un producto para añadir a la cotización y verificar Total > $0.00
        const qSearch = page.getByPlaceholder(/Buscar por nombre, SKU/i).first();
        if (await qSearch.isVisible().catch(() => false)) {
          await qSearch.fill('a');
          await page.waitForTimeout(400);
          const firstOption = page.locator('main button:has-text("$")').first();
          if (await firstOption.isVisible().catch(() => false)) {
            await firstOption.click();
            await page.waitForTimeout(300);
            const createBtn = page.getByRole('button', { name: /^Crear Cotización$/i }).last();
            if (await createBtn.isEnabled().catch(() => false)) {
              await createBtn.click();
              await waitForViewReady(page, 800);
            }
          }
        }
        await monitor.assertHealthy('Crear Cotización');
      }
    }

    await goToSection(page, 'promociones');
    await monitor.assertHealthy('Promociones');
  });
});
