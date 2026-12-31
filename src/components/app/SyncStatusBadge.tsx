import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useSyncHealth } from '../../lib/syncEngine';

interface SyncStatusBadgeProps {
  variant?: 'light' | 'dark';
}

export function SyncStatusBadge({ variant = 'light' }: SyncStatusBadgeProps) {
  const { online, pendingCount, syncingCount, failedItems, pendingItems, retryItem, retryAll, flushNow, dismissItem } =
    useSyncHealth();
  const [open, setOpen] = useState(false);

  const hasErrors = failedItems.length > 0;
  const isBusy = pendingCount > 0 || syncingCount > 0;

  let pillClasses = '';
  let icon = <CheckCircle2 className="h-3.5 w-3.5" />;
  let text = 'Sincronizado';

  if (hasErrors) {
    pillClasses =
      variant === 'dark'
        ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
        : 'bg-rose-50 text-rose-700 border border-rose-200';
    icon = <AlertTriangle className="h-3.5 w-3.5" />;
    text = `${failedItems.length} con error`;
  } else if (!online) {
    pillClasses =
      variant === 'dark'
        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
        : 'bg-amber-50 text-amber-700 border border-amber-200';
    icon = <CloudOff className="h-3.5 w-3.5" />;
    text = pendingCount > 0 ? `Offline · ${pendingCount} en cola` : 'Sin conexión';
  } else if (isBusy) {
    pillClasses =
      variant === 'dark'
        ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
        : 'bg-sky-50 text-sky-700 border border-sky-200';
    icon = <Loader2 className="h-3.5 w-3.5 animate-spin" />;
    text = `Sincronizando (${pendingCount})`;
  } else {
    pillClasses =
      variant === 'dark'
        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/20'
        : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    icon = <CheckCircle2 className="h-3.5 w-3.5" />;
    text = 'En línea';
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Estado de sincronización con la nube"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${pillClasses}`}
      >
        {icon}
        <span className="hidden sm:inline">{text}</span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white text-carbon-900 shadow-2xl border border-carbon-200 p-4 z-50 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-carbon-100 pb-2.5">
            <div>
              <h4 className="font-display text-xs font-extrabold text-carbon-950">
                Estado de Sincronización
              </h4>
              <p className="text-[11px] text-carbon-500">
                {online
                  ? 'Conectado a la nube con respaldo local IndexedDB'
                  : 'Sin internet: tus operaciones se guardan localmente'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg hover:bg-carbon-100 text-carbon-500 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {failedItems.length === 0 && pendingItems.length === 0 && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Todos los cambios están respaldados y sincronizados al 100%.</span>
            </div>
          )}

          {pendingItems.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-carbon-500">
                  En cola ({pendingItems.length})
                </p>
                {online && (
                  <button
                    type="button"
                    onClick={() => void flushNow()}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" /> Sincronizar ahora
                  </button>
                )}
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1.5">
                {pendingItems.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-carbon-50 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-carbon-900 truncate">{it.label}</p>
                      <p className="text-[10px] text-carbon-500">
                        {it.status === 'syncing'
                          ? 'Enviando…'
                          : it.retries > 0
                            ? `Reintentando (intento ${it.retries})`
                            : 'En espera de conexión'}
                      </p>
                      {it.lastError && it.retries > 0 && (
                        <p className="text-[10px] text-amber-700 truncate">{it.lastError}</p>
                      )}
                    </div>
                    <Loader2 className="h-3.5 w-3.5 text-sky-600 animate-spin shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {failedItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600">
                  Requieren atención ({failedItems.length})
                </p>
                <button
                  type="button"
                  onClick={() => void retryAll()}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Reintentar todo
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-2">
                {failedItems.map((it) => (
                  <div
                    key={it.id}
                    className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-rose-900 truncate">{it.label}</p>
                        <p className="text-[11px] text-rose-700 break-words">
                          {it.lastError || 'No se pudo completar en el servidor.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void retryItem(it.id)}
                          title="Reintentar"
                          className="p-1.5 rounded-lg bg-white text-emerald-700 hover:bg-emerald-50 border border-rose-200 cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void dismissItem(it.id)}
                          title="Descartar de la cola"
                          className="p-1.5 rounded-lg bg-white text-rose-600 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
