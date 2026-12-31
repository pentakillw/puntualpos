// @ts-nocheck — Archivo ejecutado por Deno en Supabase Edge Functions
// Supabase Edge Function: invite-member
// Invita empleados reales a una organización multi-tenant usando Service Role.
// Despliegue: supabase functions deploy invite-member

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface InviteMemberPayload {
  organizationId: string;
  email: string;
  firstName: string;
  lastName?: string;
  phone?: string;
  role: 'administrador' | 'limitado';
  permissions?: string[];
  isSeller?: boolean;
  redirectTo?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Faltan variables de entorno de Supabase en Edge Function.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Token de autenticación requerido.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Verificar identidad del usuario que solicita la invitación
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Sesión inválida o expirada.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = (await req.json()) as InviteMemberPayload;
    const cleanEmail = (body.email || '').trim().toLowerCase();
    if (!body.organizationId || !cleanEmail || !body.firstName?.trim()) {
      return new Response(
        JSON.stringify({ ok: false, error: 'organizationId, email y firstName son obligatorios.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 2. Validar que el solicitante sea propietario o administrador activo de ESA organización
    const { data: callerMem } = await adminClient
      .from('organization_members')
      .select('role, active')
      .eq('organization_id', body.organizationId)
      .eq('user_id', userData.user.id)
      .eq('active', true)
      .maybeSingle();

    if (!callerMem || !['propietario', 'administrador'].includes(callerMem.role)) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Solo propietarios o administradores pueden invitar miembros.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Buscar si el usuario ya existe en profiles o invitarlo por correo vía Auth Admin
    let targetUserId: string | null = null;
    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingProfile?.id) {
      targetUserId = existingProfile.id;
    } else {
      const { data: invited, error: inviteErr } = await adminClient.auth.admin.inviteUserByEmail(cleanEmail, {
        data: {
          first_name: body.firstName.trim(),
          last_name: (body.lastName || '').trim(),
          invited_to_org_id: body.organizationId,
        },
        redirectTo: body.redirectTo || undefined,
      });

      if (inviteErr || !invited?.user?.id) {
        return new Response(
          JSON.stringify({ ok: false, error: inviteErr?.message || 'No se pudo enviar la invitación.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      targetUserId = invited.user.id;
    }

    // 4. Asegurar perfil y membresía en la organización
    await adminClient.from('profiles').upsert(
      {
        id: targetUserId,
        email: cleanEmail,
        first_name: body.firstName.trim(),
        last_name: (body.lastName || '').trim(),
        phone: (body.phone || '').trim(),
      },
      { onConflict: 'id' }
    );

    const safeRole = body.role === 'administrador' ? 'administrador' : 'limitado';
    const { error: memErr } = await adminClient.from('organization_members').upsert(
      {
        organization_id: body.organizationId,
        user_id: targetUserId,
        role: safeRole,
        permissions: Array.isArray(body.permissions) ? body.permissions : [],
        is_seller: Boolean(body.isSeller),
        active: true,
      },
      { onConflict: 'organization_id,user_id' }
    );

    if (memErr) {
      return new Response(
        JSON.stringify({ ok: false, error: memErr.message }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ ok: true, userId: targetUserId, invited: !existingProfile?.id }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error interno' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
