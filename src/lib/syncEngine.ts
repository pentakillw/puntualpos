import { useEffect, useState } from 'react';

/* ------------------------------------------------------------------ */
/* PuntualPOS — Sync Engine Offline-First (IndexedDB Outbox + Locks)   */
/* Garantiza:                                                          */
/*  1. Persistencia ante cortes de luz, reinicios y caídas de internet */
/*  2. Idempotency Key por operación (cero duplicados en reintentos)   */
/*  3. Coordinación multi-pestaña (Web Locks + BroadcastChannel)       */
/*  4. Protección de entidades en vuelo (in-flight) contra Realtime    */
/* ------------------------------------------------------------------ */

export type OutboxItemStatus = 'pending' | 'syncing' | 'failed';

export interface OutboxMutation {
  id: string; // Idempotency key (UUID)
  orgId: string;
  operation: string; // Ej: 'complete_pos_sale', 'create_cash_cut', 'product_upsert', ...
  label: string; // Texto legible para el usuario (ej. "Venta #12")
  entityId?: string; // ID de entidad afectada para proteger contra overwrites Realtime
  payload: Record<string, unknown>;
  status: OutboxItemStatus;
  retries: number;
  lastError?: string;
  createdAt: number;
  nextRetryAt: number;
}

export type OutboxExecutor = (item: OutboxMutation) => Promise<{
  ok: boolean;
  retryable?: boolean;
  error?: string;
}>;

const DB_NAME = 'puntualpos_sync_v1';
const DB_VERSION = 1;
const STORE_OUTBOX = 'outbox';
const STORE_DRAFTS = 'pos_drafts';
const CHANNEL_NAME = 'puntualpos_sync_bus';
const MAX_RETRIES = 8;
const RETRY_DELAYS_MS = [800, 1500, 2500, 4000, 6000, 8000, 10000, 12000];
const EXEC_TIMEOUT_MS = 20_000; // Siempre mayor a SUPABASE_FETCH_TIMEOUT_MS (15s) para evitar duplicados por timeout prematuro

const COALESCABLE_OPERATIONS = new Set([
  'org_patch',
  'org_config_patch',
  'product_upsert',
  'customer_upsert',
  'sale_update',
  'quote_upsert',
  'promotion_upsert',
  'supplier_upsert',
  'purchase_upsert',
]);

const executors = new Map<string, OutboxExecutor>();
const listeners = new Set<() => void>();
let currentItems: OutboxMutation[] = [];
let activeSyncOrgId: string | null = null;
let authRefreshHandler: (() => Promise<boolean>) | null = null;
let isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
let isDraining = false;
let drainAgainRequested = false;

export function setActiveSyncOrganization(orgId: string | null): void {
  activeSyncOrgId = orgId;
  notifyListeners();
  if (orgId && isOnline) {
    void drainOutbox();
  }
}

export function setSyncAuthRefreshHandler(handler: (() => Promise<boolean>) | null): void {
  authRefreshHandler = handler;
}

/**
 * Limpia completamente la cola Outbox, borradores POS y fallback localStorage
 * al cerrar sesión para evitar cualquier fuga entre negocios en PCs compartidas.
 */
export async function clearSyncStorageForTenant(): Promise<void> {
  activeSyncOrgId = null;
  currentItems = [];
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  try {
    localStorage.removeItem('puntualpos_outbox_fallback');
  } catch {
    // ignore
  }
  try {
    const db = await openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([STORE_OUTBOX, STORE_DRAFTS], 'readwrite');
        tx.objectStore(STORE_OUTBOX).clear();
        tx.objectStore(STORE_DRAFTS).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore
  }
  notifyListeners();
}
let initialized = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let broadcastChannel: BroadcastChannel | null = null;
const reconnectCallbacks = new Set<() => void>();

