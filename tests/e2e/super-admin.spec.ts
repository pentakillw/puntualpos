import { expect, test, type Page, type Route } from '@playwright/test';

interface MockState {
  email: string;
  userId: string;
  serverIsSuperAdmin: boolean;
  spoofProfileSuperAdmin?: boolean;
  tenants: Array<{
    tenant_id: string;
    name: string;
    slug: string;
    email: string;
    phone: string;
    active_industry: string;
    created_at: string;
    plan: string;
    status: string;
    billing_cycle: string;
    monthly_price_mxn: number;
    cutoff_date: string | null;
    rfc: string;
    tax_regime: string;
    billing_notes: string;
    subscription_updated_at: string | null;
    active_members_count: number;
    branches_count: number;
    open_tickets_count: number;
    open_errors_count: number;
  }>;
  tickets: Array<{
    id: string;
    tenant_id: string;
    tenant_name: string;
    tenant_email: string;
    created_by_user_id: string;
    created_by_email: string;
    created_by_name: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    last_message_at: string;
    created_at: string;
    updated_at: string;
    messages: Array<{
      id: string;
      ticket_id: string;
      tenant_id: string;
      author_user_id: string;
      author_name: string;
      author_role: 'tenant_user' | 'super_admin';
      body: string;
      visible_to_client: boolean;
      created_at: string;
    }>;
  }>;
  errors: Array<{
    id: string;
    tenant_id: string;
    tenant_name: string;
    reported_by_email: string;
    source: string;
    severity: string;
    status: string;
    route: string;
    error_message: string;
    stack_trace: string | null;
    metadata: Record<string, unknown>;
    resolution_notes: string;
    resolved_at: string | null;
    created_at: string;
    updated_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    actor_user_id: string;
    actor_email: string;
    action: string;
    target_tenant_id: string | null;
    target_tenant_name: string;
    resource_type: string;
    resource_id: string | null;
    details: Record<string, unknown>;
    created_at: string;
  }>;
}

function createInitialMockState(
  email: string,
  userId: string,
  serverIsSuperAdmin: boolean,
  spoofProfileSuperAdmin = false
): MockState {
  const now = new Date().toISOString();
  return {
    email,
    userId,
    serverIsSuperAdmin,
    spoofProfileSuperAdmin,
    tenants: [
      {
        tenant_id: '11111111-1111-1111-1111-111111111111',
        name: 'Abarrotes La Esquina',
        slug: 'abarrotes-la-esquina',
        email: 'dueno@laesquina.mx',
        phone: '+52 55 1111 2222',
        active_industry: 'abarrotes',
        created_at: now,
        plan: 'crecimiento',
        status: 'active',
        billing_cycle: 'mensual',
        monthly_price_mxn: 499,
        cutoff_date: '2027-01-15',
        rfc: 'AESQ900101AB1',
        tax_regime: '626 - Régimen Simplificado de Confianza (RESICO)',
        billing_notes: 'Factura mensual con retención ISR 1.25% RESICO',
        subscription_updated_at: now,
        active_members_count: 4,
        branches_count: 2,
        open_tickets_count: 1,
        open_errors_count: 1,
      },
      {
        tenant_id: '22222222-2222-2222-2222-222222222222',
        name: 'Farmacia Salud Total',
        slug: 'farmacia-salud-total',
        email: 'contacto@saludtotal.mx',
        phone: '+52 55 3333 4444',
        active_industry: 'farmacia',
        created_at: now,
        plan: 'trial',
        status: 'trialing',
        billing_cycle: 'mensual',
        monthly_price_mxn: 0,
        cutoff_date: '2027-01-10',
        rfc: '',
        tax_regime: '626 - Régimen Simplificado de Confianza (RESICO)',
        billing_notes: '',
        subscription_updated_at: now,
        active_members_count: 2,
        branches_count: 1,
        open_tickets_count: 0,
        open_errors_count: 0,
      },
    ],
    tickets: [
      {
        id: 'tkt-1',
        tenant_id: '11111111-1111-1111-1111-111111111111',
        tenant_name: 'Abarrotes La Esquina',
        tenant_email: 'dueno@laesquina.mx',
        created_by_user_id: 'user-tenant-1',
        created_by_email: 'dueno@laesquina.mx',
        created_by_name: 'Carlos Méndez',
        subject: 'Error al timbrar CFDI 4.0 con RESICO',
        category: 'facturacion_cfdi',
        priority: 'alta',
        status: 'abierto',
        last_message_at: now,
        created_at: now,
        updated_at: now,
        messages: [
          {
            id: 'msg-1',
            ticket_id: 'tkt-1',
            tenant_id: '11111111-1111-1111-1111-111111111111',
            author_user_id: 'user-tenant-1',
            author_name: 'Carlos Méndez',
            author_role: 'tenant_user',
            body: 'Nos aparece un aviso al emitir factura global del día.',
            visible_to_client: true,
            created_at: now,
          },
        ],
      },
    ],
    errors: [
      {
        id: 'err-1',
        tenant_id: '11111111-1111-1111-1111-111111111111',
        tenant_name: 'Abarrotes La Esquina',
        reported_by_email: 'dueno@laesquina.mx',
        source: 'error_boundary',
        severity: 'high',
        status: 'nuevo',
        route: '/app/pos',
        error_message: 'TypeError: Cannot read properties of undefined (reading "barcode")',
        stack_trace: 'at PosPage.tsx:142',
        metadata: {},
        resolution_notes: '',
        resolved_at: null,
        created_at: now,
        updated_at: now,
      },
    ],
    auditLogs: [],
  };
}

