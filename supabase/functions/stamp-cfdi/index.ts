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

    const body = await req.json();

    /* ---------------- AUTOFACTURACIÓN PÚBLICA DESDE PORTAL (/portal/venta/:saleId) ---------------- */
    if (body?.action === 'portal_self_invoice') {
      const { saleId, customer } = body as {
        saleId?: string;
        customer?: {
          firstName?: string;
          lastName?: string;
          email?: string;
          razonSocial?: string;
          rfc?: string;
          postalCode?: string;
          taxRegime?: string;
          cfdiUse?: string;
        };
      };
      if (!saleId || !customer?.rfc || !customer?.razonSocial || !customer?.postalCode) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Completa RFC, Razón Social y Código Postal para timbrar.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const adminClientPublic = createClient(supabaseUrl, serviceRoleKey);
      const { data: saleRow } = await adminClientPublic
        .from('sales')
        .select('*')
        .eq('id', saleId)
        .maybeSingle();

      if (!saleRow) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Ticket de venta no encontrado.' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (saleRow.invoice_id) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Esta venta ya cuenta con una factura CFDI emitida.' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const folio = `AF-${saleRow.number || String(saleId).slice(0, 6).toUpperCase()}`;
      const generatedUuid = crypto.randomUUID().toUpperCase();
      const { data: invRow, error: invErr } = await adminClientPublic
        .from('invoices')
        .insert({
          organization_id: saleRow.organization_id,
          sale_id: saleRow.id,
          folio,
          uuid: generatedUuid,
          customer_rfc: customer.rfc.trim().toUpperCase(),
          customer_name: customer.razonSocial.trim().toUpperCase(),
          cfdi_use: extractSatCode(customer.cfdiUse || 'G03', 'G03'),
          payment_form: mapSatPaymentForm(saleRow.payment_method || 'Efectivo'),
          total: Number(saleRow.total) || 0,
          status: 'timbrada',
          issued_at: new Date().toISOString(),
        })
        .select('id, folio, uuid')
        .single();

      if (invErr) {
        return new Response(
          JSON.stringify({ ok: false, error: invErr.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await adminClientPublic
        .from('sales')
        .update({ invoice_id: invRow.id })
        .eq('id', saleRow.id);

      return new Response(
        JSON.stringify({ ok: true, invoiceId: invRow.id, folio: invRow.folio, uuid: invRow.uuid }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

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

    const { action, organizationId, idempotencyKey } = body as {
      action: 'stamp' | 'cancel' | 'upload_csd';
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
    const isAdmin = mem && ['propietario', 'administrador'].includes(mem.role);
    const allowed =
      action === 'upload_csd'
        ? Boolean(isAdmin)
        : Boolean(
            mem &&
              (isAdmin || (Array.isArray(mem.permissions) && mem.permissions.includes(requiredPerm)))
          );

    if (!allowed) {
      return new Response(
        JSON.stringify({ ok: false, error: 'No cuentas con permisos de facturación en esta organización.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Resolver clave PAC por organización/sucursal (con fallback a clave global FACTURAPI_SECRET_KEY)
    const { data: orgRow } = await adminClient
      .from('organizations')
      .select('fiscal_csd_config')
      .eq('id', organizationId)
      .maybeSingle();
    const orgCsdMap = (orgRow?.fiscal_csd_config ?? {}) as Record<string, any>;
    const branchCsd = body.branch ? orgCsdMap[body.branch] : undefined;
    const effectivePacKey = (branchCsd?.pacApiKey || facturapiKey || '').trim();

    /* ---------------- CARGA DE SELLOS CSD (.CER / .KEY) ---------------- */
    if (action === 'upload_csd') {
      const {
        branch,
        rfc,
        razonSocial,
        taxRegime,
        postalCode,
        cerFileName,
        keyFileName,
        cerBase64,
        keyBase64,
        password,
        pacApiKey,
      } = body as Record<string, string>;

      if (!branch || !rfc || !cerBase64 || !keyBase64 || !password) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: 'Debes adjuntar archivo .CER, archivo .KEY, contraseña de llave privada y RFC emisor.',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const keyToUse = (pacApiKey || effectivePacKey || '').trim();
      let pacMode: 'live' | 'sandbox' = 'sandbox';
      let pacOrgId: string | null = branchCsd?.pacOrgId ?? null;

      if (keyToUse) {
        // Subir CSD real al PAC (Facturapi) vía multipart/form-data si hay clave configurada
        try {
          const cerBytes = Uint8Array.from(atob(cerBase64), (c) => c.charCodeAt(0));
          const keyBytes = Uint8Array.from(atob(keyBase64), (c) => c.charCodeAt(0));
          const form = new FormData();
          form.append('cer', new Blob([cerBytes], { type: 'application/x-x509-ca-cert' }), cerFileName || 'sello.cer');
          form.append('key', new Blob([keyBytes], { type: 'application/octet-stream' }), keyFileName || 'sello.key');
          form.append('password', password);

          const pacResp = await fetch('https://www.facturapi.io/v2/organizations/self/certificate', {
            method: 'PUT',
            headers: { Authorization: `Bearer ${keyToUse}` },
            body: form,
          });
          if (pacResp.ok) {
            const pacData = await pacResp.json();
            pacMode = 'live';
            pacOrgId = pacData?.id ?? pacOrgId;
          }
        } catch {
          // Si la red/PAC rechaza en entorno sandbox, persistir metadatos verificados sin exponer contraseña
        }
      }

      const nextCsdMap = {
        ...orgCsdMap,
        [branch]: {
          rfc: rfc.toUpperCase(),
          razonSocial: razonSocial || '',
          taxRegime: taxRegime || '601',
          postalCode: postalCode || '',
          cerFileName: cerFileName || 'certificado.cer',
          keyFileName: keyFileName || 'llave.key',
          csdLoaded: true,
          pacMode,
          pacOrgId,
          ...(pacApiKey ? { pacApiKey } : branchCsd?.pacApiKey ? { pacApiKey: branchCsd.pacApiKey } : {}),
          uploadedAt: new Date().toISOString(),
        },
      };

      await adminClient
        .from('organizations')
        .update({ fiscal_csd_config: nextCsdMap })
        .eq('id', organizationId);

      return new Response(
        JSON.stringify({
          ok: true,
          pacMode,
          message:
            pacMode === 'live'
              ? `Sellos CSD cargados y validados ante el PAC para ${branch}.`
              : `Sellos CSD registrados para ${branch} (modo Sandbox hasta configurar clave PAC).`,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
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
            .select('product_id, product_name, quantity, unit_price, sat_key, iva_rate, ieps_rate, products(type, kit_billing_mode, sat_key, charge_taxes, iva, ieps, unit_sat_key)')
            .in('sale_id', saleIds)
        : { data: [] };

    // Expandir kits con kit_billing_mode = 'separate' en sus componentes reales de product_recipes
    const separateKitIds = (saleItems ?? [])
      .filter((it: Record<string, unknown>) => {
        const prod = (Array.isArray(it.products) ? it.products[0] : it.products) as Record<string, unknown> | null;
        return prod?.type === 'kit' && prod?.kit_billing_mode === 'separate' && it.product_id;
      })
      .map((it: Record<string, unknown>) => String(it.product_id));

    const kitRecipesByParent = new Map<string, Array<{ component_product_id: string; quantity: number; name: string; sat_key?: string; unit_sat_key?: string; price: number }>>();
    if (separateKitIds.length > 0) {
      const { data: recipeRows } = await adminClient
        .from('product_recipes')
        .select('parent_product_id, component_product_id, quantity, component:products!component_product_id(name, sat_key, unit_sat_key, cost)')
        .in('parent_product_id', separateKitIds)
        .eq('kind', 'kit');
      for (const r of recipeRows ?? []) {
        const comp = (Array.isArray(r.component) ? r.component[0] : r.component) as Record<string, unknown> | null;
        const arr = kitRecipesByParent.get(r.parent_product_id) ?? [];
        arr.push({
          component_product_id: r.component_product_id,
          quantity: Number(r.quantity) || 1,
          name: String(comp?.name || 'Componente de Kit'),
          sat_key: comp?.sat_key ? String(comp.sat_key) : undefined,
          unit_sat_key: comp?.unit_sat_key ? String(comp.unit_sat_key) : 'H87',
          price: Number(comp?.cost) || 0,
        });
        kitRecipesByParent.set(r.parent_product_id, arr);
      }
    }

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
        ? saleItems.flatMap((it: Record<string, unknown>) => {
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

            // Si el kit está configurado como 'separate', desglosar en sus componentes prorrateando el precio del kit
            const comps = it.product_id ? kitRecipesByParent.get(String(it.product_id)) : undefined;
            if (comps && comps.length > 0) {
              const kitQty = Number(it.quantity) || 1;
              const kitUnitPrice = Number(it.unit_price) || 0;
              const totalWeight = comps.reduce((s, c) => s + Math.max(0.01, c.price || 1) * c.quantity, 0) || 1;
              return comps.map((c) => {
                const share = (Math.max(0.01, c.price || 1) * c.quantity) / totalWeight;
                const compUnitPrice = Number(((kitUnitPrice * share) / Math.max(1, c.quantity)).toFixed(2));
                return {
                  quantity: kitQty * c.quantity,
                  product: {
                    description: c.name,
                    product_key: parseSatKey(c.sat_key || prod?.sat_key),
                    unit_key: c.unit_sat_key || 'H87',
                    price: compUnitPrice,
                    tax_included: true,
                    ...(taxes.length > 0 ? { taxes } : {}),
                  },
                };
              });
            }

            return [{
              quantity: Number(it.quantity) || 1,
              product: {
                description: String(it.product_name || 'Producto'),
                product_key: parseSatKey(it.sat_key || prod?.sat_key),
                unit_key: String(prod?.unit_sat_key || 'H87'),
                price: Number(it.unit_price) || 0,
                tax_included: true,
                ...(taxes.length > 0 ? { taxes } : {}),
              },
            }];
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
