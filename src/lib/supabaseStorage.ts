import { supabase } from './supabase';
import { isUuid, newUuid } from './supabaseSync';

const PUBLIC_BUCKET = 'public-assets';
const PRIVATE_BUCKET = 'private-documents';
const MAX_PUBLIC_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PRIVATE_BYTES = 10 * 1024 * 1024; // 10 MB

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
    reader.readAsDataURL(file);
  });
}

/**
 * Sube una imagen (logo de tienda o foto de producto) al bucket público aislado por organización.
 * Si Supabase Storage aún no está configurado, cae de forma segura a Data URL local.
 */
export async function uploadPublicAsset(
  orgId: string | null | undefined,
  folder: 'products' | 'logos' | 'categories',
  file: File
): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (file.size > MAX_PUBLIC_BYTES) {
    return { ok: false, error: 'La imagen supera el límite de 5 MB.' };
  }

  if (!supabase || !isUuid(orgId)) {
    const dataUrl = await readAsDataUrl(file);
    return { ok: true, url: dataUrl };
  }

  const ext = sanitizeFilename(file.name).split('.').pop() || 'png';
  const path = `${orgId}/${folder}/${newUuid()}.${ext}`;

  const { error } = await supabase.storage.from(PUBLIC_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'image/png',
  });

  if (error) {
    console.warn('[PuntualPOS] Storage público no disponible, usando fallback local:', error.message);
    const dataUrl = await readAsDataUrl(file);
    return { ok: true, url: dataUrl };
  }

  const { data } = supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(path);
  return { ok: true, url: data.publicUrl };
}

/**
 * Sube un documento privado (XML/PDF de compra, comprobante de pago o sello CSD)
 * aislado estrictamente en la carpeta del tenant.
 */
export async function uploadPrivateDocument(
  orgId: string | null | undefined,
  folder: 'purchases' | 'proofs' | 'csd' | 'invoices',
  file: File
): Promise<{ ok: boolean; path?: string; error?: string }> {
  if (file.size > MAX_PRIVATE_BYTES) {
    return { ok: false, error: 'El documento supera el límite de 10 MB.' };
  }

  if (!supabase || !isUuid(orgId)) {
    return { ok: true, path: file.name };
  }

  const safeName = sanitizeFilename(file.name);
  const path = `${orgId}/${folder}/${newUuid()}-${safeName}`;

  const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type || 'application/octet-stream',
  });

  if (error) {
    console.error('[PuntualPOS] Error subiendo documento privado:', error);
    return { ok: false, error: error.message };
  }

  return { ok: true, path };
}

/**
 * Genera una URL firmada temporal (1 hora) para descargar un documento privado del tenant.
 */
export async function getSignedDocumentUrl(path: string, expiresInSeconds = 3600): Promise<string | null> {
  if (!supabase || !path) return null;
  const { data, error } = await supabase.storage.from(PRIVATE_BUCKET).createSignedUrl(path, expiresInSeconds);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}
