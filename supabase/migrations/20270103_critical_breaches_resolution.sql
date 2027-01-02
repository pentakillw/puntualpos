-- ============================================================================
-- PuntualPOS — Resolución de Brechas Críticas (2027-01-03)
-- 1. No exponer pin_hash de usuarios al navegador (rpc_get_org_members_safe)
-- 2. Persistir assigned_branch_ids y assigned_register_ids en organization_members
-- 3. Autenticación real en servidor para Portal del Cliente (sin fuga de datos)
-- 4. Configuración de Sellos CSD / PAC por sucursal en organizations
-- ============================================================================

-- 1. Columnas de asignación de sucursales/cajas por miembro
ALTER TABLE public.organization_members
  ADD COLUMN IF NOT EXISTS assigned_branch_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS assigned_register_ids text[] NOT NULL DEFAULT '{}'::text[];

-- 2. RPC segura para leer equipo SIN exponer pin_hash al navegador
CREATE OR REPLACE FUNCTION public.rpc_get_org_members_safe(p_org_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_org_member(p_org_id) THEN
    RAISE EXCEPTION 'No autorizado para consultar miembros de esta organización';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'user_id', m.user_id,
        'role', m.role,
        'permissions', COALESCE(m.permissions, '[]'::jsonb),
        'is_seller', COALESCE(m.is_seller, false),
        'active', COALESCE(m.active, true),
        'created_at', m.created_at,
        'has_pin', (m.pin_hash IS NOT NULL AND length(trim(m.pin_hash)) > 0),
        'is_pin_master', COALESCE(m.is_pin_master, m.role = 'propietario'),
        'max_discount_percent', m.max_discount_percent,
        'assigned_branch_ids', COALESCE(to_jsonb(m.assigned_branch_ids), '[]'::jsonb),
        'assigned_register_ids', COALESCE(to_jsonb(m.assigned_register_ids), '[]'::jsonb),
        'profiles', jsonb_build_object(
          'first_name', COALESCE(p.first_name, 'Usuario'),
          'last_name', COALESCE(p.last_name, ''),
          'email', COALESCE(p.email, ''),
          'phone', COALESCE(p.phone, '')
        )
      )
      ORDER BY m.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM public.organization_members m
  LEFT JOIN public.profiles p ON p.id = m.user_id
  WHERE m.organization_id = p_org_id
    AND COALESCE(m.active, true) = true;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_org_members_safe(uuid) TO authenticated;