function getRetryDelayMs(retryNumber: number): number {
  const idx = Math.max(0, Math.min(RETRY_DELAYS_MS.length - 1, retryNumber - 1));
  return RETRY_DELAYS_MS[idx] ?? 10_000;
}

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Tiempo de espera agotado al conectar con el servidor (timeout)'));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/* ------------------------------------------------------------------ */
/* IndexedDB helpers (con fallback seguro a localStorage)              */
/* ------------------------------------------------------------------ */

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          const store = db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
          db.createObjectStore(STORE_DRAFTS, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetAllOutbox(): Promise<OutboxMutation[]> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem('puntualpos_outbox_fallback');
      return raw ? (JSON.parse(raw) as OutboxMutation[]) : [];
    } catch {
      return [];
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const store = tx.objectStore(STORE_OUTBOX);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as OutboxMutation[]) ?? [];
        rows.sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function idbPutOutbox(item: OutboxMutation): Promise<void> {
  const db = await openDb();
  if (!db) {
    const all = await idbGetAllOutbox();
    const next = [...all.filter((x) => x.id !== item.id), item];
    try {
      localStorage.setItem('puntualpos_outbox_fallback', JSON.stringify(next));
    } catch {
      // ignore
    }
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteOutbox(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    const all = await idbGetAllOutbox();
    const next = all.filter((x) => x.id !== id);
    try {
      localStorage.setItem('puntualpos_outbox_fallback', JSON.stringify(next));
    } catch {
      // ignore
    }
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      tx.objectStore(STORE_OUTBOX).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Persistencia de borradores POS (resiste apagones / reinicios)       */
/* ------------------------------------------------------------------ */

export async function savePosDraft(key: string, data: unknown): Promise<void> {
  const db = await openDb();
  if (!db) {
    try {
      localStorage.setItem(`puntualpos_draft_${key}`, JSON.stringify(data));
    } catch {
      // ignore
    }
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_DRAFTS, 'readwrite');
      tx.objectStore(STORE_DRAFTS).put({ key, data, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadPosDraft<T>(key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem(`puntualpos_draft_${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DRAFTS, 'readonly');
      const req = tx.objectStore(STORE_DRAFTS).get(key);
      req.onsuccess = () => resolve((req.result?.data as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/* ------------------------------------------------------------------ */
/* Notificaciones y coordinación multi-pestaña                         */
/* ------------------------------------------------------------------ */

function notifyListeners() {
  for (const fn of listeners) fn();
}

function broadcastUpdate(type: 'queue_changed' | 'reconnect') {
  try {
    broadcastChannel?.postMessage({ type, at: Date.now() });
  } catch {
    // ignore
  }
}

async function reloadFromStorage() {
  const items = await idbGetAllOutbox();
  // Al arrancar tras un apagón, cualquier ítem que quedó en 'syncing' vuelve a 'pending'
  currentItems = items;
  notifyListeners();
}

async function runWithCrossTabLock(fn: () => Promise<void>) {
  if (typeof navigator !== 'undefined' && 'locks' in navigator && navigator.locks?.request) {
    try {
      await navigator.locks.request('puntualpos_outbox_drain', { ifAvailable: true }, async (lock) => {
        if (!lock) return; // Otra pestaña ya está drenando la cola
        await fn();
      });
      return;
    } catch {
      // fallback sin Web Locks
    }
  }
  await fn();
}

/* ------------------------------------------------------------------ */
/* API Pública del Sync Engine                                         */
/* ------------------------------------------------------------------ */

export function registerOutboxExecutor(operation: string, executor: OutboxExecutor) {
  executors.set(operation, executor);
}

export function onNetworkReconnect(cb: () => void): () => void {
  reconnectCallbacks.add(cb);
  return () => {
    reconnectCallbacks.delete(cb);
  };
}

export function initSyncEngine() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  isOnline = navigator.onLine;

  if ('BroadcastChannel' in window) {
    try {
      broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
      broadcastChannel.onmessage = (ev) => {
        if (ev.data?.type === 'queue_changed') {
          void reloadFromStorage();
        }
      };
    } catch {
      broadcastChannel = null;
    }
  }

  window.addEventListener('online', () => {
    isOnline = true;
    notifyListeners();
    // Esperar ~450ms para que DNS/TLS del Wi-Fi se estabilice y evitar estampida de consultas:
    // 1) Primero drenar la cola de escritura (cambios del usuario tienen prioridad máxima)
    // 2) Después refrescar stores de forma escalonada (sin saturar PostgreSQL con 45 queries a la vez)
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      void (async () => {
        if (!isOnline) return;
        await flushOutboxNow();
        const callbacks = Array.from(reconnectCallbacks);
        for (let i = 0; i < callbacks.length; i++) {
          if (!isOnline) break;
          if (i > 0) {
            await new Promise((r) => setTimeout(r, 550));
          }
          if (!isOnline) break;
          try {
            callbacks[i]();
          } catch {
            // ignore
          }
        }
      })();
    }, 450);
  });

  window.addEventListener('offline', () => {
    isOnline = false;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    notifyListeners();
  });

  let lastHiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      lastHiddenAt = Date.now();
      return;
    }
    if (document.visibilityState === 'visible' && navigator.onLine) {
      const wasOffline = !isOnline;
      isOnline = true;
      void flushOutboxNow();
      // Si la pestaña estuvo oculta >30s o venía offline (ej. suspensión / corte de Wi-Fi),
      // disparar reconexión escalonada por si el navegador perdió el evento 'online'.
      if (wasOffline || (lastHiddenAt > 0 && Date.now() - lastHiddenAt > 30_000)) {
        for (const cb of reconnectCallbacks) {
          try {
            cb();
          } catch {
            // ignore
          }
        }
      }
      lastHiddenAt = 0;
    }
  });

  // Barrido periódico de seguridad (30s) por si el navegador pausó timers en modo ahorro de energía
  window.setInterval(() => {
    if (!isOnline || isDraining) return;
    const now = Date.now();
    if (currentItems.some((it) => it.status === 'pending' && it.nextRetryAt <= now)) {
      void drainOutbox();
    }
  }, 30_000);

  // Avisar si el usuario intenta cerrar la pestaña mientras hay ventas/cambios en tránsito
  window.addEventListener('beforeunload', (e) => {
    const hasUnsynced = currentItems.some((it) => it.status === 'pending' || it.status === 'syncing');
    if (hasUnsynced) {
      e.preventDefault();
      e.returnValue = 'Hay operaciones guardándose en la nube. ¿Seguro que deseas salir?';
    }
  });

  // Recuperar operaciones pendientes tras reinicio o cierre inesperado
  void (async () => {
    const items = await idbGetAllOutbox();
    let changed = false;
    for (const it of items) {
      if (it.status === 'syncing') {
        it.status = 'pending';
        it.nextRetryAt = 0;
        await idbPutOutbox(it);
        changed = true;
      }
    }
    currentItems = items;
    notifyListeners();
    if (changed || items.some((i) => i.status === 'pending')) {
      void drainOutbox();
    }
  })();
}

export function isBrowserOnline(): boolean {
  return isOnline;
}

export function hasPendingMutationFor(entityId?: string | null): boolean {
  if (!entityId) return false;
  return currentItems.some((it) => it.entityId === entityId && it.status !== 'failed');
}

export function getPendingEntityIds(): Set<string> {
  const set = new Set<string>();
  for (const it of currentItems) {
    if (it.entityId && it.status !== 'failed') set.add(it.entityId);
  }
  return set;
}

export async function enqueueMutation(params: {
  id?: string;
  orgId: string;
  operation: string;
  label: string;
  entityId?: string;
  payload: Record<string, unknown>;
}): Promise<OutboxMutation> {
  initSyncEngine();

  // Coalescer / fusionar mutaciones pendientes sobre la misma entidad mientras está offline
  // (ej. editar el teléfono 3 veces offline genera 1 solo PATCH limpio en lugar de 3 en fila)
  if (!params.id && params.entityId && COALESCABLE_OPERATIONS.has(params.operation)) {
    const existing = currentItems.find(
      (it) =>
        it.status === 'pending' &&
        it.orgId === params.orgId &&
        it.operation === params.operation &&
        it.entityId === params.entityId
    );
    if (existing) {
      let mergedPayload: Record<string, unknown> = params.payload;
      if (params.operation === 'org_patch') {
        mergedPayload = {
          patch: {
            ...((existing.payload.patch as Record<string, unknown>) ?? {}),
            ...((params.payload.patch as Record<string, unknown>) ?? {}),
          },
        };
      } else if (
        params.operation === 'org_config_patch' &&
        existing.payload.column === params.payload.column
      ) {
        mergedPayload = {
          column: params.payload.column,
          patch: {
            ...((existing.payload.patch as Record<string, unknown>) ?? {}),
            ...((params.payload.patch as Record<string, unknown>) ?? {}),
          },
        };
      } else if (params.operation === 'product_upsert') {
        mergedPayload = {
          ...params.payload,
          includeInitialStock:
            Boolean(existing.payload.includeInitialStock) || Boolean(params.payload.includeInitialStock),
          syncStockQuantities:
            Boolean(existing.payload.syncStockQuantities) || Boolean(params.payload.syncStockQuantities),
        };
      }

      const updated: OutboxMutation = {
        ...existing,
        label: params.label,
        payload: mergedPayload,
        retries: 0,
        nextRetryAt: 0,
        lastError: undefined,
      };
      await idbPutOutbox(updated);
      currentItems = currentItems.map((x) => (x.id === updated.id ? updated : x));
      notifyListeners();
      broadcastUpdate('queue_changed');
      if (isOnline) {
        void drainOutbox();
      }
      return updated;
    }
  }

  const id =
    params.id ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const item: OutboxMutation = {
    id,
    orgId: params.orgId,
    operation: params.operation,
    label: params.label,
    entityId: params.entityId,
    payload: params.payload,
    status: 'pending',
    retries: 0,
    createdAt: Date.now(),
    nextRetryAt: 0,
  };

  await idbPutOutbox(item);
  currentItems = [...currentItems.filter((x) => x.id !== item.id), item];
  notifyListeners();
  broadcastUpdate('queue_changed');

  if (isOnline) {
    void drainOutbox();
  }
  return item;
}

export async function drainOutbox(): Promise<void> {
  if (!isOnline) return;
  if (isDraining) {
    drainAgainRequested = true;
    return;
  }

  await runWithCrossTabLock(async () => {
    if (isDraining || !isOnline) return;
    isDraining = true;
    drainAgainRequested = false;
    try {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      const items = await idbGetAllOutbox();
      currentItems = items;
      const now = Date.now();
      let earliestNextRetry = Infinity;

      for (const item of items) {
        if (!isOnline) break;
        if (item.status === 'failed') continue;
        // Aislamiento estricto multi-tenant: solo drenar mutaciones del negocio activo
        if (activeSyncOrgId && item.orgId && item.orgId !== activeSyncOrgId) {
          continue;
        }
        if (item.nextRetryAt > now) {
          earliestNextRetry = Math.min(earliestNextRetry, item.nextRetryAt);
          continue;
        }

        const exec = executors.get(item.operation);
        if (!exec) {
          // Executor aún no registrado (ej. durante montaje inicial)
          earliestNextRetry = Math.min(earliestNextRetry, Date.now() + 800);
          continue;
        }

        // Evitar cascada de errores FK (23503) y Head-of-Line blocking:
        // si una venta/ajuste depende de un product_upsert o customer_upsert anterior aún pendiente/fallido,
        // posponer solo este ítem dependiente y permitir que otros ítems independientes continúen.
        if (item.operation === 'complete_pos_sale' || item.operation === 'adjust_stock') {
          const blockingPrereq = currentItems.find(
            (other) =>
              other.id !== item.id &&
              other.orgId === item.orgId &&
              other.createdAt <= item.createdAt &&
              (other.operation === 'product_upsert' || other.operation === 'customer_upsert')
          );
          if (blockingPrereq) {
            item.lastError =
              blockingPrereq.status === 'failed'
                ? `En pausa (FK): corrige primero «${blockingPrereq.label}» para evitar error 23503.`
                : `Esperando a que sincronice «${blockingPrereq.label}»…`;
            item.nextRetryAt = Date.now() + 8_000;
            earliestNextRetry = Math.min(earliestNextRetry, item.nextRetryAt);
            await idbPutOutbox(item);
            currentItems = currentItems.map((x) => (x.id === item.id ? { ...item } : x));
            notifyListeners();
            continue;
          }
        }

        item.status = 'syncing';
        await idbPutOutbox(item);
        currentItems = currentItems.map((x) => (x.id === item.id ? { ...item } : x));
        notifyListeners();

        try {
          const res = await runWithTimeout(exec(item), EXEC_TIMEOUT_MS);
          if (res.ok) {
            await idbDeleteOutbox(item.id);
            currentItems = currentItems.filter((x) => x.id !== item.id);
            notifyListeners();
            broadcastUpdate('queue_changed');
          } else {
            const errLower = String(res.error || '').toLowerCase();
            if (
              authRefreshHandler &&
              (errLower.includes('jwt') || errLower.includes('401') || errLower.includes('expired'))
            ) {
              try {
                await authRefreshHandler();
              } catch {
                // ignore
              }
            }
            const retryable = res.retryable !== false && item.retries < MAX_RETRIES;
            item.retries += 1;
            item.lastError = res.error || 'Error al sincronizar con el servidor';
            if (retryable) {
              const backoffMs = getRetryDelayMs(item.retries);
              item.status = 'pending';
              item.nextRetryAt = Date.now() + backoffMs;
              earliestNextRetry = Math.min(earliestNextRetry, item.nextRetryAt);
            } else {
              item.status = 'failed';
              void import('./superAdminApi')
                .then(({ reportTenantError }) =>
                  reportTenantError({
                    tenantId: item.orgId || '',
                    source: 'sync_engine',
                    severity: 'high',
                    route: typeof window !== 'undefined' ? window.location.pathname : '/app',
                    errorMessage: `Outbox fallo permanente (${item.operation}): ${item.lastError || 'Error desconocido'}`,
                    metadata: { operation: item.operation, entityId: item.entityId, retries: item.retries },
                  })
                )
                .catch(() => {});
            }
            await idbPutOutbox(item);
            currentItems = currentItems.map((x) => (x.id === item.id ? { ...item } : x));
            notifyListeners();
            broadcastUpdate('queue_changed');
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Error de red inesperado';
          item.retries += 1;
          item.lastError = msg;
          if (item.retries < MAX_RETRIES) {
            const backoffMs = getRetryDelayMs(item.retries);
            item.status = 'pending';
            item.nextRetryAt = Date.now() + backoffMs;
            earliestNextRetry = Math.min(earliestNextRetry, item.nextRetryAt);
          } else {
            item.status = 'failed';
            void import('./superAdminApi')
              .then(({ reportTenantError }) =>
                reportTenantError({
                  tenantId: item.orgId || '',
                  source: 'sync_engine',
                  severity: 'high',
                  route: typeof window !== 'undefined' ? window.location.pathname : '/app',
                  errorMessage: `Outbox excepción permanente (${item.operation}): ${msg}`,
                  metadata: { operation: item.operation, entityId: item.entityId, retries: item.retries },
                })
              )
              .catch(() => {});
          }
          await idbPutOutbox(item);
          currentItems = currentItems.map((x) => (x.id === item.id ? { ...item } : x));
          notifyListeners();
          broadcastUpdate('queue_changed');
        }
      }

      if (Number.isFinite(earliestNextRetry) && isOnline) {
        const delay = Math.max(400, earliestNextRetry - Date.now());
        retryTimer = setTimeout(() => {
          void drainOutbox();
        }, delay);
      }
    } finally {
      isDraining = false;
      if (drainAgainRequested && isOnline) {
        drainAgainRequested = false;
        void drainOutbox();
      }
    }
  });
}

export async function flushOutboxNow(): Promise<void> {
  if (!isOnline) return;
  const persisted = await idbGetAllOutbox();
  currentItems = persisted;
  let touched = false;
  for (const item of currentItems) {
    if (item.status === 'pending' && (item.nextRetryAt > 0 || item.retries > 0)) {
      item.nextRetryAt = 0;
      item.retries = 0;
      await idbPutOutbox(item);
      touched = true;
    }
  }
  if (touched) {
    notifyListeners();
    broadcastUpdate('queue_changed');
  }
  await drainOutbox();
}

export async function retryOutboxItem(id: string): Promise<void> {
  const target = currentItems.find((x) => x.id === id);
  if (!target) return;
  target.status = 'pending';
  target.retries = 0;
  target.nextRetryAt = 0;
  target.lastError = undefined;
  await idbPutOutbox(target);
  currentItems = currentItems.map((x) => (x.id === id ? { ...target } : x));
  notifyListeners();
  broadcastUpdate('queue_changed');
  void drainOutbox();
}

export async function retryAllFailedOutbox(): Promise<void> {
  for (const item of currentItems) {
    if (item.status === 'failed' || item.status === 'pending') {
      item.status = 'pending';
      item.retries = 0;
      item.nextRetryAt = 0;
      item.lastError = undefined;
      await idbPutOutbox(item);
    }
  }
  notifyListeners();
  broadcastUpdate('queue_changed');
  void drainOutbox();
}

export function getPendingOutboxCount(orgId?: string | null): number {
  return currentItems.filter(
    (it) => (it.status === 'pending' || it.status === 'syncing') && (!orgId || !it.orgId || it.orgId === orgId)
  ).length;
}

export async function dismissOutboxItem(id: string): Promise<void> {
  const dismissed = currentItems.find((x) => x.id === id);
  await idbDeleteOutbox(id);
  currentItems = currentItems.filter((x) => x.id !== id);
  notifyListeners();
  broadcastUpdate('queue_changed');
  if (dismissed && typeof window !== 'undefined') {
    // Notificar a los stores locales para revertir estado optimista descartado (ventas, stock, etc.)
    window.dispatchEvent(
      new CustomEvent('puntualpos:outbox-dismissed', {
        detail: {
          id: dismissed.id,
          orgId: dismissed.orgId,
          operation: dismissed.operation,
          entityId: dismissed.entityId,
          label: dismissed.label,
        },
      })
    );
  }
}

export function isRetryableSupabaseError(error: { message?: string; code?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const code = (error.code || '').toUpperCase();
  // Si el JWT caducó tras horas con la pestaña abierta, reintentar tras refresh sin descartar la venta
  if (msg.includes('jwt expired') || msg.includes('invalid jwt') || error.status === 401) {
    return true;
  }
  // Errores de negocio / validación / permisos NO se reintentan infinitamente
  if (
    msg.includes('stock_insufficient') ||
    msg.includes('invoice_already_exists') ||
    msg.includes('sale_has_active_invoice') ||
    msg.includes('sale_in_closed_cut') ||
    msg.includes('shift_already_open') ||
    msg.includes('no autorizado') ||
    msg.includes('permission denied') ||
    code === '23505' || // unique violation
    code === '23503' || // foreign key violation
    code === '42501'    // insufficient privilege
  ) {
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Hook React para mostrar el estado real de sincronización            */
/* ------------------------------------------------------------------ */

export interface SyncHealthSnapshot {
  online: boolean;
  pendingCount: number;
  syncingCount: number;
  failedItems: OutboxMutation[];
  pendingItems: OutboxMutation[];
  retryItem: (id: string) => Promise<void>;
  retryAll: () => Promise<void>;
  flushNow: () => Promise<void>;
  dismissItem: (id: string) => Promise<void>;
}

export function useSyncHealth(): SyncHealthSnapshot {
  const [, setTick] = useState(0);

  useEffect(() => {
    initSyncEngine();
    const onChange = () => setTick((t) => t + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const visibleItems = activeSyncOrgId
    ? currentItems.filter((i) => !i.orgId || i.orgId === activeSyncOrgId)
    : currentItems;
  const failedItems = visibleItems.filter((i) => i.status === 'failed');
  const pendingItems = visibleItems.filter((i) => i.status === 'pending' || i.status === 'syncing');
  const syncingCount = visibleItems.filter((i) => i.status === 'syncing').length;

  return {
    online: isOnline,
    pendingCount: pendingItems.length,
    syncingCount,
    failedItems,
    pendingItems,
    retryItem: retryOutboxItem,
    retryAll: retryAllFailedOutbox,
    flushNow: flushOutboxNow,
    dismissItem: dismissOutboxItem,
  };
}
