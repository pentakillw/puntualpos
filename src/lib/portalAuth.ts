import { newUuid } from './supabaseSync';

export interface StoredPortalCreds {
  customerId: string;
  email: string;
  passwordHash?: string;
  setupToken?: string;
  inviteSentAt?: string;
  updatedAt: string;
}

const CREDS_PREFIX = 'puntual_portal_creds_v1_';
const SESSION_PREFIX = 'puntual_portal_session_v1_';

export async function hashPortalPassword(password: string, salt: string): Promise<string> {
  const input = `${salt.toLowerCase()}::${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback determinista si WebCrypto no está disponible
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fb_${(h >>> 0).toString(16)}`;
}

export function loadLocalPortalCreds(customerId: string): StoredPortalCreds | null {
  try {
    const raw = localStorage.getItem(`${CREDS_PREFIX}${customerId}`);
    if (!raw) return null;
    return JSON.parse(raw) as StoredPortalCreds;
  } catch {
    return null;
  }
}

export function saveLocalPortalCreds(creds: StoredPortalCreds): void {
  try {
    localStorage.setItem(`${CREDS_PREFIX}${creds.customerId}`, JSON.stringify(creds));
  } catch {
    // ignore storage quota
  }
}

export function generatePortalSetupToken(): string {
  return newUuid().replace(/-/g, '').slice(0, 24);
}

export function buildPortalSetupUrl(customerId: string, token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/portal/${customerId}?setup=${encodeURIComponent(token)}`;
}

export function buildPortalInviteMailto(params: {
  email: string;
  customerName: string;
  businessName: string;
  setupUrl: string;
}): string {
  const subject = encodeURIComponent(`Configura tu acceso al Portal de Clientes — ${params.businessName}`);
  const body = encodeURIComponent(
    `Hola ${params.customerName},\n\n` +
      `Te damos la bienvenida al Portal de Clientes de ${params.businessName}.\n\n` +
      `Desde tu portal privado podrás consultar tus compras, pedidos en tiempo real, estado de cuenta y descargar tus facturas.\n\n` +
      `Para configurar tu contraseña personal y activar tu acceso, abre este enlace:\n${params.setupUrl}\n\n` +
      `Si no solicitaste este acceso, puedes ignorar este correo.\n\n` +
      `Saludos,\n${params.businessName}`
  );
  return `mailto:${encodeURIComponent(params.email)}?subject=${subject}&body=${body}`;
}

export function isPortalSessionAuthenticated(customerId: string): boolean {
  try {
    return Boolean(sessionStorage.getItem(`${SESSION_PREFIX}${customerId}`));
  } catch {
    return false;
  }
}

export function setPortalSessionAuthenticated(customerId: string, email: string): void {
  try {
    sessionStorage.setItem(
      `${SESSION_PREFIX}${customerId}`,
      JSON.stringify({ email, loggedInAt: new Date().toISOString() })
    );
  } catch {
    // ignore
  }
}

export function clearPortalSession(customerId: string): void {
  try {
    sessionStorage.removeItem(`${SESSION_PREFIX}${customerId}`);
  } catch {
    // ignore
  }
}