-- 3. RPC segura para actualizar rol, permisos, sucursales y cajas asignadas (solo admin)
CREATE OR REPLACE FUNCTION public.rpc_update_org_member_access(
  p_org_id uuid,
  p_user_id uuid,
  p_role text DEFAULT NULL,
  p_permissions jsonb DEFAULT NULL,
  p_is_seller boolean DEFAULT NULL,
  p_active boolean DEFAULT NULL,
  p_assigned_branch_ids uuid[] DEFAULT NULL,
  p_assigned_register_ids text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_role text;
BEGIN
  IF NOT public.is_org_admin(p_org_id) THEN
    RAISE EXCEPTION 'Solo propietarios o administradores pueden modificar miembros del equipo';
  END IF;

  SELECT role INTO v_target_role
  FROM public.organization_members
  WHERE organization_id = p_org_id AND user_id = p_user_id
  LIMIT 1;

  IF v_target_role IS NULL THEN
    RAISE EXCEPTION 'Miembro no encontrado en la organización';
  END IF;

  -- Proteger al propietario de ser desactivado o degradado
  IF v_target_role = 'propietario' AND (p_active = false OR (p_role IS NOT NULL AND p_role <> 'propietario')) THEN
    RAISE EXCEPTION 'No se puede degradar o desactivar al propietario';
  END IF;

  UPDATE public.organization_members
  SET
    role = COALESCE(p_role, role),
    permissions = COALESCE(p_permissions, permissions),
    is_seller = COALESCE(p_is_seller, is_seller),
    active = COALESCE(p_active, active),
    assigned_branch_ids = COALESCE(p_assigned_branch_ids, assigned_branch_ids),
    assigned_register_ids = COALESCE(p_assigned_register_ids, assigned_register_ids)
  WHERE organization_id = p_org_id
    AND user_id = p_user_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_update_org_member_access(uuid, uuid, text, jsonb, boolean, boolean, uuid[], text[]) TO authenticated;

-- 4. Autenticación real en servidor para Portal del Cliente
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS portal_password_hash text,
  ADD COLUMN IF NOT EXISTS portal_setup_token text;

CREATE OR REPLACE FUNCTION public.rpc_get_client_portal_meta(p_portal_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust record;
  v_org record;
BEGIN
  SELECT c.id, c.organization_id, c.first_name, c.email,
         (c.portal_password_hash IS NOT NULL AND length(trim(c.portal_password_hash)) > 0) AS has_password
  INTO v_cust
  FROM public.customers c
  WHERE c.id = p_portal_token
  LIMIT 1;

  IF v_cust IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT o.id, o.name, o.slug, o.logo_url, o.phone, o.general_config, o.whatsapp_config
  INTO v_org
  FROM public.organizations o
  WHERE o.id = v_cust.organization_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'found', true,
    'requiresAuth', true,
    'hasPassword', v_cust.has_password,
    'organization', jsonb_build_object(
      'name', COALESCE(v_org.name, 'Mi Tienda'),
      'slug', v_org.slug,
      'logoUrl', v_org.logo_url,
      'phone', v_org.phone,
      'showPuntualBrand', COALESCE((v_org.general_config->>'showPuntualBrand')::boolean, true),
      'whatsappConfig', COALESCE(v_org.whatsapp_config, '{}'::jsonb)
    ),
    'customer', jsonb_build_object(
      'id', v_cust.id,
      'firstName', COALESCE(v_cust.first_name, 'Cliente'),
      'email', COALESCE(v_cust.email, ''),
      'hasPassword', v_cust.has_password
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_client_portal_meta(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_client_portal_setup_password(
  p_portal_token uuid,
  p_email text,
  p_password_hash text,
  p_setup_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust record;
BEGIN
  IF p_password_hash IS NULL OR length(trim(p_password_hash)) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Hash de contraseña inválido');
  END IF;

  SELECT id, email, portal_password_hash, portal_setup_token
  INTO v_cust
  FROM public.customers
  WHERE id = p_portal_token
  LIMIT 1;

  IF v_cust IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Cliente no encontrado');
  END IF;

  -- Solo permitir configurar si aún no tiene contraseña o si presenta un setup_token válido
  IF v_cust.portal_password_hash IS NOT NULL AND length(trim(v_cust.portal_password_hash)) > 0 THEN
    IF p_setup_token IS NULL OR v_cust.portal_setup_token IS NULL OR v_cust.portal_setup_token <> p_setup_token THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Esta cuenta ya tiene contraseña configurada. Inicia sesión o solicita restablecimiento.');
    END IF;
  END IF;

  UPDATE public.customers
  SET
    email = CASE WHEN COALESCE(trim(email), '') = '' AND COALESCE(trim(p_email), '') <> '' THEN lower(trim(p_email)) ELSE email END,
    portal_password_hash = p_password_hash,
    portal_setup_token = NULL
  WHERE id = v_cust.id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_client_portal_setup_password(uuid, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.rpc_client_portal_authenticate(
  p_portal_token uuid,
  p_email text,
  p_password_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust record;
  v_payload jsonb;
BEGIN
  SELECT id, email, portal_password_hash
  INTO v_cust
  FROM public.customers
  WHERE id = p_portal_token
  LIMIT 1;

  IF v_cust IS NULL THEN
    RETURN jsonb_build_object('found', false, 'authenticated', false, 'error', 'Portal no encontrado');
  END IF;

  IF v_cust.portal_password_hash IS NULL OR length(trim(v_cust.portal_password_hash)) = 0 THEN
    RETURN jsonb_build_object('found', true, 'authenticated', false, 'needsSetup', true, 'error', 'Debes configurar tu contraseña primero.');
  END IF;

  IF COALESCE(trim(v_cust.email), '') <> '' AND lower(trim(v_cust.email)) <> lower(trim(COALESCE(p_email, ''))) THEN
    RETURN jsonb_build_object('found', true, 'authenticated', false, 'error', 'El correo electrónico no coincide con esta cuenta.');
  END IF;

  IF v_cust.portal_password_hash <> p_password_hash THEN
    RETURN jsonb_build_object('found', true, 'authenticated', false, 'error', 'Contraseña incorrecta.');
  END IF;

  -- Autenticado: delegar a la carga completa de datos del portal
  SELECT public.rpc_get_client_portal(p_portal_token) INTO v_payload;
  RETURN COALESCE(v_payload, '{}'::jsonb) || jsonb_build_object('authenticated', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_client_portal_authenticate(uuid, text, text) TO anon, authenticated;

-- 5. Sellos CSD por sucursal en organizations
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS fiscal_csd_config jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 6. Notificaciones de pago del Portal en estado "pendiente_validacion" (NO descuentan deuda hasta aprobación)
CREATE TABLE IF NOT EXISTS public.portal_payment_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  proof_file_name text,
  proof_url text,
  status text NOT NULL DEFAULT 'pendiente_validacion' CHECK (status IN ('pendiente_validacion', 'aprobado', 'rechazado')),
  idempotency_key text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_portal_pay_notif_idempotency
  ON public.portal_payment_notifications (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.portal_payment_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portal_pay_notif_select" ON public.portal_payment_notifications;
CREATE POLICY "portal_pay_notif_select" ON public.portal_payment_notifications
  FOR SELECT TO authenticated
  USING (public.is_org_member(organization_id));

DROP POLICY IF EXISTS "portal_pay_notif_update" ON public.portal_payment_notifications;
CREATE POLICY "portal_pay_notif_update" ON public.portal_payment_notifications
  FOR UPDATE TO authenticated
  USING (public.is_org_admin(organization_id))
  WITH CHECK (public.is_org_admin(organization_id));

CREATE OR REPLACE FUNCTION public.rpc_notify_portal_payment(
  p_portal_token uuid,
  p_amount numeric,
  p_proof_file_name text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_proof_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cust record;
  v_notif_id uuid;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'El monto debe ser mayor a cero.');
  END IF;

  SELECT id, organization_id
  INTO v_cust
  FROM public.customers
  WHERE id = p_portal_token
  LIMIT 1;

  IF v_cust IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Cliente no encontrado.');
  END IF;

  -- Idempotencia
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_notif_id
    FROM public.portal_payment_notifications
    WHERE organization_id = v_cust.organization_id
      AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF v_notif_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'status', 'pendiente_validacion',
        'notificationId', v_notif_id,
        'appliedTotal', 0
      );
    END IF;
  END IF;

  INSERT INTO public.portal_payment_notifications (
    organization_id, customer_id, amount, proof_file_name, proof_url, status, idempotency_key
  ) VALUES (
    v_cust.organization_id, v_cust.id, round(p_amount, 2), p_proof_file_name, p_proof_url, 'pendiente_validacion', p_idempotency_key
  )
  RETURNING id INTO v_notif_id;

  -- No descuenta deuda todavía: espera aprobación del administrador en Cobranza / Conciliación
  RETURN jsonb_build_object(
    'ok', true,
    'status', 'pendiente_validacion',
    'notificationId', v_notif_id,
    'appliedTotal', 0
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_notify_portal_payment(uuid, numeric, text, text, text) TO anon, authenticated;

-- 7. Consulta pública segura de venta para autofacturación remota (/portal/venta/:saleId)
CREATE OR REPLACE FUNCTION public.rpc_get_public_sale_for_invoice(p_sale_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale record;
  v_org record;
BEGIN
  SELECT s.id, s.organization_id, s.number, s.folio, s.date, s.total, s.subtotal, s.discount,
         s.payment_method, s.customer_id, s.customer_name, s.invoice_id, s.items
  INTO v_sale
  FROM public.sales s
  WHERE s.id = p_sale_id
  LIMIT 1;

  IF v_sale IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT o.id, o.name, o.slug, o.logo_url, o.general_config
  INTO v_org
  FROM public.organizations o
  WHERE o.id = v_sale.organization_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'found', true,
    'organization', jsonb_build_object(
      'id', v_org.id,
      'name', COALESCE(v_org.name, 'Mi Tienda'),
      'slug', v_org.slug,
      'logoUrl', v_org.logo_url,
      'showPuntualBrand', COALESCE((v_org.general_config->>'showPuntualBrand')::boolean, true)
    ),
    'sale', jsonb_build_object(
      'id', v_sale.id,
      'number', v_sale.number,
      'folio', v_sale.folio,
      'date', v_sale.date,
      'subtotal', COALESCE(v_sale.subtotal, v_sale.total),
      'discount', COALESCE(v_sale.discount, 0),
      'total', v_sale.total,
      'paymentMethod', COALESCE(v_sale.payment_method, 'Efectivo'),
      'customerId', v_sale.customer_id,
      'customerName', v_sale.customer_name,
      'invoiceId', v_sale.invoice_id,
      'items', COALESCE(v_sale.items, '[]'::jsonb)
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_get_public_sale_for_invoice(uuid) TO anon, authenticated;