async function installSupabaseMocks(page: Page, state: MockState) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

  await page.route('**/*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    // 1. Auth endpoints
    if (path.startsWith('/auth/v1/token')) {
      const userObj = {
        id: state.userId,
        aud: 'authenticated',
        role: 'authenticated',
        email: state.email,
        email_confirmed_at: new Date().toISOString(),
        app_metadata: { provider: 'email' },
        user_metadata: { first_name: state.serverIsSuperAdmin ? 'Daniel' : 'Carlos' },
        created_at: new Date().toISOString(),
      };
      return json(route, {
        access_token: 'mock-jwt-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'mock-refresh-token',
        user: userObj,
      });
    }

    if (path.startsWith('/auth/v1/user')) {
      return json(route, {
        id: state.userId,
        aud: 'authenticated',
        role: 'authenticated',
        email: state.email,
      });
    }

    if (path.startsWith('/auth/v1/logout')) {
      return json(route, {});
    }

    // 2. Server-side RPC endpoints
    if (path.endsWith('/rest/v1/rpc/rpc_verify_super_admin')) {
      return json(route, {
        isSuperAdmin: state.serverIsSuperAdmin,
        role: state.serverIsSuperAdmin ? 'super_admin' : null,
        email: state.serverIsSuperAdmin ? state.email : null,
        verifiedAt: new Date().toISOString(),
      });
    }

    if (path.includes('/rest/v1/rpc/rpc_admin_')) {
      if (!state.serverIsSuperAdmin) {
        return json(
          route,
          { code: '42501', message: 'Acceso denegado: se requiere rol super_admin' },
          403
        );
      }

      const payload = req.postDataJSON?.() ?? {};

      if (path.endsWith('/rpc_admin_list_tenants')) {
        return json(route, state.tenants);
      }

      if (path.endsWith('/rpc_admin_upsert_subscription')) {
        const target = state.tenants.find((t) => t.tenant_id === payload.p_tenant_id);
        if (target) {
          target.plan = payload.p_plan;
          target.status = payload.p_status;
          target.billing_cycle = payload.p_billing_cycle;
          target.monthly_price_mxn = Number(payload.p_monthly_price_mxn || 0);
          target.cutoff_date = payload.p_cutoff_date;
          target.rfc = payload.p_rfc;
          target.tax_regime = payload.p_tax_regime;
          target.billing_notes = payload.p_billing_notes;
          state.auditLogs.unshift({
            id: `log-${Date.now()}`,
            actor_user_id: state.userId,
            actor_email: state.email,
            action: 'subscription.updated',
            target_tenant_id: target.tenant_id,
            target_tenant_name: target.name,
            resource_type: 'tenant_subscription',
            resource_id: target.tenant_id,
            details: { plan: target.plan, status: target.status, billing_notes: target.billing_notes },
            created_at: new Date().toISOString(),
          });
        }
        return json(route, target ?? {});
      }

      if (path.endsWith('/rpc_admin_list_tickets')) {
        return json(route, state.tickets);
      }

      if (path.endsWith('/rpc_admin_reply_ticket')) {
        const ticket = state.tickets.find((t) => t.id === payload.p_ticket_id);
        const msg = {
          id: `msg-${Date.now()}`,
          ticket_id: payload.p_ticket_id,
          tenant_id: ticket?.tenant_id ?? '',
          author_user_id: state.userId,
          author_name: 'Daniel',
          author_role: 'super_admin' as const,
          body: payload.p_body,
          visible_to_client: Boolean(payload.p_visible_to_client),
          created_at: new Date().toISOString(),
        };
        if (ticket) {
          ticket.messages.push(msg);
          if (payload.p_new_status) ticket.status = payload.p_new_status;
          state.auditLogs.unshift({
            id: `log-${Date.now()}-tk`,
            actor_user_id: state.userId,
            actor_email: state.email,
            action: payload.p_visible_to_client ? 'ticket.replied_public' : 'ticket.internal_note',
            target_tenant_id: ticket.tenant_id,
            target_tenant_name: ticket.tenant_name,
            resource_type: 'support_ticket',
            resource_id: ticket.id,
            details: { visible_to_client: Boolean(payload.p_visible_to_client) },
            created_at: new Date().toISOString(),
          });
        }
        return json(route, msg);
      }

      if (path.endsWith('/rpc_admin_list_error_reports')) {
        return json(route, state.errors);
      }

      if (path.endsWith('/rpc_admin_update_error_report')) {
        const rep = state.errors.find((e) => e.id === payload.p_report_id);
        if (rep) {
          rep.status = payload.p_status;
          rep.resolution_notes = payload.p_resolution_notes ?? '';
          state.auditLogs.unshift({
            id: `log-${Date.now()}-err`,
            actor_user_id: state.userId,
            actor_email: state.email,
            action: 'error_report.updated',
            target_tenant_id: rep.tenant_id,
            target_tenant_name: rep.tenant_name,
            resource_type: 'tenant_error_report',
            resource_id: rep.id,
            details: { status: rep.status },
            created_at: new Date().toISOString(),
          });
        }
        return json(route, rep ?? {});
      }

      if (path.endsWith('/rpc_admin_list_audit_logs')) {
        return json(route, state.auditLogs);
      }
    }

    // 3. Base tables required by AuthProvider / Stores
    if (path.endsWith('/rest/v1/profiles') && method === 'GET') {
      const accept = req.headers()['accept'] || '';
      const row = {
        id: state.userId,
        email: state.email,
        first_name: state.serverIsSuperAdmin ? 'Daniel' : 'Carlos',
        last_name: '',
        phone: '',
        is_super_admin: state.spoofProfileSuperAdmin ? true : state.serverIsSuperAdmin,
      };
      return json(route, accept.includes('vnd.pgrst.object+json') ? row : [row]);
    }

    if (path.endsWith('/rest/v1/organization_members') && method === 'GET') {
      return json(route, [
        {
          id: 'mem-1',
          organization_id: '11111111-1111-1111-1111-111111111111',
          user_id: state.userId,
          role: 'propietario',
          permissions: [],
          is_seller: true,
          assigned_branch_ids: [],
          assigned_register_ids: [],
          active: true,
        },
      ]);
    }

    if (path.endsWith('/rest/v1/organizations') && method === 'GET') {
      const accept = req.headers()['accept'] || '';
      const org = {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Abarrotes La Esquina',
        slug: 'abarrotes-la-esquina',
        email: state.email,
        phone: '+52 55 1111 2222',
        show_puntual_brand: true,
        active_industry: 'abarrotes',
        plan: 'crecimiento',
        trial_ends_at: new Date(Date.now() + 86400000 * 14).toISOString(),
      };
      return json(route, accept.includes('vnd.pgrst.object+json') ? org : [org]);
    }

    // Default empty array for other tenant tables in background hydration
    return json(route, []);
  });
}

