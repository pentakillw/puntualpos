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

const ALL_PREFERENCE_TABS = [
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

test.describe('07 · Preferencias (22 pantallas + CRUD Vendedores + Usuarios), Sidebar, Ctrl+K y Puntual IA', () => {
  test.skip(!CAN_RUN_LIVE, 'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD.');
  test.setTimeout(240_000);

  test('Preferencias: buscador, 22 pestañas, modal Añadir Usuario y crear/validar Vendedor', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);
    await goToSection(page, 'preferencias', 800);
    await monitor.assertHealthy('Preferencias inicial');

    // Probar buscador de apartados ("Filtrar apartado...")
    const prefSearch = page.getByPlaceholder(/Filtrar apartado/i).first();
    if (await prefSearch.isVisible().catch(() => false)) {
      await prefSearch.fill('Seguridad');
      await page.waitForTimeout(250);
      await expect(page.getByRole('button', { name: 'Seguridad de Caja', exact: true }).first()).toBeVisible();
      await prefSearch.fill('');
      await page.waitForTimeout(250);
    }

    // Recorrer las 22 pestañas
    for (const label of ALL_PREFERENCE_TABS) {
      const btn = page.getByRole('button', { name: label, exact: true }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await waitForViewReady(page, 380);
        await monitor.assertHealthy(`Preferencias -> ${label}`);

        // En Usuarios: probar abrir y cerrar "+ Añadir Usuario"
        if (label === 'Usuarios') {
          const addUsr = page.getByRole('button', { name: /Añadir Usuario/i }).first();
          if (await addUsr.isVisible().catch(() => false)) {
            await addUsr.click();
            await page.waitForTimeout(300);
            await monitor.assertHealthy('Modal Añadir Usuario');
            await page.keyboard.press('Escape');
            await page.waitForTimeout(200);
          }
        }

        // En Vendedores: crear vendedor de prueba si CAN_MUTATE
        if (label === 'Vendedores' && CAN_MUTATE) {
          const tag = uniqueTag('VND');
          const addSellerBtn = page.getByRole('button', { name: /Nuevo Vendedor|Agregar Vendedor/i }).first();
          if (await addSellerBtn.isVisible().catch(() => false)) {
            await addSellerBtn.click();
            await page.waitForTimeout(300);
            const firstInput = page.locator('.fixed input[type="text"]').first();
            if (await firstInput.isVisible().catch(() => false)) {
              await firstInput.fill(`QA ${tag}`);
              const saveBtn = page.locator('.fixed').getByRole('button', { name: /Guardar|Agregar|Crear/i }).last();
              if (await saveBtn.isEnabled().catch(() => false)) {
                await saveBtn.click();
                await waitForViewReady(page, 500);
                await expect(page.getByText(new RegExp(tag)).first()).toBeVisible({ timeout: 6_000 });
              }
            }
          }
        }
      }
    }
  });

  test('Sidebar (sucursales, contraer/expandir, perfil, ayuda), Ctrl+K y Puntual IA', async ({ page }) => {
    const monitor = attachCrashMonitor(page);
    await loginReal(page);

    // Contraer y volver a expandir menú lateral
    const collapseBtn = page.getByRole('button', { name: /Contraer menú/i }).first();
    if (await collapseBtn.isVisible().catch(() => false)) {
      await collapseBtn.click();
      await page.waitForTimeout(250);
      // Expandir nuevamente (último botón en footer del sidebar)
      const expandBtn = page.locator('aside button').last();
      await expandBtn.click();
      await page.waitForTimeout(250);
    }

    // Probar botón de Ayuda y soporte (?)
    const helpBtn = page.getByRole('button', { name: /Ayuda y soporte/i }).first();
    if (await helpBtn.isVisible().catch(() => false)) {
      await helpBtn.click();
      await page.waitForTimeout(300);
      await expect(page.getByText('Puntual IA')).toBeVisible({ timeout: 5_000 });
      await page.keyboard.press('Escape');
    }

    // Ctrl+K Paleta de comandos
    await page.keyboard.press('Control+k');
    const palette = page.getByPlaceholder(/Escribe una acción/i);
    await expect(palette).toBeVisible({ timeout: 5_000 });
    await palette.fill('cobranza');
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');

    // Consultas a Puntual IA
    const aiInput = page.getByPlaceholder(/Pregúntale a tu negocio/i);
    if (await aiInput.isVisible().catch(() => false)) {
      await aiInput.fill('¿Cuánto gané hoy?');
      await aiInput.press('Enter');
      await expect(page.getByText(/ventas registradas/i).first()).toBeVisible({ timeout: 5_000 });
      await page.keyboard.press('Escape');
    }
    await monitor.assertHealthy('Sidebar, Ctrl+K y Puntual IA');
  });
});
