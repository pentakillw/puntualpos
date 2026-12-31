import { useEffect, useState } from 'react';
import { Delete, KeyRound, Lock, ShieldAlert, ShieldCheck, Timer, X } from 'lucide-react';
import { usePreferences } from '../../data/preferencesStore';

/* ------------------------------------------------------------------ */
/* Pad numérico táctil + soporte de teclado físico (Auto-submit 4 dig) */
/* ------------------------------------------------------------------ */

function PinDots({ length, error }: { length: number; error: boolean }) {
  return (
    <div className="flex items-center justify-center gap-3.5 my-2">
      {[0, 1, 2, 3].map((idx) => {
        const filled = idx < length;
        return (
          <div
            key={idx}
            className={`h-4 w-4 rounded-full transition-all duration-150 ${
              error
                ? 'bg-rose-500 scale-110 ring-4 ring-rose-500/20'
                : filled
                  ? 'bg-emerald-500 scale-110 ring-4 ring-emerald-500/20'
                  : 'bg-carbon-200 border border-carbon-300'
            }`}
          />
        );
      })}
    </div>
  );
}

function NumericKeypad({
  disabled,
  onDigit,
  onBackspace,
  onClear,
}: {
  disabled?: boolean;
  onDigit: (d: string) => void;
  onBackspace: () => void;
  onClear: () => void;
}) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'DEL'];
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {keys.map((k) => {
        if (k === 'C') {
          return (
            <button
              key={k}
              type="button"
              disabled={disabled}
              onClick={onClear}
              className="h-12 rounded-2xl bg-carbon-100 hover:bg-carbon-200 text-carbon-600 text-xs font-bold disabled:opacity-40 cursor-pointer transition-colors"
            >
              Borrar
            </button>
          );
        }
        if (k === 'DEL') {
          return (
            <button
              key={k}
              type="button"
              disabled={disabled}
              onClick={onBackspace}
              className="h-12 rounded-2xl bg-carbon-100 hover:bg-carbon-200 text-carbon-700 flex items-center justify-center disabled:opacity-40 cursor-pointer transition-colors"
              aria-label="Borrar último dígito"
            >
              <Delete className="h-4 w-4" />
            </button>
          );
        }
        return (
          <button
            key={k}
            type="button"
            disabled={disabled}
            onClick={() => onDigit(k)}
            className="h-12 rounded-2xl bg-white hover:bg-emerald-50 active:scale-95 border border-carbon-200 hover:border-emerald-400 text-carbon-950 font-display text-lg font-extrabold shadow-2xs disabled:opacity-40 cursor-pointer transition-all"
          >
            {k}
          </button>
        );
      })}
    </div>
  );
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/* 1. OVERLAY DE BLOQUEO RÁPIDO CON PIN INTELIGENTE DE 4 DÍGITOS       */
/* ------------------------------------------------------------------ */

