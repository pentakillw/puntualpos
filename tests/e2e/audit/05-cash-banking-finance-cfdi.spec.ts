import { test } from '@playwright/test';
import {
  attachCrashMonitor,
  CAN_RUN_LIVE,
  goToSection,
  loginReal,
  waitForViewReady,
} from './helpers';

test.describe('05 · Dinero, Bancos, Finanzas y Facturación CFDI 4.0', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(180_000);

  test('Caja actual, Cortes históricos, Movimientos de dinero, Conciliación y Métodos de pago', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    for (const sec of [
      'cortes:Caja actual',
      'cortes:Cortes históricos',
      'cortes:Movimientos de dinero',
      'terminal:Conciliación bancaria',
      'terminal:Métodos de pago',
    ]) {
      await goToSection(page, sec);
      await monitor.assertHealthy(sec);
    }
  });

  test('Finanzas y reportes + Facturación CFDI (Emitidas, Factura global y Sellos CSD)', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    for (const sec of ['finanzas', 'facturas:Facturas emitidas', 'facturas:Factura global', 'facturas:Sellos CSD']) {
      await goToSection(page, sec);
      await monitor.assertHealthy(sec);

      const actionBtn = page.getByRole('button', { name: /Nueva factura|Generar factura|Exportar/i }).first();
      if (await actionBtn.isVisible().catch(() => false)) {
        await actionBtn.click();
        await waitForViewReady(page, 400);
        await monitor.assertHealthy(`Acción en ${sec}`);
        await page.keyboard.press('Escape');
      }
    }
  });
});
