/* ------------------------------------------------------------------ */
/* PuntualPOS — Motor de Seguridad de Caja, PIN Inteligente y Device  */
/* ------------------------------------------------------------------ */

export type CashSecurityProfile = 'agil' | 'estandar' | 'blindado' | 'personalizado';

export interface CashSecurityConfig {
  profile: CashSecurityProfile;
  // 1. Apertura de turno y fondo
  requireOpenShiftToSell: boolean;
  allowZeroOpeningCash: boolean;
  requireOnlineToOpenShift: boolean;
  // 2. Multi-sucursal / Multi-caja
  oneOpenShiftPerUser: boolean;
  bindRegisterToDevice: boolean;
  // 3. Salida de caja (Modo Kiosco)
  kioskLockExitWithoutPermission: boolean;
  stayInPosAfterSale: boolean;
  // 4. PIN Inteligente de 4 dígitos (Bloqueo rápido)
  pinLockEnabled: boolean;
  autoLockMinutes: number; // 0 = desactivado
  pinMaxAttempts: number; // default 10
  pinLockoutMinutes: number; // default 10
  // 5. Autorización rápida con PIN Master
  requireMasterPinForVoidItem: boolean;
  requireMasterPinForClearCart: boolean;
  requireMasterPinForManualPrice: boolean;
  requireMasterPinForDiscountOver: boolean;
  maxCashierDiscountPercent: number; // default 10%
  requireMasterPinForCancelSale: boolean;
  requireMasterPinForReturnSale: boolean;
  requireMasterPinForCashWithdrawal: boolean;
  requireMasterPinForProductEdit: boolean;
  requireMasterPinForQuickCreateProduct: boolean;
  // 6. Controles reales de efectivo y fraude
  blindCashCut: boolean;
  maxCashInDrawerAlert: number; // 0 = desactivado (ej. 5000)
  markReprintedTicketsAsCopy: boolean;
  logCartClearsAndVoids: boolean;
}

export const DEFAULT_CASH_SECURITY_CONFIG: CashSecurityConfig = {
  profile: 'estandar',
  requireOpenShiftToSell: true,
  allowZeroOpeningCash: true,
  requireOnlineToOpenShift: true,
  oneOpenShiftPerUser: true,
  bindRegisterToDevice: false,
  kioskLockExitWithoutPermission: true,
  stayInPosAfterSale: true,
  pinLockEnabled: true,
  autoLockMinutes: 5,
  pinMaxAttempts: 10,
  pinLockoutMinutes: 10,
  requireMasterPinForVoidItem: false,
  requireMasterPinForClearCart: true,
  requireMasterPinForManualPrice: true,
  requireMasterPinForDiscountOver: true,
  maxCashierDiscountPercent: 10,
  requireMasterPinForCancelSale: true,
  requireMasterPinForReturnSale: true,
  requireMasterPinForCashWithdrawal: true,
  requireMasterPinForProductEdit: false,
  requireMasterPinForQuickCreateProduct: false,
  blindCashCut: false,
  maxCashInDrawerAlert: 5000,
  markReprintedTicketsAsCopy: true,
  logCartClearsAndVoids: true,
};

export const CASH_SECURITY_PRESETS: Record<Exclude<CashSecurityProfile, 'personalizado'>, CashSecurityConfig> = {
  agil: {
    profile: 'agil',
    requireOpenShiftToSell: false,
    allowZeroOpeningCash: true,
    requireOnlineToOpenShift: false,
    oneOpenShiftPerUser: false,
    bindRegisterToDevice: false,
    kioskLockExitWithoutPermission: false,
    stayInPosAfterSale: true,
    pinLockEnabled: true,
    autoLockMinutes: 0,
    pinMaxAttempts: 10,
    pinLockoutMinutes: 10,
    requireMasterPinForVoidItem: false,
    requireMasterPinForClearCart: false,
    requireMasterPinForManualPrice: false,
    requireMasterPinForDiscountOver: false,
    maxCashierDiscountPercent: 25,
    requireMasterPinForCancelSale: false,
    requireMasterPinForReturnSale: false,
    requireMasterPinForCashWithdrawal: false,
    requireMasterPinForProductEdit: false,
    requireMasterPinForQuickCreateProduct: false,
    blindCashCut: false,
    maxCashInDrawerAlert: 0,
    markReprintedTicketsAsCopy: true,
    logCartClearsAndVoids: false,
  },
  estandar: { ...DEFAULT_CASH_SECURITY_CONFIG },
  blindado: {
    profile: 'blindado',
    requireOpenShiftToSell: true,
    allowZeroOpeningCash: false,
    requireOnlineToOpenShift: true,
    oneOpenShiftPerUser: true,
    bindRegisterToDevice: true,
    kioskLockExitWithoutPermission: true,
    stayInPosAfterSale: true,
    pinLockEnabled: true,
    autoLockMinutes: 3,
    pinMaxAttempts: 10,
    pinLockoutMinutes: 10,
    requireMasterPinForVoidItem: true,
    requireMasterPinForClearCart: true,
    requireMasterPinForManualPrice: true,
    requireMasterPinForDiscountOver: true,
    maxCashierDiscountPercent: 5,
    requireMasterPinForCancelSale: true,
    requireMasterPinForReturnSale: true,
    requireMasterPinForCashWithdrawal: true,
    requireMasterPinForProductEdit: true,
    requireMasterPinForQuickCreateProduct: true,
    blindCashCut: true,
    maxCashInDrawerAlert: 5000,
    markReprintedTicketsAsCopy: true,
    logCartClearsAndVoids: true,
  },
};

