// @ts-nocheck — Archivo ejecutado por Deno en Supabase Edge Functions
// Supabase Edge Function: stamp-cfdi
// Timbrado y cancelación CFDI 4.0 real vía PAC (Facturapi) con idempotencia y fallback Sandbox.
// Secrets requeridos en producción: FACTURAPI_SECRET_KEY (sk_live_... o sk_test_...)
// Despliegue: supabase functions deploy stamp-cfdi

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function mapSatPaymentForm(method: string): string {
  const m = (method || '').toLowerCase();
  if (m.includes('efectivo')) return '01';
  if (m.includes('cheque')) return '02';
  if (m.includes('transfer') || m.includes('spei')) return '03';
  if (m.includes('crédito') && m.includes('tarjeta')) return '04';
  if (m.includes('débito') || m.includes('debito')) return '28';
  if (m.includes('monedero')) return '05';
  if (m.includes('crédito')) return '99';
  return '01';
}

function extractSatCode(label: string, fallback: string): string {
  const match = (label || '').trim().match(/^([A-Z0-9]{2,8})\b/i);
  return match ? match[1].toUpperCase() : fallback;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const facturapiKey = Deno.env.get('FACTURAPI_SECRET_KEY') ?? '';

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Token de autenticación requerido.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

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

    const body = await req.json();
    const { action, organizationId, idempotencyKey } = body as {
      action: 'stamp' | 'cancel';
      organizationId: string;
      idempotencyKey?: string;
    };

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // Verificar pertenencia y permisos en organization_members
    const { data: mem } = await adminClient
      .from('organization_members')
      .select('role, permissions, active')
      .eq('organization_id', organizationId)
      .eq('user_id', userData.user.id)
      .eq('active', true)
      .maybeSingle();

    const requiredPerm = action === 'cancel' ? 'facturas.cancelar' : 'facturas.facturar';
    const allowed =
      mem &&
      (['propietario', 'administrador'].includes(mem.role) ||
        (Array.isArray(mem.permissions) && mem.permissions.includes(requiredPerm)));

    if (!allowed) {
      return new Response(
        JSON.stringify({ ok: false, error: 'No cuentas con permisos de facturación en esta organización.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    /* ---------------- CANCELACIÓN CFDI ---------------- */
    if (action === 'cancel') {
      const { invoiceId, motive = '02' } = body as { invoiceId: string; motive?: string };
      const { data: inv } = await adminClient
        .from('invoices')
        .select('*')
        .eq('id', invoiceId)
        .eq('organization_id', organizationId)
        .maybeSingle();

      if (!inv) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Factura no encontrada.' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Si hay llave de PAC real y la factura fue timbrada en Facturapi, cancelar en el SAT
      if (facturapiKey && inv.xml_url?.includes('facturapi.io')) {
        const pacIdMatch = inv.xml_url.match(/invoices\/([^/]+)\/xml/);
        if (pacIdMatch?.[1]) {
          const cancelRes = await fetch(
            `https://www.facturapi.io/v2/invoices/${pacIdMatch[1]}?motive=${encodeURIComponent(motive)}`,
            {
              method: 'DELETE',
              headers: {
                Authorization: `Basic ${btoa(`${facturapiKey}:`)}`,
              },
            }
          );
          if (!cancelRes.ok) {
            const errJson = await cancelRes.json().catch(() => ({}));
            return new Response(
              JSON.stringify({ ok: false, error: errJson.message || 'El PAC rechazó la cancelación CFDI.' }),
              { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }
      }

      await adminClient
        .from('invoices')
        .update({ status: 'Cancelada' })
        .eq('id', invoiceId)
        .eq('organization_id', organizationId);

      await adminClient
        .from('sales')
        .update({ invoice_id: null })
        .eq('invoice_id', invoiceId)
        .eq('organization_id', organizationId);

      return new Response(
        JSON.stringify({ ok: true, status: 'Cancelada' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    /* ---------------- TIMBRADO CFDI 4.0 ---------------- */
    const {
      branchId,
      customerId,
      customerName,
      customerRfc,
      type = 'Individual',
      saleIds = [],
      cfdiUse = 'S01 - Sin efectos fiscales',
      paymentMethod = 'Efectivo',
      total = 0,
      footerNote,
      periodLabel,
      invoiceId,
    } = body;

    // 1. Si aún no hay FACTURAPI_SECRET_KEY, timbrar en modo Sandbox/Prueba usando la RPC atómica
    if (!facturapiKey) {
      const { data: rpcData, error: rpcErr } = await userClient.rpc('rpc_emit_invoice', {
        p_org_id: organizationId,
        p_branch_id: branchId,
        p_customer_id: customerId || null,
        p_customer_name: customerName || 'Público en General',
        p_customer_rfc: customerRfc || 'XAXX010101000',
        p_type: type,
        p_sale_ids: saleIds,
        p_cfdi_use: cfdiUse,
        p_payment_method: paymentMethod,
        p_status: 'Factura de Prueba',
        p_total: total,
        p_footer_note: footerNote ?? null,
        p_period_label: periodLabel ?? null,
        p_idempotency_key: idempotencyKey ?? null,
        p_invoice_id: invoiceId ?? null,
      });

      if (rpcErr) {
        return new Response(
          JSON.stringify({ ok: false, error: rpcErr.message }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ ok: true, mode: 'sandbox', data: rpcData }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Modo PAC Real (Facturapi CFDI 4.0) usando clave SAT e impuestos reales por partida/producto
    const { data: saleItems } =
      Array.isArray(saleIds) && saleIds.length > 0
        ? await adminClient
            .from('sale_items')
            .select('product_id, product_name, quantity, unit_price, sat_key, iva_rate, ieps_rate, products(sat_key, charge_taxes, iva, ieps, unit_sat_key)')
            .in('sale_id', saleIds)
        : { data: [] };

    const { data: customerRow } = customerId
      ? await adminClient.from('customers').select('billing, email').eq('id', customerId).maybeSingle()
      : { data: null };

    const parseSatKey = (raw: unknown): string => {
      const match = String(raw || '').match(/\d{8}/);
      return match ? match[0] : '01010101';
    };

    const billing = (customerRow?.billing ?? {}) as Record<string, string>;
    const pacItems =
      saleItems && saleItems.length > 0
        ? saleItems.map((it: Record<string, unknown>) => {
            const prod = (Array.isArray(it.products) ? it.products[0] : it.products) as Record<string, unknown> | null;
            const chargeTaxes = prod ? prod.charge_taxes !== false : true;
            const ivaRaw = it.iva_rate != null && Number(it.iva_rate) > 0
              ? Number(it.iva_rate)
              : prod?.iva === '8'
                ? 0.08
                : prod?.iva === '0' || prod?.iva === 'exento'
                  ? 0
                  : 0.16;
            const iepsRaw = it.ieps_rate != null && Number(it.ieps_rate) > 0
              ? Number(it.ieps_rate)
              : prod?.ieps && prod.ieps !== 'none'
                ? Number(prod.ieps) / 100
                : 0;

            const taxes: Array<Record<string, unknown>> = [];
            if (chargeTaxes) {
              if (prod?.iva === 'exento') {
                taxes.push({ type: 'IVA', factor: 'Exento' });
              } else {
                taxes.push({ type: 'IVA', rate: ivaRaw });
              }
              if (iepsRaw > 0) {
                taxes.push({ type: 'IEPS', rate: iepsRaw });
              }
            }

            return {
              quantity: Number(it.quantity) || 1,
              product: {
                description: String(it.product_name || 'Producto'),
                product_key: parseSatKey(it.sat_key || prod?.sat_key),
                unit_key: String(prod?.unit_sat_key || 'H87'),
                price: Number(it.unit_price) || 0,
                tax_included: true,
                ...(taxes.length > 0 ? { taxes } : {}),
              },
            };
          })
        : [
            {
              quantity: 1,
              product: {
                description: type === 'Global' ? `Factura Global ${periodLabel || ''}`.trim() : 'Venta de mercancía',
                product_key: '01010101',
                unit_key: 'H87',
                price: Number(total) || 0,
                tax_included: true,
              },
            },
          ];

    // Evitar doble timbrado real en SAT si alguna venta ya tiene invoice_id
    if (Array.isArray(saleIds) && saleIds.length > 0) {
      const { data: alreadyInvoiced } = await adminClient
        .from('sales')
        .select('id, number, invoice_id')
        .eq('organization_id', organizationId)
        .in('id', saleIds)
        .not('invoice_id', 'is', null);
      if (alreadyInvoiced && alreadyInvoiced.length > 0) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: `INVOICE_ALREADY_EXISTS: La venta #${alreadyInvoiced[0].number} ya cuenta con una factura activa.`,
          }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
    }

    const nowDate = new Date();
    const pacPayload: Record<string, unknown> = {
      customer: {
        legal_name: billing.razonSocial || customerName || 'PUBLICO EN GENERAL',
        tax_id: (billing.rfc || customerRfc || 'XAXX010101000').toUpperCase(),
        tax_system: extractSatCode(billing.taxRegime || '616', '616'),
        email: customerRow?.email || undefined,
        address: {
          zip: billing.postalCode || '06600',
        },
      },
      items: pacItems,
      use: extractSatCode(cfdiUse, 'S01'),
      payment_form: mapSatPaymentForm(paymentMethod),
      payment_method: paymentMethod.toLowerCase().includes('crédito') ? 'PPD' : 'PUE',
    };

    // Nodo obligatorio CFDI 4.0 para Factura Global
    if (type === 'Global') {
      pacPayload.global = {
        periodicity: 'month',
        months: String(nowDate.getMonth() + 1).padStart(2, '0'),
        year: nowDate.getFullYear(),
      };
    }

    const pacRes = await fetch('https://www.facturapi.io/v2/invoices', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${facturapiKey}:`)}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(pacPayload),
    });

    const pacJson = await pacRes.json().catch(() => ({}));
    if (!pacRes.ok) {
      return new Response(
        JSON.stringify({ ok: false, error: pacJson.message || 'El PAC rechazó el timbrado CFDI 4.0.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const realUuid = pacJson.uuid || crypto.randomUUID().toUpperCase();
    const realFolio = pacJson.folio_number ? `F${pacJson.folio_number}` : `F${Date.now().toString().slice(-5)}`;
    const xmlUrl = `https://www.facturapi.io/v2/invoices/${pacJson.id}/xml`;
    const pdfUrl = `https://www.facturapi.io/v2/invoices/${pacJson.id}/pdf`;

    const { data: savedInv, error: invErr } = await adminClient
      .from('invoices')
      .insert({
        id: invoiceId || crypto.randomUUID(),
        organization_id: organizationId,
        branch_id: branchId,
        customer_id: customerId || null,
        folio: realFolio,
        uuid_sat: realUuid,
        customer_name: customerName || 'Público en General',
        customer_rfc: (customerRfc || 'XAXX010101000').toUpperCase(),
        type,
        sale_ids: saleIds,
        cfdi_use: cfdiUse,
        payment_method: paymentMethod,
        status: 'Timbrada',
        total,
        footer_note: footerNote ?? null,
        period_label: periodLabel ?? null,
        xml_url: xmlUrl,
        pdf_url: pdfUrl,
      })
      .select('id')
      .single();

    if (invErr || !savedInv?.id) {
      return new Response(
        JSON.stringify({ ok: false, error: invErr?.message || 'Timbrada en PAC pero falló registro local.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (Array.isArray(saleIds) && saleIds.length > 0) {
      await adminClient
        .from('sales')
        .update({ invoice_id: savedInv.id })
        .eq('organization_id', organizationId)
        .in('id', saleIds);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        mode: 'pac_live',
        data: { invoiceId: savedInv.id, folio: realFolio, uuid: realUuid, xmlUrl, pdfUrl },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error interno de timbrado' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
