import { supabase } from './supabase';
import { isUuid, newUuid } from './supabaseSync';

const PUBLIC_BUCKET = 'public-assets';
const PRIVATE_BUCKET = 'private-documents';
const MAX_PUBLIC_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PRIVATE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const COMPRESS_THRESHOLD_BYTES = 350 * 1024; // 350 KB
const MAX_IMAGE_DIMENSION = 1200;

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
 * Comprime y redimensiona imágenes pesadas en el navegador (máx 1200px, WebP/JPEG)
 * para acelerar la subida a Supabase Storage y la carga en POS / Tienda en Línea.
 */
async function compressImageIfNeeded(file: File): Promise<{ blob: Blob; contentType: string; ext: string }> {
  const defaultExt = file.type === 'image/webp' ? 'webp' : file.type === 'image/jpeg' ? 'jpg' : 'png';
  if (typeof window === 'undefined' || file.size <= COMPRESS_THRESHOLD_BYTES) {
    return { blob: file, contentType: file.type || 'image/png', ext: defaultExt };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const targetW = Math.max(1, Math.round(bitmap.width * scale));
    const targetH = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { blob: file, contentType: file.type || 'image/png', ext: defaultExt };
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const outType = 'image/webp';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outType, 0.82));
    if (blob && blob.size > 0 && blob.size < file.size) {
      return { blob, contentType: outType, ext: 'webp' };
    }
  } catch {
    // Fallback al archivo original si el navegador no soporta createImageBitmap/webp
  }

  return { blob: file, contentType: file.type || 'image/png', ext: defaultExt };
}

/**
 * Sube una imagen (logo de tienda o foto de producto) al bucket público aislado por organización.
 * Valida MIME (solo PNG/JPG/WebP), comprime imágenes pesadas y NO guarda Base64 en Postgres
 * cuando Supabase está activo (devuelve error explícito si falla Storage).
 */
export async function uploadPublicAsset(
  orgId: string | null | undefined,
  folder: 'products' | 'logos' | 'categories',
  file: File
): Promise<{ ok: boolean; url?: string; error?: string }> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return { ok: false, error: 'Formato no permitido. Usa únicamente PNG, JPG o WebP.' };
  }

  if (file.size > MAX_PUBLIC_BYTES) {
    return { ok: false, error: 'La imagen supera el límite de 5 MB.' };
  }

  const { blob, contentType, ext } = await compressImageIfNeeded(file);

  // Solo en modo demo local (sin Supabase configurado) se permite Data URL en memoria
  if (!supabase || !isUuid(orgId)) {
    const compressedFile = new File([blob], `asset.${ext}`, { type: contentType });
    const dataUrl = await readAsDataUrl(compressedFile);
    return { ok: true, url: dataUrl };
  }

  const path = `${orgId}/${folder}/${newUuid()}.${ext}`;

  const { error } = await supabase.storage.from(PUBLIC_BUCKET).upload(path, blob, {
    cacheControl: '3600',
    upsert: false,
    contentType,
  });

  if (error) {
    console.error('[PuntualPOS] Error subiendo imagen a Storage público:', error.message);
    return {
      ok: false,
      error: `No se pudo subir la imagen a Supabase Storage (${error.message}). Verifica tu conexión y el bucket public-assets.`,
    };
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