async function loginViaForm(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('button[type="submit"]').click();
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/app');
}

test.describe('Super-Admin & CRM de Soporte — Seguridad, Aislamiento y Flujo Completo', () => {
  test('wezzertop@gmail.com verificado en servidor accede a /admin, gestiona suscripción RESICO, responde CRM y revisa errores y auditoría', async ({
    page,
  }) => {
    const state = createInitialMockState('wezzertop@gmail.com', 'admin-uid-001', true);
    await installSupabaseMocks(page, state);

    await loginViaForm(page, 'wezzertop@gmail.com', 'ClaveSegura123');

    // 1. El botón "Administración del sistema" aparece SOLO tras confirmación del servidor
    const adminBtn = page.getByTestId('super-admin-nav-btn');
    await expect(adminBtn).toBeVisible();
    await expect(adminBtn).toContainText('Administración del sistema');

    // 2. Navegar a /admin y validar lista de negocios, buscador y filtro de estado
    await adminBtn.click();
    await page.waitForURL('**/admin');
    await expect(page.getByTestId('super-admin-panel')).toBeVisible();
    await expect(page.getByTestId('tenant-row-abarrotes-la-esquina')).toBeVisible();
    await expect(page.getByTestId('tenant-row-farmacia-salud-total')).toBeVisible();

    // Filtrar por estado "trialing"
    await page.getByTestId('admin-tenant-status-filter').selectOption('trialing');
    await expect(page.getByTestId('tenant-row-farmacia-salud-total')).toBeVisible();
    await expect(page.getByTestId('tenant-row-abarrotes-la-esquina')).toBeHidden();

    // Restaurar filtro y buscar por nombre
    await page.getByTestId('admin-tenant-status-filter').selectOption('all');
    await page.getByTestId('admin-tenant-search').fill('Esquina');
    await expect(page.getByTestId('tenant-row-abarrotes-la-esquina')).toBeVisible();
    await expect(page.getByTestId('tenant-row-farmacia-salud-total')).toBeHidden();

    // 3. Abrir detalle de suscripción y actualizar notas de facturación / RESICO
    await page.getByTestId('tenant-row-abarrotes-la-esquina').getByRole('button', { name: 'Gestionar' }).click();
    await expect(page.getByTestId('subscription-editor')).toBeVisible();
    await page.getByTestId('subscription-editor').locator('textarea').fill('RESICO 626 verificado, corte día 15.');
    await page.getByTestId('save-subscription-btn').click();
    await expect(page.getByText(/actualizadas/i)).toBeVisible();

    // 4. CRM de soporte: responder solicitud con feedback visible al cliente
    await page.getByTestId('admin-tab-tickets').click();
    await expect(page.getByText('Error al timbrar CFDI 4.0 con RESICO').first()).toBeVisible();
    await page.getByTestId('admin-ticket-reply-input').fill('Listo Carlos, habilitamos tu régimen 626 en staging.');
    await page.getByTestId('admin-ticket-reply-submit').click();
    await expect(page.getByText('Listo Carlos, habilitamos tu régimen 626 en staging.')).toBeVisible();

    // 5. Errores reportados por negocio: marcar como resuelto
    await page.getByTestId('admin-tab-errors').click();
    await expect(page.getByText(/Cannot read properties of undefined/)).toBeVisible();
    await page.getByRole('button', { name: 'Resuelto' }).click();
    await expect(page.getByText(/marcado como "Resuelto"/i)).toBeVisible();

    // 6. Auditoría: confirmar que todas las acciones quedaron registradas
    await page.getByTestId('admin-tab-audit').click();
    await expect(page.getByText('subscription.updated')).toBeVisible();
    await expect(page.getByText('ticket.replied_public')).toBeVisible();
    await expect(page.getByText('error_report.updated')).toBeVisible();
  });

  test('usuario normal de un negocio NO ve el botón de administración y es bloqueado al intentar entrar a /admin y /super-admin', async ({
    page,
  }) => {
    const state = createInitialMockState('dueno@laesquina.mx', 'tenant-uid-002', false);
    await installSupabaseMocks(page, state);

    await loginViaForm(page, 'dueno@laesquina.mx', 'ClaveCliente123');

    // No debe ver el botón de Administración del sistema
    await expect(page.getByTestId('super-admin-nav-btn')).toHaveCount(0);

    // Intento directo a /admin -> bloqueado por SuperAdminRoute
    await page.goto('/admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible();
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);

    // Intento directo a /super-admin -> redirige a /admin y mantiene bloqueo
    await page.goto('/super-admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible();
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);
  });

  test('no autoriza por correo ni por flag de perfil en cliente si el servidor devuelve isSuperAdmin=false', async ({
    page,
  }) => {
    // Incluso si el perfil devolviera email wezzertop@gmail.com y is_super_admin=true,
    // el servidor (rpc_verify_super_admin) responde false -> DEBE bloquearse.
    const state = createInitialMockState('wezzertop@gmail.com', 'spoof-uid-003', false, true);
    await installSupabaseMocks(page, state);

    await loginViaForm(page, 'wezzertop@gmail.com', 'ClaveTest123');

    await expect(page.getByTestId('super-admin-nav-btn')).toHaveCount(0);

    await page.goto('/admin');
    await expect(page.getByTestId('admin-access-denied')).toBeVisible();
    await expect(page.getByTestId('super-admin-panel')).toHaveCount(0);
  });
});
