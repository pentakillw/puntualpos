import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test as setup } from '@playwright/test';

const AUTH_DIR = resolve(process.cwd(), '.auth');
export const PRIMARY_AUTH_FILE = resolve(AUTH_DIR, 'primary-session.json');
export const TENANT_AUTH_FILE = resolve(AUTH_DIR, 'tenant-normal.json');

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || '';
const USER_EMAIL = process.env.E2E_EMAIL || process.env.E2E_ADMIN_EMAIL || '';
const USER_PASSWORD = process.env.E2E_PASSWORD || process.env.E2E_ADMIN_PASSWORD || '';
const TENANT_EMAIL = process.env.E2E_TENANT_EMAIL || '';
const TENANT_PASSWORD = process.env.E2E_TENANT_PASSWORD || '';

setup('autenticación única (storageState) para toda la corrida QA-1000', async ({ page, browser }) => {
  setup.skip(
    !BASE_URL || !USER_EMAIL || !USER_PASSWORD,
    'Define PLAYWRIGHT_BASE_URL, E2E_EMAIL y E2E_PASSWORD para generar la sesión única.'
  );
  setup.setTimeout(90_000);

  mkdirSync(AUTH_DIR, { recursive: true });

  // 1. Sesión principal (1 solo login para los 1,000 casos)
  await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 25_000 });
  await page.locator('input[type="email"]').fill(USER_EMAIL);
  await page.locator('button[type="submit"]').click();
  await page.locator('input[type="password"]').fill(USER_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/app', { timeout: 25_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });

  await page.context().storageState({ path: PRIMARY_AUTH_FILE });

  // 2. Sesión opcional de usuario normal de negocio (para pruebas RLS/bloqueo a /admin)
  if (TENANT_EMAIL && TENANT_PASSWORD) {
    const ctx = await browser.newContext({ baseURL: BASE_URL });
    const tPage = await ctx.newPage();
    await tPage.goto('/login', { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await tPage.locator('input[type="email"]').fill(TENANT_EMAIL);
    await tPage.locator('button[type="submit"]').click();
    await tPage.locator('input[type="password"]').fill(TENANT_PASSWORD);
    await tPage.locator('button[type="submit"]').click();
    await tPage.waitForURL('**/app', { timeout: 25_000 });
    await tPage.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    await ctx.storageState({ path: TENANT_AUTH_FILE });
    await ctx.close();
  }
});
