import { supabase } from './supabase';
import { isUuid } from './supabaseSync';

export const CLOUDINARY_CLOUD_NAME =
  (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined)?.trim() || 'dfwcxlhk';

export const CLOUDINARY_UPLOAD_PRESET =
  (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined)?.trim() || '';

export const CLOUDINARY_FOLDERS = {
  catalog: 'PuntualPOS_Catalog',
  public: 'PuntualPOS_Public',
} as const;

export type AssetKind = 'products' | 'categories' | 'logos' | 'system' | 'proofs';

/**
 * Resuelve la carpeta exacta en Cloudinary según el tipo de activo:
 * - Productos / Categorías -> PuntualPOS_Catalog (subcarpeta por negocio si aplica)
 * - Logos / Sistema / Comprobantes -> PuntualPOS_Public
 */
export function resolveCloudinaryFolder(kind: AssetKind, orgId?: string | null): string {
  const isCatalog = kind === 'products' || kind === 'categories';
  const root = isCatalog ? CLOUDINARY_FOLDERS.catalog : CLOUDINARY_FOLDERS.public;
  if (isCatalog && orgId && isUuid(orgId)) {
    return `${root}/${orgId}`;
  }
  return root;
}

/**
 * Inyecta f_auto,q_auto en URLs de Cloudinary para entrega óptima (WebP/AVIF automático).
 */
export function optimizeCloudinaryUrl(url: string): string {
  if (!url || !url.includes('res.cloudinary.com') || url.includes('/f_auto,q_auto/')) {
    return url;
  }
  return url.replace('/upload/', '/upload/f_auto,q_auto/');
}

/**
 * Construye una URL pública de Cloudinary para imágenes del sistema alojadas en PuntualPOS_Public.
 */
export function getCloudinaryPublicUrl(publicPath: string): string {
  const clean = publicPath.replace(/^\/+/, '');
  return `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto/${CLOUDINARY_FOLDERS.public}/${clean}`;
}

export async function uploadToCloudinary(params: {
  file: Blob;
  filename: string;
  kind: AssetKind;
  orgId?: string | null;
}): Promise<{ ok: boolean; url?: string; publicId?: string; skipped?: boolean; error?: string }> {
  const folder = resolveCloudinaryFolder(params.kind, params.orgId);

  // 1. Intentar subida firmada vía Edge Function (cuando CLOUDINARY_API_KEY/SECRET están en Supabase)
  if (supabase) {
    try {
      const { data: sig, error: sigErr } = await supabase.functions.invoke('cloudinary-sign', {
        body: { folder },
      });
      if (!sigErr && sig?.ok && sig.signature && sig.apiKey && sig.timestamp) {
        const cloudName = sig.cloudName || CLOUDINARY_CLOUD_NAME;
        const form = new FormData();
        form.append('file', params.file, params.filename);
        form.append('api_key', sig.apiKey);
        form.append('timestamp', String(sig.timestamp));
        form.append('signature', sig.signature);
        form.append('folder', sig.folder || folder);

        const resp = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
          method: 'POST',
          body: form,
        });
        const json = (await resp.json()) as { secure_url?: string; public_id?: string; error?: { message?: string } };
        if (resp.ok && json.secure_url) {
          return {
            ok: true,
            url: optimizeCloudinaryUrl(json.secure_url),
            publicId: json.public_id,
          };
        }
        return { ok: false, error: json.error?.message || 'Error al subir a Cloudinary (firmado).' };
      }
    } catch {
      // Continuar a preset sin firma si la Edge Function no está desplegada
    }
  }

  // 2. Subida directa con Unsigned Upload Preset (VITE_CLOUDINARY_UPLOAD_PRESET)
  if (!CLOUDINARY_UPLOAD_PRESET) {
    return { ok: false, skipped: true, error: 'Cloudinary preset no configurado todavía.' };
  }

  try {
    const form = new FormData();
    form.append('file', params.file, params.filename);
    form.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    form.append('folder', folder);

    const resp = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`, {
      method: 'POST',
      body: form,
    });
    const json = (await resp.json()) as { secure_url?: string; public_id?: string; error?: { message?: string } };
    if (resp.ok && json.secure_url) {
      return {
        ok: true,
        url: optimizeCloudinaryUrl(json.secure_url),
        publicId: json.public_id,
      };
    }
    return { ok: false, error: json.error?.message || 'Error subiendo imagen a Cloudinary.' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Error de red con Cloudinary.' };
  }
}