export interface SecurityAuditLogRecord {
  id: string;
  branchName: string;
  registerName: string;
  shiftId?: string;
  action: string;
  severity: 'info' | 'warning' | 'critical';
  actorName: string;
  authorizedByName?: string;
  reason?: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/* Hash criptográfico de PIN de 4 dígitos (SHA-256 + salt)            */
/* ------------------------------------------------------------------ */

export async function hashSecurityPin(pin: string, saltScope: string): Promise<string> {
  const cleanPin = pin.replace(/\D/g, '').slice(0, 4);
  const input = `puntualpos_pin_v1:${saltScope || 'local'}:${cleanPin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback determinista para entornos sin SubtleCrypto
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/* ------------------------------------------------------------------ */
/* Identidad persistente de Terminal / Dispositivo                     */
/* ------------------------------------------------------------------ */

const DEVICE_ID_KEY = 'puntualpos_device_id_v1';
const DEVICE_LABEL_KEY = 'puntualpos_device_label_v1';

export function getOrCreateDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `dev-${crypto.randomUUID().slice(0, 12)}`
          : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'dev-browser';
  }
}

export function getDeviceLabel(): string {
  try {
    const custom = localStorage.getItem(DEVICE_LABEL_KEY);
    if (custom && custom.trim()) return custom.trim();
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const os = /Windows/i.test(ua)
      ? 'Windows'
      : /Mac OS/i.test(ua)
        ? 'Mac'
        : /Android/i.test(ua)
          ? 'Android'
          : /iPhone|iPad/i.test(ua)
            ? 'iOS'
            : 'Terminal';
    const shortId = getOrCreateDeviceId().slice(-4).toUpperCase();
    return `${os} · #${shortId}`;
  } catch {
    return 'Terminal POS';
  }
}

export function setDeviceLabel(label: string) {
  try {
    if (label.trim()) localStorage.setItem(DEVICE_LABEL_KEY, label.trim());
  } catch {
    // ignore
  }
}

export function getBoundRegisterForBranch(orgId: string | null, branchName: string): string | null {
  try {
    return localStorage.getItem(`puntualpos_bound_reg_${orgId || 'demo'}_${branchName}`);
  } catch {
    return null;
  }
}

export function setBoundRegisterForBranch(orgId: string | null, branchName: string, registerName: string) {
  try {
    localStorage.setItem(`puntualpos_bound_reg_${orgId || 'demo'}_${branchName}`, registerName);
  } catch {
    // ignore
  }
}

/* ------------------------------------------------------------------ */
/* Persistencia de Bloqueo PIN y Penalización 10 intentos / 10 min     */
/* (Resiste F5, cierre de pestaña y cortes de luz)                     */
/* ------------------------------------------------------------------ */

export interface LocalPinLockState {
  isLocked: boolean;
  lockedAt?: number;
  failedAttempts: number;
  lockoutUntil?: number; // timestamp ms
}

function pinStateKey(orgId: string | null, userId: string): string {
  return `puntualpos_pin_lock_${orgId || 'demo'}_${userId || 'default'}`;
}

export function loadLocalPinLockState(orgId: string | null, userId: string): LocalPinLockState {
  try {
    const raw = localStorage.getItem(pinStateKey(orgId, userId));
    if (!raw) return { isLocked: false, failedAttempts: 0 };
    const parsed = JSON.parse(raw) as Partial<LocalPinLockState>;
    const now = Date.now();
    const lockoutUntil =
      typeof parsed.lockoutUntil === 'number' && parsed.lockoutUntil > now ? parsed.lockoutUntil : undefined;
    return {
      isLocked: Boolean(parsed.isLocked),
      lockedAt: typeof parsed.lockedAt === 'number' ? parsed.lockedAt : undefined,
      failedAttempts: lockoutUntil ? Number(parsed.failedAttempts) || 10 : Number(parsed.failedAttempts) || 0,
      lockoutUntil,
    };
  } catch {
    return { isLocked: false, failedAttempts: 0 };
  }
}

export function saveLocalPinLockState(orgId: string | null, userId: string, state: LocalPinLockState) {
  try {
    localStorage.setItem(pinStateKey(orgId, userId), JSON.stringify(state));
  } catch {
    // ignore
  }
}