export function PosPinLockOverlay({
  open,
  branchName,
  registerName,
  cashierName,
  lockoutUntil,
  remainingAttempts,
  onUnlocked,
  onLockoutUpdated,
}: {
  open: boolean;
  branchName: string;
  registerName: string;
  cashierName: string;
  lockoutUntil?: number;
  remainingAttempts?: number;
  onUnlocked: (info: { authorizedByName?: string; isMasterOverride?: boolean }) => void;
  onLockoutUpdated: (info: { lockoutUntil?: number; remainingAttempts?: number; failed?: boolean }) => void;
}) {
  const { verifySecurityPin, hasActiveUserPinConfigured, hasAnyMasterPinConfigured, cashSecurity } =
    usePreferences();
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emergencyMasterMode, setEmergencyMasterMode] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const isTimedOut = Boolean(lockoutUntil && lockoutUntil > now);
  const remainingMs = isTimedOut && lockoutUntil ? lockoutUntil - now : 0;

  useEffect(() => {
    if (!open || !isTimedOut) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [open, isTimedOut]);

  useEffect(() => {
    if (open) {
      setPin('');
      setError(null);
      setEmergencyMasterMode(false);
      setNow(Date.now());
    }
  }, [open]);

  const submitPin = async (code: string) => {
    if (verifying || code.length !== 4) return;
    setVerifying(true);
    setError(null);
    const mode = emergencyMasterMode ? 'master' : 'unlock';
    const res = await verifySecurityPin(code, mode);
    setVerifying(false);
    if (res.ok) {
      setPin('');
      setEmergencyMasterMode(false);
      onUnlocked({
        authorizedByName: res.authorizedByName,
        isMasterOverride: res.isMasterOverride || emergencyMasterMode,
      });
    } else {
      setPin('');
      setError(res.error || 'PIN incorrecto.');
      onLockoutUpdated({
        lockoutUntil: res.lockedUntil,
        remainingAttempts: res.remainingAttempts,
        failed: true,
      });
    }
  };

  const pushDigit = (d: string) => {
    if (verifying) return;
    if (isTimedOut && !emergencyMasterMode) return;
    setError(null);
    setPin((prev) => {
      if (prev.length >= 4) return prev;
      const next = prev + d;
      if (next.length === 4) {
        void submitPin(next);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPin((p) => p.slice(0, -1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setPin('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const noPinAtAll = !hasActiveUserPinConfigured && !hasAnyMasterPinConfigured;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-carbon-950/90 backdrop-blur-md">
      <div className="w-full max-w-sm rounded-3xl bg-white border border-carbon-200 shadow-2xl p-6 space-y-5">
        <div className="text-center space-y-1.5">
          <div
            className={`mx-auto h-12 w-12 rounded-2xl flex items-center justify-center ${
              isTimedOut
                ? 'bg-rose-100 text-rose-600'
                : emergencyMasterMode
                  ? 'bg-amber-100 text-amber-600'
                  : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {isTimedOut ? (
              <Timer className="h-6 w-6" />
            ) : emergencyMasterMode ? (
              <KeyRound className="h-6 w-6" />
            ) : (
              <Lock className="h-6 w-6" />
            )}
          </div>
          <h2 className="font-display text-lg font-extrabold text-carbon-950">
            {isTimedOut && !emergencyMasterMode
              ? 'Caja Bloqueada Temporalmente'
              : emergencyMasterMode
                ? 'Desbloqueo de Emergencia (PIN Master)'
                : 'Caja en Pausa Segura'}
          </h2>
          <p className="text-xs text-carbon-500">
            {branchName} · <strong className="text-carbon-700">{registerName}</strong> · {cashierName}
          </p>
          <p className="text-[11px] text-emerald-700 font-semibold">
            Tu turno y ticket actual siguen intactos
          </p>
        </div>

        {noPinAtAll ? (
          <div className="space-y-3 text-center">
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              Aún no hay un PIN de 4 dígitos configurado. Configúralo en <strong>Preferencias → Seguridad de Caja</strong>.
            </p>
            <button
              type="button"
              onClick={() => onUnlocked({ authorizedByName: cashierName })}
              className="w-full py-2.5 rounded-xl bg-carbon-950 text-white text-xs font-bold cursor-pointer"
            >
              Continuar a la caja
            </button>
          </div>
        ) : isTimedOut && !emergencyMasterMode ? (
          <div className="space-y-4 text-center">
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                Demasiados intentos fallidos ({cashSecurity.pinMaxAttempts})
              </p>
              <p className="font-mono text-3xl font-extrabold text-rose-700 tabular-nums">
                {formatCountdown(remainingMs)}
              </p>
              <p className="text-[11px] text-rose-700">
                Espera a que termine el contador o solicita un desbloqueo con PIN Master.
              </p>
            </div>
            {hasAnyMasterPinConfigured && (
              <button
                type="button"
                onClick={() => {
                  setEmergencyMasterMode(true);
                  setPin('');
                  setError(null);
                }}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Desbloquear con PIN Master
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <p className="text-[11px] font-semibold text-carbon-500 mb-1">
                {emergencyMasterMode
                  ? 'Ingresa el PIN Master de 4 dígitos (entra automáticamente)'
                  : 'Teclea tu PIN de 4 dígitos (entra automáticamente)'}
              </p>
              <PinDots length={pin.length} error={Boolean(error)} />
              {error ? (
                <p className="text-xs font-bold text-rose-600 mt-2">{error}</p>
              ) : remainingAttempts !== undefined && remainingAttempts < cashSecurity.pinMaxAttempts ? (
                <p className="text-[11px] font-semibold text-amber-700 mt-2">
                  Intentos restantes: {remainingAttempts} de {cashSecurity.pinMaxAttempts}
                </p>
              ) : null}
            </div>

            <NumericKeypad
              disabled={verifying}
              onDigit={pushDigit}
              onBackspace={() => setPin((p) => p.slice(0, -1))}
              onClear={() => {
                setPin('');
                setError(null);
              }}
            />

            {emergencyMasterMode && isTimedOut && (
              <button
                type="button"
                onClick={() => {
                  setEmergencyMasterMode(false);
                  setPin('');
                  setError(null);
                }}
                className="w-full py-2 rounded-xl border border-carbon-200 text-xs font-bold text-carbon-600 hover:bg-carbon-50 cursor-pointer"
              >
                Volver al contador ({formatCountdown(remainingMs)})
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. MODAL DE AUTORIZACIÓN RÁPIDA CON PIN MASTER (SIN CERRAR SESIÓN)  */
/* ------------------------------------------------------------------ */

export function SupervisorPinModal({
  open,
  title,
  description,
  requireReason = false,
  reasonPlaceholder = 'Motivo de la autorización (obligatorio)',
  onCancel,
  onAuthorized,
}: {
  open: boolean;
  title: string;
  description?: string;
  requireReason?: boolean;
  reasonPlaceholder?: string;
  onCancel: () => void;
  onAuthorized: (info: { authorizedByName: string; reason?: string }) => void;
}) {
  const { verifySecurityPin, hasAnyMasterPinConfigured, activeUser } = usePreferences();
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPin('');
      setReason('');
      setError(null);
      setVerifying(false);
    }
  }, [open]);

  const submitMasterPin = async (code: string) => {
    if (verifying || code.length !== 4) return;
    if (requireReason && !reason.trim()) {
      setPin('');
      setError('Escribe primero el motivo de esta acción.');
      return;
    }
    setVerifying(true);
    setError(null);
    const res = await verifySecurityPin(code, 'master');
    setVerifying(false);
    if (res.ok) {
      onAuthorized({
        authorizedByName: res.authorizedByName || 'Supervisor Master',
        reason: reason.trim() || undefined,
      });
    } else {
      setPin('');
      setError(res.error || 'PIN Master incorrecto.');
    }
  };

  const pushDigit = (d: string) => {
    if (verifying) return;
    setError(null);
    setPin((prev) => {
      if (prev.length >= 4) return prev;
      const next = prev + d;
      if (next.length === 4) {
        void submitMasterPin(next);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!open || !hasAnyMasterPinConfigured) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPin((p) => p.slice(0, -1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const isAdminSelf = activeUser?.role === 'propietario' || activeUser?.role === 'administrador';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-carbon-950/65 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-3xl bg-white border border-carbon-200 shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-sm font-extrabold text-carbon-950">{title}</h3>
              {description && <p className="text-[11px] text-carbon-500 mt-0.5">{description}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {requireReason && (
          <div>
            <label className="block text-[11px] font-bold text-carbon-700 mb-1">Motivo</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
              autoFocus
            />
          </div>
        )}

        {!hasAnyMasterPinConfigured ? (
          <div className="space-y-3">
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
              No hay ningún <strong>PIN Master</strong> configurado todavía en Preferencias → Seguridad de Caja.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 py-2.5 rounded-xl border border-carbon-200 text-xs font-bold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              {isAdminSelf && (
                <button
                  type="button"
                  onClick={() => {
                    if (requireReason && !reason.trim()) {
                      setError('Escribe el motivo primero.');
                      return;
                    }
                    onAuthorized({
                      authorizedByName: `${activeUser.firstName} ${activeUser.lastName}`.trim(),
                      reason: reason.trim() || undefined,
                    });
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Confirmar
                </button>
              )}
            </div>
            {error && <p className="text-xs font-bold text-rose-600 text-center">{error}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-center">
              <p className="text-[11px] font-semibold text-carbon-500">
                Teclea el <strong>PIN Master</strong> de 4 dígitos para autorizar al instante
              </p>
              <PinDots length={pin.length} error={Boolean(error)} />
              {error && <p className="text-xs font-bold text-rose-600 mt-1.5">{error}</p>}
            </div>

            <NumericKeypad
              disabled={verifying}
              onDigit={pushDigit}
              onBackspace={() => setPin((p) => p.slice(0, -1))}
              onClear={() => {
                setPin('');
                setError(null);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
