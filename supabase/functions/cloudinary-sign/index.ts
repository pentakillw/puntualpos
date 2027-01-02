// @ts-nocheck — Archivo ejecutado por Deno en Supabase Edge Functions
// Supabase Edge Function: cloudinary-sign
// Genera firmas seguras SHA-1 para subir imágenes a Cloudinary en PuntualPOS_Catalog y PuntualPOS_Public
// Secrets requeridos en Supabase: CLOUDINARY_CLOUD_NAME (dfwcxlhk), CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function sha1Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const cloudName = (Deno.env.get('CLOUDINARY_CLOUD_NAME') || 'dfwcxlhk').trim();
    const apiKey = (Deno.env.get('CLOUDINARY_API_KEY') || '').trim();
    const apiSecret = (Deno.env.get('CLOUDINARY_API_SECRET') || '').trim();

    if (!apiKey || !apiSecret) {
      return new Response(
        JSON.stringify({ ok: false, error: 'CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET no configurados.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { folder?: string };
    const requestedFolder = (body.folder || 'PuntualPOS_Public').trim();

    // Restringir estrictamente a las 2 carpetas autorizadas de PuntualPOS
    const allowed =
      requestedFolder === 'PuntualPOS_Catalog' ||
      requestedFolder.startsWith('PuntualPOS_Catalog/') ||
      requestedFolder === 'PuntualPOS_Public' ||
      requestedFolder.startsWith('PuntualPOS_Public/');

    const folder = allowed ? requestedFolder : 'PuntualPOS_Public';
    const timestamp = Math.floor(Date.now() / 1000);
    const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = await sha1Hex(toSign);

    return new Response(
      JSON.stringify({
        ok: true,
        cloudName,
        apiKey,
        timestamp,
        folder,
        signature,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Error generando firma Cloudinary.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
