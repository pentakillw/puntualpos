import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  Factory,
  History,
  MoreHorizontal,
  Play,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useTenantBranches } from '../../data/preferencesStore';
import {
  ADJUSTMENT_REASONS_IN,
  ADJUSTMENT_REASONS_OUT,
  CURRENT_USER,
  downloadCsv,
  formatMXN,
  formatShortDate,
  getProductReservedStock,
  getProductTotalStock,
  openPrintableDocument,
  openThermalTicketDocument,
  useInventory,
  type BranchName,
  type InventoryProduct,
  type ManufacturingOrder,
  type StockAdjustment,
  type StockTransfer,
} from '../../data/inventoryStore';
import { KardexView, QuickCreateProductModal } from './ProductsModule';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { usePreferences } from '../../data/preferencesStore';
import {
  ConfirmModal,
  FilterDrawer,
  ProductAvatar,
  ProductSearchDropdown,
  QuickProductDetailModal,
  ResponsiveModal,
} from './ui';

export type StockTab = 'stock' | 'traspasos' | 'ajustes' | 'fabricacion' | 'kardex';

/* ------------------------------------------------------------------ */
/* Sub-módulo A: Traspasos (Páginas 18–21)                             */
/* ------------------------------------------------------------------ */

function TransfersSection({ onNotify }: { onNotify: (msg: string) => void }) {
  const {
    products,
    transfers,
    createTransfer,
    sendDraftTransfer,
    receiveTransfer,
    deleteTransfer,
    addTransferComment,
  } = useInventory();
  const { branchList, defaultBranch } = useTenantBranches();

  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'recent' | 'oldest'>('recent');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState({
    origin: '',
    destination: '',
    status: '' as '' | StockTransfer['status'],
    discrepancy: '' as '' | 'none' | 'any' | 'missing' | 'surplus',
    productId: '',
  });

  // Create form state
  const [origin, setOrigin] = useState<BranchName>(defaultBranch);
  const [destination, setDestination] = useState<BranchName>(branchList[1] ?? defaultBranch);
  const [prodQuery, setProdQuery] = useState('');
  const [draftItems, setDraftItems] = useState<{ productId: string; sentQty: number }[]>([]);
  const [notes, setNotes] = useState('');

  // Detail state
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receivedMap, setReceivedMap] = useState<Record<string, number>>({});
  const [comment, setComment] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const selected = transfers.find((t) => t.id === selectedId) ?? null;
  const physicalProducts = products.filter((p) => p.type === 'producto' && p.trackStock);

  const getDiscrepancySummary = (t: StockTransfer) => {
    if (t.status !== 'recibido') return { missing: 0, surplus: 0 };
    let missing = 0;
    let surplus = 0;
    for (const it of t.items) {
      if (it.receivedQty < it.sentQty) missing += it.sentQty - it.receivedQty;
      if (it.receivedQty > it.sentQty) surplus += it.receivedQty - it.sentQty;
    }
    return { missing, surplus };
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = transfers.filter((t) => {
      if (
        q &&
        !`#${t.number}`.includes(q) &&
        !t.origin.toLowerCase().includes(q) &&
        !t.destination.toLowerCase().includes(q) &&
        !t.items.some((i) => i.productName.toLowerCase().includes(q))
      ) {
        return false;
      }
      if (filters.origin && t.origin !== filters.origin) return false;
      if (filters.destination && t.destination !== filters.destination) return false;
      if (filters.status && t.status !== filters.status) return false;
      if (filters.productId && !t.items.some((i) => i.productId === filters.productId)) return false;
      if (filters.discrepancy) {
        const { missing, surplus } = getDiscrepancySummary(t);
        if (filters.discrepancy === 'none' && (missing > 0 || surplus > 0)) return false;
        if (filters.discrepancy === 'any' && missing === 0 && surplus === 0) return false;
        if (filters.discrepancy === 'missing' && missing === 0) return false;
        if (filters.discrepancy === 'surplus' && surplus === 0) return false;
      }
      return true;
    });
    return [...list].sort((a, b) =>
      sort === 'recent'
        ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [transfers, query, filters, sort]);

  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const handlePrintTransfer = (t: StockTransfer) => {
    const rows = t.items
      .map(
        (it) =>
          `<tr><td>${it.productName}</td><td class="num">${it.sentQty}</td><td class="num">${t.status === 'recibido' ? it.receivedQty : '—'}</td></tr>`
      )
      .join('');
    openPrintableDocument(
      `Traspaso #${t.number}`,
      `<p><strong>Origen:</strong> ${t.origin} → <strong>Destino:</strong> ${t.destination}</p>
       <p class="muted">Estado: ${t.status.toUpperCase()} · Enviado por: ${t.sentBy}</p>
       <table><thead><tr><th>Producto</th><th class="num">Enviado</th><th class="num">Recibido</th></tr></thead><tbody>${rows}</tbody></table>`
    );
  };

  /* ---- Crear Traspaso ---- */
  if (view === 'create') {
    const searchHits = physicalProducts.filter(
      (p) =>
        !draftItems.some((d) => d.productId === p.id) &&
        (!prodQuery.trim() ||
          p.name.toLowerCase().includes(prodQuery.toLowerCase()) ||
          p.sku.toLowerCase().includes(prodQuery.toLowerCase()) ||
          p.barcode.includes(prodQuery))
    );

    const submit = (asDraft: boolean) => {
      if (origin === destination || draftItems.length === 0) return;
      const created = createTransfer(origin, destination, draftItems, asDraft, notes.trim() || undefined);
      setDraftItems([]);
      setNotes('');
      setSelectedId(created.id);
      setView('detail');
      onNotify(
        asDraft
          ? `Traspaso #${created.number} guardado como borrador.`
          : `Traspaso #${created.number} enviado de ${origin} a ${destination}.`
      );
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Crear Traspaso</h2>
        </div>

        {/* Origen -> Destino */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="premium-card rounded-2xl p-4">
            <label className="block text-xs font-bold text-carbon-800 mb-1.5">Origen</label>
            <select
              value={origin}
              onChange={(e) => setOrigin(e.target.value as BranchName)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm font-medium"
            >
              {branchList.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
          <div className="hidden sm:flex h-9 w-9 rounded-full bg-white border border-carbon-200 items-center justify-center text-carbon-500">
            <ArrowRight className="h-4 w-4" />
          </div>
          <div className="premium-card rounded-2xl p-4">
            <label className="block text-xs font-bold text-carbon-800 mb-1.5">Destino</label>
            <select
              value={destination}
              onChange={(e) => setDestination(e.target.value as BranchName)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm font-medium"
            >
              {branchList.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {origin === destination && (
          <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2">
            La sucursal de origen y destino deben ser diferentes.
          </p>
        )}

        {/* Productos a Enviar */}
        <div className="premium-card rounded-2xl p-5 space-y-4">
          <h3 className="font-display text-sm font-bold text-carbon-950">Productos a Enviar</h3>
          <ProductSearchDropdown
            value={prodQuery}
            onChange={setProdQuery}
            items={searchHits}
            onSelect={(p) => setDraftItems((prev) => [...prev, { productId: p.id, sentQty: 1 }])}
            renderRight={(p) => (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold tabular-nums shrink-0">
                {getProductTotalStock(p, origin)} unidades
              </span>
            )}
          />

          {draftItems.length > 0 && (
            <div className="border border-carbon-200/80 rounded-xl divide-y divide-carbon-100">
              {draftItems.map((it) => {
                const prod = products.find((p) => p.id === it.productId);
                const maxAvail = prod ? getProductTotalStock(prod, origin) : 999;
                return (
                  <div key={it.productId} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {prod && <ProductAvatar product={prod} size="sm" />}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-carbon-950 truncate">{prod?.name}</p>
                        <p className="text-[11px] text-carbon-500">Disponible en {origin}: {maxAvail}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, maxAvail)}
                        value={it.sentQty}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((x) =>
                              x.productId === it.productId
                                ? { ...x, sentQty: Math.max(1, Number(e.target.value) || 1) }
                                : x
                            )
                          )
                        }
                        className="w-20 rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs font-bold text-center tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setDraftItems((prev) => prev.filter((x) => x.productId !== it.productId))}
                        className="p-1.5 text-carbon-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Notas (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej: Reposición de mostrador"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex items-center justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/15 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={origin === destination || draftItems.length === 0}
            onClick={() => submit(true)}
            className="px-4 py-2 rounded-xl bg-white/15 text-white text-xs font-semibold hover:bg-white/20 disabled:opacity-40 cursor-pointer"
          >
            Guardar Borrador
          </button>
          <button
            type="button"
            disabled={origin === destination || draftItems.length === 0}
            onClick={() => submit(false)}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Enviar Traspaso
          </button>
        </div>
      </div>
    );
  }

  /* ---- Detalle de Traspaso (Página 20) ---- */
  if (view === 'detail' && selected) {
    const statusBadge =
      selected.status === 'recibido'
        ? 'bg-emerald-50 text-emerald-700'
        : selected.status === 'enviado'
          ? 'bg-sky-50 text-sky-700'
          : 'bg-amber-50 text-amber-800';
    const statusLabel =
      selected.status === 'recibido' ? 'Recibido' : selected.status === 'enviado' ? 'Enviado a Destino' : 'Borrador';

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">Traspaso #{selected.number}</h2>
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusBadge}`}>{statusLabel}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selected.status !== 'recibido' && (
              <button
                type="button"
                onClick={() => setDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Eliminar
              </button>
            )}
            <button
              type="button"
              onClick={() => handlePrintTransfer(selected)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Descargar PDF
            </button>
            {selected.status === 'borrador' && (
              <button
                type="button"
                onClick={() => {
                  sendDraftTransfer(selected.id);
                  onNotify(`Traspaso #${selected.number} marcado como Enviado.`);
                }}
                className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                Marcar como Enviado
              </button>
            )}
            {selected.status === 'enviado' && (
              <button
                type="button"
                onClick={() => {
                  const init: Record<string, number> = {};
                  selected.items.forEach((it) => {
                    init[it.productId] = it.sentQty;
                  });
                  setReceivedMap(init);
                  setReceiveOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Recibir Ítems
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className="premium-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-400">Origen</p>
            <p className="text-sm font-bold text-carbon-950 mt-0.5">{selected.origin}</p>
          </div>
          <div className="hidden sm:flex h-8 w-8 rounded-full bg-white border border-carbon-200 items-center justify-center text-carbon-400">
            <ArrowRight className="h-4 w-4" />
          </div>
          <div className="premium-card rounded-2xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-400">Destino</p>
            <p className="text-sm font-bold text-carbon-950 mt-0.5">{selected.destination}</p>
          </div>
        </div>

        <div className="premium-card rounded-2xl overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
              <tr>
                <th className="text-left px-5 py-3 font-semibold">Producto</th>
                <th className="text-right px-5 py-3 font-semibold">Productos Recibidos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {selected.items.map((it) => {
                const prod = products.find((p) => p.id === it.productId);
                return (
                  <tr key={it.productId}>
                    <td className="px-5 py-3 flex items-center gap-3 font-semibold text-carbon-950">
                      {prod && <ProductAvatar product={prod} size="sm" />}
                      {it.productName}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-carbon-700 font-semibold">
                      {it.receivedQty} de {it.sentQty} {it.sentQty === 1 ? 'Unidad' : 'Unidades'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Historial con comentarios */}
        <div className="premium-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-carbon-950">
            <History className="h-4 w-4 text-carbon-500" /> Historial
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!comment.trim()) return;
              addTransferComment(selected.id, comment);
              setComment('');
            }}
            className="flex items-center gap-2"
          >
            <span className="h-8 w-8 rounded-full bg-carbon-950 text-emerald-400 text-xs font-bold flex items-center justify-center shrink-0">
              {CURRENT_USER.charAt(0)}
            </span>
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Añadir un comentario…"
              className="flex-1 rounded-xl border border-carbon-200 px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <button
              type="submit"
              disabled={!comment.trim()}
              className="px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>

          <div className="space-y-3 pl-3 border-l-2 border-carbon-100 ml-4">
            {selected.history.map((h) => (
              <div key={h.id} className="relative pl-4">
                <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-white" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-carbon-900">{h.action}</p>
                  <span className="text-[11px] text-carbon-400">{formatShortDate(h.date)}</span>
                </div>
                <p className="text-[11px] text-carbon-500">
                  {h.user}
                  {h.branch ? ` en ${h.branch}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Modal Recibir Ítems (Página 20) */}
        <ResponsiveModal
          open={receiveOpen}
          onClose={() => setReceiveOpen(false)}
          title="Recibir Ítems"
          subtitle={`Destino: ${selected.destination}`}
          maxWidth="max-w-lg"
          footer={
            <>
              <button
                type="button"
                onClick={() => setReceiveOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  receiveTransfer(selected.id, receivedMap);
                  setReceiveOpen(false);
                  onNotify(`Recepción del Traspaso #${selected.number} confirmada en ${selected.destination}.`);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Confirmar Recepción
              </button>
            </>
          }
        >
          <div className="divide-y divide-carbon-100">
            {selected.items.map((it) => {
              const rec = receivedMap[it.productId] ?? 0;
              const diff = rec - it.sentQty;
              return (
                <div key={it.productId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-bold text-carbon-950">{it.productName}</span>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs">
                      <input
                        type="number"
                        min={0}
                        value={rec}
                        onChange={(e) =>
                          setReceivedMap((m) => ({
                            ...m,
                            [it.productId]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-16 rounded-lg border border-carbon-200 px-2 py-1 text-center font-bold tabular-nums"
                      />
                      <span className="text-carbon-500">de {it.sentQty}</span>
                    </div>
                    {diff < 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold">
                        {Math.abs(diff)} Faltante
                      </span>
                    ) : diff > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold">
                        {diff} Sobrante
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                        Completo
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </ResponsiveModal>

        <ConfirmModal
          open={deleteConfirm}
          onClose={() => setDeleteConfirm(false)}
          title="¿Eliminar traspaso?"
          message={
            selected.status === 'enviado'
              ? `Al eliminar el Traspaso #${selected.number}, se devolverá el stock enviado a ${selected.origin}.`
              : `Se eliminará el borrador del Traspaso #${selected.number}.`
          }
          confirmLabel="Eliminar"
          tone="danger"
          onConfirm={() => {
            deleteTransfer(selected.id);
            setSelectedId(null);
            setView('list');
            onNotify(`Traspaso #${selected.number} eliminado.`);
          }}
        />
      </div>
    );
  }

  /* ---- Lista de Traspasos ---- */
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-carbon-950">Traspasos</h2>
          <p className="text-xs text-carbon-500">Envía productos entre tus sucursales y almacenes con control de recepción.</p>
        </div>
        <button
          type="button"
          onClick={() => setView('create')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Nuevo Traspaso
        </button>
      </div>

      <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar traspasos por número, sucursal o producto…"
            className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
              activeFilterCount > 0
                ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                : 'border-carbon-200 bg-white text-carbon-700'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filtrar {activeFilterCount > 0 && `(${activeFilterCount})`}
          </button>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'recent' | 'oldest')}
            className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold text-carbon-700"
          >
            <option value="recent">Creación (recientes primero)</option>
            <option value="oldest">Creación (antiguos primero)</option>
          </select>
        </div>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-carbon-500">No hay traspasos que coincidan con tu búsqueda.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Traspaso</th>
                  <th className="text-left px-4 py-3 font-semibold">Origen</th>
                  <th className="text-left px-4 py-3 font-semibold">Fecha de Envío</th>
                  <th className="text-left px-4 py-3 font-semibold">Destino</th>
                  <th className="text-left px-4 py-3 font-semibold">Fecha de Recepción</th>
                  <th className="text-left px-4 py-3 font-semibold">Estado</th>
                  <th className="text-left px-4 py-3 font-semibold">Discrepancias</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-100">
                {filtered.map((t) => {
                  const { missing, surplus } = getDiscrepancySummary(t);
                  return (
                    <tr
                      key={t.id}
                      onClick={() => {
                        setSelectedId(t.id);
                        setView('detail');
                      }}
                      className="hover:bg-carbon-50 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-bold text-emerald-700">#{t.number}</td>
                      <td className="px-4 py-3 font-medium text-carbon-900">{t.origin}</td>
                      <td className="px-4 py-3 text-carbon-600">{t.sentAt ? formatShortDate(t.sentAt) : '—'}</td>
                      <td className="px-4 py-3 font-medium text-carbon-900">{t.destination}</td>
                      <td className="px-4 py-3 text-carbon-600">{t.receivedAt ? formatShortDate(t.receivedAt) : '—'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            t.status === 'recibido'
                              ? 'bg-emerald-50 text-emerald-700'
                              : t.status === 'enviado'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {t.status === 'recibido' ? 'Recibido' : t.status === 'enviado' ? 'Enviado a Destino' : 'Borrador'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {missing > 0 ? (
                          <span className="text-rose-600 font-semibold">{missing} faltante(s)</span>
                        ) : surplus > 0 ? (
                          <span className="text-sky-600 font-semibold">{surplus} sobrante(s)</span>
                        ) : (
                          <span className="text-carbon-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Filter Drawer Traspasos (Página 21) */}
      <FilterDrawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        activeCount={activeFilterCount}
        onClear={() => setFilters({ origin: '', destination: '', status: '', discrepancy: '', productId: '' })}
      >
        <div className="bg-white rounded-2xl p-4 space-y-3 border border-carbon-950/[0.06]">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Origen</label>
            <select
              value={filters.origin}
              onChange={(e) => setFilters((f) => ({ ...f, origin: e.target.value }))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            >
              <option value="">Todas las Sucursales</option>
              {branchList.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Destino</label>
            <select
              value={filters.destination}
              onChange={(e) => setFilters((f) => ({ ...f, destination: e.target.value }))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            >
              <option value="">Todas las Sucursales</option>
              {branchList.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Producto</label>
            <select
              value={filters.productId}
              onChange={(e) => setFilters((f) => ({ ...f, productId: e.target.value }))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            >
              <option value="">Todos los Productos</option>
              {physicalProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <p className="text-xs font-bold text-carbon-900">Estado</p>
          <div className="flex flex-wrap gap-2">
            {(['borrador', 'enviado', 'recibido'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, status: f.status === st ? '' : st }))}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border capitalize cursor-pointer ${
                  filters.status === st ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white text-carbon-700 border-carbon-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <p className="text-xs font-bold text-carbon-900">Discrepancias</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { v: 'none', l: 'Sin discrepancias' },
                { v: 'any', l: 'Con discrepancias' },
                { v: 'missing', l: 'Con faltantes' },
                { v: 'surplus', l: 'Con sobrantes' },
              ] as const
            ).map((d) => (
              <button
                key={d.v}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, discrepancy: f.discrepancy === d.v ? '' : d.v }))}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  filters.discrepancy === d.v
                    ? 'bg-carbon-950 text-white border-carbon-950'
                    : 'bg-white text-carbon-700 border-carbon-200'
                }`}
              >
                {d.l}
              </button>
            ))}
          </div>
        </div>
      </FilterDrawer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-módulo B: Ajustes de Stock y Conteos (Páginas 22–26)            */
/* ------------------------------------------------------------------ */

function AdjustmentsSection({ onNotify }: { onNotify: (msg: string) => void }) {
  const {
    products,
    adjustments,
    createAdjustment,
    confirmDraftAdjustment,
    deleteAdjustment,
    addAdjustmentComment,
    updateAdjustmentNotes,
  } = useInventory();
  const { branchList, defaultBranch } = useTenantBranches();
  const { activeUser, hasPermission, tickets, general } = usePreferences();
  const canViewCost = hasPermission('productos.ver_costo');
  const currentUserLabel = activeUser
    ? `${activeUser.firstName} ${activeUser.lastName}`.trim() || activeUser.email
    : CURRENT_USER;

  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [createKind, setCreateKind] = useState<StockAdjustment['kind']>('entrada');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // List state
  const [tab, setTab] = useState<'todos' | 'conteo' | 'entrada' | 'salida'>('todos');
  const [query, setQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<'all' | BranchName>('all');
  const [menuOpen, setMenuOpen] = useState(false);

  // Create form state
  const [branch, setBranch] = useState<BranchName>(defaultBranch);
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [prodQuery, setProdQuery] = useState('');
  const [draftItems, setDraftItems] = useState<{ productId: string; qty: number }[]>([]);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  // Detail state
  const [moreOpen, setMoreOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [comment, setComment] = useState('');
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState('');

  const physicalProducts = products.filter((p) => p.type === 'producto' && p.trackStock);
  const selected = adjustments.find((a) => a.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return adjustments.filter((a) => {
      if (tab !== 'todos' && a.kind !== tab) return false;
      if (branchFilter !== 'all' && a.branch !== branchFilter) return false;
      if (
        q &&
        !`#${a.number}`.includes(q) &&
        !a.reason.toLowerCase().includes(q) &&
        !a.items.some((i) => i.productName.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [adjustments, tab, branchFilter, query]);

  const openCreate = (kind: StockAdjustment['kind']) => {
    setCreateKind(kind);
    setReason(kind === 'conteo' ? 'Conteo físico' : kind === 'entrada' ? ADJUSTMENT_REASONS_IN[0] : ADJUSTMENT_REASONS_OUT[0]);
    setDraftItems([]);
    setNotes('');
    setProdQuery('');
    setView('create');
  };

  /* ---- Crear Entrada / Salida / Conteo ---- */
  if (view === 'create') {
    const searchHits = physicalProducts.filter(
      (p) =>
        !draftItems.some((d) => d.productId === p.id) &&
        (!prodQuery.trim() ||
          p.name.toLowerCase().includes(prodQuery.toLowerCase()) ||
          p.sku.toLowerCase().includes(prodQuery.toLowerCase()))
    );

    const titleMap = {
      entrada: 'Nueva Entrada',
      salida: 'Nueva Salida',
      conteo: 'Nuevo Conteo',
    };
    const subTitleMap = {
      entrada: 'Productos a Ingresar',
      salida: 'Productos a Egresar',
      conteo: 'Productos a Contar',
    };

    const submit = (asDraft: boolean) => {
      if (draftItems.length === 0) return;
      const created = createAdjustment(createKind, branch, reason, draftItems, asDraft, notes.trim() || undefined);
      setSelectedId(created.id);
      setView('detail');
      onNotify(
        asDraft
          ? `Borrador #${created.number} guardado.`
          : `${titleMap[createKind]} #${created.number} confirmada y aplicada a ${branch}.`
      );
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">{titleMap[createKind]}</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 premium-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-carbon-950">{subTitleMap[createKind]}</h3>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer"
              >
                <ScanBarcode className="h-3.5 w-3.5" /> Escanear (+1)
              </button>
            </div>
            <ProductSearchDropdown
              value={prodQuery}
              onChange={setProdQuery}
              placeholder="Buscar productos…"
              items={searchHits}
              maxItems={5}
              onSelect={(p) => {
                const st = getProductTotalStock(p, branch);
                setDraftItems((prev) => [
                  ...prev,
                  { productId: p.id, qty: createKind === 'conteo' ? st : 1 },
                ]);
              }}
              renderRight={(p) => (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold tabular-nums shrink-0">
                  {getProductTotalStock(p, branch)} unidades
                </span>
              )}
              footer={
                <button
                  type="button"
                  onClick={() => setQuickCreateOpen(true)}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50/50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Crear producto
                </button>
              }
            />

            {draftItems.length > 0 && (
              <div className="border border-carbon-200/80 rounded-xl divide-y divide-carbon-100">
                {draftItems.map((it) => {
                  const prod = products.find((p) => p.id === it.productId);
                  const sys = prod ? getProductTotalStock(prod, branch) : 0;
                  const diff = it.qty - sys;
                  return (
                    <div key={it.productId} className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {prod && <ProductAvatar product={prod} size="sm" />}
                        <div>
                          <p className="text-xs font-bold text-carbon-950">{prod?.name}</p>
                          <p className="text-[11px] text-carbon-500">Stock actual en {branch}: {sys}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="text-right">
                          <label className="block text-[10px] text-carbon-400">
                            {createKind === 'conteo' ? 'Recuento físico' : 'Cantidad'}
                          </label>
                          <input
                            type="number"
                            min={createKind === 'conteo' ? 0 : 1}
                            value={it.qty}
                            onChange={(e) =>
                              setDraftItems((prev) =>
                                prev.map((x) =>
                                  x.productId === it.productId
                                    ? { ...x, qty: Math.max(0, Number(e.target.value) || 0) }
                                    : x
                                )
                              )
                            }
                            className="w-20 rounded-lg border border-carbon-200 px-2.5 py-1 text-xs font-bold text-center tabular-nums"
                          />
                        </div>
                        {createKind === 'conteo' && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              diff > 0
                                ? 'bg-sky-50 text-sky-700'
                                : diff < 0
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {diff > 0 ? `+${diff} Sobr.` : diff < 0 ? `${diff} Falt.` : 'Exacto'}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setDraftItems((prev) => prev.filter((x) => x.productId !== it.productId))}
                          className="p-1 text-carbon-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel derecho */}
          <div className="premium-card rounded-2xl p-5 space-y-4 h-fit">
            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1.5">
                {createKind === 'entrada' ? 'Destino' : 'Ubicación'}
              </label>
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value as BranchName)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            {createKind !== 'conteo' && (
              <div>
                <label className="block text-xs font-bold text-carbon-800 mb-1.5">Motivo del Ajuste</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
                >
                  {(createKind === 'entrada' ? ADJUSTMENT_REASONS_IN : ADJUSTMENT_REASONS_OUT).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1.5">Notas</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No hay ninguna nota"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex items-center justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/15 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={draftItems.length === 0}
            onClick={() => submit(true)}
            className="px-4 py-2 rounded-xl bg-white/15 text-white text-xs font-semibold hover:bg-white/20 disabled:opacity-40 cursor-pointer"
          >
            Guardar Borrador
          </button>
          <button
            type="button"
            disabled={draftItems.length === 0}
            onClick={() => submit(false)}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Confirmar {createKind === 'conteo' ? 'Conteo' : createKind === 'entrada' ? 'Entrada' : 'Salida'}
          </button>
        </div>

        <QuickCreateProductModal
          open={quickCreateOpen}
          onClose={() => setQuickCreateOpen(false)}
          onCreated={(p) => {
            setDraftItems((prev) => [...prev, { productId: p.id, qty: 1 }]);
            onNotify(`Producto "${p.name}" creado y añadido.`);
          }}
        />
        <BarcodeScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          title={`Escanear para ${titleMap[createKind]}`}
          onDetected={(rawCode) => {
            const clean = rawCode.trim().toLowerCase();
            const match = physicalProducts.find(
              (p) => p.barcode?.toLowerCase() === clean || p.sku?.toLowerCase() === clean
            );
            if (!match) {
              onNotify(`Código "${rawCode}" no encontrado en productos con seguimiento de stock.`);
              return;
            }
            setDraftItems((prev) => {
              const idx = prev.findIndex((d) => d.productId === match.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
                return next;
              }
              return [...prev, { productId: match.id, qty: 1 }];
            });
            onNotify(`+1 ${match.name} escaneado.`);
          }}
        />
      </div>
    );
  }

  /* ---- Detalle de Conteo / Ajuste (Páginas 25–26) ---- */
  if (view === 'detail' && selected) {
    const labelKind = selected.kind === 'conteo' ? 'Conteo' : selected.kind === 'entrada' ? 'Entrada' : 'Salida';
    let faltantes = 0;
    let sobrantes = 0;
    let diffMoney = 0;

    selected.items.forEach((it) => {
      const delta =
        selected.kind === 'conteo'
          ? it.deltaOrCountedQty - it.systemQty
          : selected.kind === 'entrada'
            ? it.deltaOrCountedQty
            : -it.deltaOrCountedQty;
      if (delta < 0) faltantes += Math.abs(delta);
      if (delta > 0) sobrantes += delta;
      diffMoney += delta * it.unitCost;
    });

    const handlePrint = (ticket = false) => {
      const rows = selected.items
        .map(
          (it) =>
            `<tr><td>${it.productName}</td><td class="num">${
              selected.kind === 'conteo' ? `${it.deltaOrCountedQty} de ${it.systemQty}` : it.deltaOrCountedQty
            }</td></tr>`
        )
        .join('');
      const diffText = canViewCost ? ` · <strong>Diferencia:</strong> ${formatMXN(diffMoney)}` : '';
      if (ticket) {
        const thermalBody = `
          <div style="text-align:center;margin-bottom:8px;">
            <div style="font-weight:800;font-size:13px;">${general.businessName || 'PuntualPOS'}</div>
            <div style="font-size:11px;font-weight:700;">${labelKind} #${selected.number}</div>
            <div style="font-size:10px;color:#555;">${selected.branch} · ${selected.status}</div>
          </div>
          <div style="border-top:1px dashed #333;margin:6px 0;"></div>
          <table style="width:100%;font-size:11px;border-collapse:collapse;">
            <thead><tr><th style="text-align:left;">Producto</th><th style="text-align:right;">Cant.</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div style="border-top:1px dashed #333;margin:6px 0;"></div>
          <div style="font-size:11px;">
            <div>Faltantes: <strong>${faltantes}</strong> · Sobrantes: <strong>${sobrantes}</strong></div>
            ${canViewCost ? `<div>Diferencia: <strong>${formatMXN(diffMoney)}</strong></div>` : ''}
          </div>
        `;
        openThermalTicketDocument(`Ticket ${labelKind} #${selected.number}`, thermalBody, {
          paperWidthMm: tickets.paperWidthMm,
        });
        return;
      }
      openPrintableDocument(
        `${labelKind} #${selected.number}`,
        `<p><strong>Ubicación:</strong> ${selected.branch} · <strong>Estado:</strong> ${selected.status}</p>
         <table><thead><tr><th>Producto</th><th class="num">Recuento / Cant.</th></tr></thead><tbody>${rows}</tbody></table>
         <p><strong>Faltantes:</strong> ${faltantes} · <strong>Sobrantes:</strong> ${sobrantes}${diffText}</p>`
      );
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">
              {labelKind} #{selected.number}
            </h2>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                selected.status === 'confirmado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
              }`}
            >
              {selected.status === 'confirmado' ? 'Confirmado' : 'Borrador'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Más Acciones <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {moreOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMoreOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-44 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setDeleteConfirm(true);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </button>
                  </div>
                </>
              )}
            </div>

            {selected.status === 'borrador' && (
              <button
                type="button"
                onClick={() => {
                  confirmDraftAdjustment(selected.id);
                  onNotify(`${labelKind} #${selected.number} confirmado.`);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Confirmar {labelKind}
              </button>
            )}

            <button
              type="button"
              onClick={() => handlePrint(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Imprimir Ticket
            </button>
            <button
              type="button"
              onClick={() => handlePrint(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Descargar PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <div className="premium-card rounded-2xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-5 py-3 font-semibold">Producto</th>
                    <th className="text-center px-4 py-3 font-semibold">Recuento</th>
                    <th className="text-right px-5 py-3 font-semibold">Discrepancias</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {selected.items.map((it) => {
                    const prod = products.find((p) => p.id === it.productId);
                    const delta =
                      selected.kind === 'conteo'
                        ? it.deltaOrCountedQty - it.systemQty
                        : selected.kind === 'entrada'
                          ? it.deltaOrCountedQty
                          : -it.deltaOrCountedQty;
                    return (
                      <tr key={it.productId}>
                        <td className="px-5 py-3 flex items-center gap-3">
                          {prod && <ProductAvatar product={prod} size="sm" />}
                          <div>
                            <p className="font-bold text-carbon-950">{it.productName}</p>
                            <p className="text-[11px] text-carbon-500 tabular-nums">{formatMXN(it.unitPrice)}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold tabular-nums text-carbon-700">
                          {selected.kind === 'conteo' ? `${it.deltaOrCountedQty} de ${it.systemQty}` : it.deltaOrCountedQty}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {delta > 0 ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-bold">
                              {delta} Sobrantes
                            </span>
                          ) : delta < 0 ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold">
                              {Math.abs(delta)} Faltantes
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                              Sin diferencia
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className={`grid ${canViewCost ? 'grid-cols-3' : 'grid-cols-2'} gap-4 px-5 py-4 bg-carbon-50/70 border-t border-carbon-100`}>
                <div>
                  <p className="text-[11px] text-carbon-500">Faltantes</p>
                  <p className="text-lg font-extrabold text-carbon-950 tabular-nums">{faltantes}</p>
                </div>
                <div>
                  <p className="text-[11px] text-carbon-500">Sobrantes</p>
                  <p className="text-lg font-extrabold text-carbon-950 tabular-nums">{sobrantes}</p>
                </div>
                {canViewCost && (
                  <div>
                    <p className="text-[11px] text-carbon-500">Diferencia</p>
                    <p className="text-lg font-extrabold text-carbon-950 tabular-nums">
                      {formatMXN(Math.abs(diffMoney))}{' '}
                      <span className={`text-xs font-bold ${diffMoney >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {diffMoney >= 0 ? '↑ ganancia' : '↓ pérdida'}
                      </span>
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Historial */}
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-carbon-950">
                <History className="h-4 w-4 text-carbon-500" /> Historial
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!comment.trim()) return;
                  addAdjustmentComment(selected.id, comment);
                  setComment('');
                }}
                className="flex items-center gap-2"
              >
                <span
                  title={currentUserLabel}
                  className="h-8 w-8 rounded-full bg-carbon-950 text-emerald-400 text-xs font-bold flex items-center justify-center shrink-0"
                >
                  {currentUserLabel.charAt(0).toUpperCase()}
                </span>
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Añadir un comentario…"
                  className="flex-1 rounded-xl border border-carbon-200 px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={!comment.trim()}
                  className="px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
              <div className="space-y-3 pl-3 border-l-2 border-carbon-100 ml-4">
                {selected.history.map((h) => (
                  <div key={h.id} className="relative pl-4">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-white" />
                    <div className="flex justify-between gap-2">
                      <p className="text-xs font-bold text-carbon-900">{h.action}</p>
                      <span className="text-[11px] text-carbon-400">{formatShortDate(h.date)}</span>
                    </div>
                    <p className="text-[11px] text-carbon-500">
                      {h.user}
                      {h.branch ? ` en ${h.branch}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-4 h-fit">
            <div>
              <p className="text-xs font-bold text-carbon-900">Ubicación</p>
              <p className="text-xs text-carbon-600 mt-1">{selected.branch}</p>
            </div>
            <div className="border-t border-carbon-100 pt-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-carbon-900">Notas</p>
                <button
                  type="button"
                  onClick={() => {
                    setNotesDraft(selected.notes || '');
                    setEditingNotes((v) => !v);
                  }}
                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  {editingNotes ? 'Cerrar' : 'Editar'}
                </button>
              </div>
              {editingNotes ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      updateAdjustmentNotes(selected.id, notesDraft);
                      setEditingNotes(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                  >
                    Guardar nota
                  </button>
                </div>
              ) : (
                <p className="text-xs text-carbon-500 mt-1">{selected.notes || 'No hay ninguna nota'}</p>
              )}
            </div>
          </div>
        </div>

        <ConfirmModal
          open={deleteConfirm}
          onClose={() => setDeleteConfirm(false)}
          title={`¿Deseas eliminar este ${labelKind.toLowerCase()}?`}
          message="Se modificarán en tu inventario las existencias de este ajuste para revertirlo. No podrás deshacer esta acción."
          confirmLabel="Eliminar"
          tone="danger"
          onConfirm={() => {
            deleteAdjustment(selected.id);
            setSelectedId(null);
            setView('list');
            onNotify(`${labelKind} #${selected.number} eliminado y existencias actualizadas.`);
          }}
        />
      </div>
    );
  }

  /* ---- Lista de Ajustes ---- */
  const conteosCount = adjustments.filter((a) => a.kind === 'conteo').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-carbon-950">Ajustes de Stock</h2>
          <p className="text-xs text-carbon-500">Registra entradas, salidas y conteos físicos de inventario.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openCreate('conteo')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600" /> Nuevo Conteo de Stock
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 transition-colors cursor-pointer"
            >
              Nueva Entrada o Salida <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-64 z-30 rounded-2xl bg-white shadow-2xl ring-1 ring-carbon-950/10 p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      openCreate('entrada');
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <ArrowUp className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nueva Entrada de Stock</span>
                      <span className="block text-[11px] text-carbon-500">Ingresa stock recibido</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      openCreate('salida');
                    }}
                    className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                  >
                    <ArrowDown className="h-4 w-4 text-rose-600 mt-0.5 shrink-0" />
                    <span>
                      <span className="block text-xs font-bold text-carbon-950">Nueva Salida de Stock</span>
                      <span className="block text-[11px] text-carbon-500">Retira stock de tu inventario</span>
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="premium-card rounded-2xl p-3 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por producto, categoría, SKU o código de barras…"
              className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value as 'all' | BranchName)}
            className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold text-carbon-700"
          >
            <option value="all">Todas las Sucursales</option>
            {branchList.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'conteo', label: `Conteos (${conteosCount})` },
              { id: 'entrada', label: 'Entradas' },
              { id: 'salida', label: 'Salidas' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === t.id ? 'bg-carbon-950 text-white' : 'text-carbon-600 hover:bg-carbon-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-carbon-500">Sin ajustes registrados en esta vista.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Ajuste</th>
                  <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                  <th className="text-left px-4 py-3 font-semibold">Ubicación</th>
                  <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                  <th className="text-right px-4 py-3 font-semibold">Ajustes de Stock</th>
                  <th className="text-left px-4 py-3 font-semibold">Estado</th>
                  <th className="text-left px-4 py-3 font-semibold">Motivo</th>
                  <th className="text-left px-4 py-3 font-semibold">Realizado Por</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-carbon-100">
                {filtered.map((a) => {
                  const totalUnits = a.items.reduce(
                    (acc, it) =>
                      acc +
                      (a.kind === 'conteo' ? Math.abs(it.deltaOrCountedQty - it.systemQty) : it.deltaOrCountedQty),
                    0
                  );
                  return (
                    <tr
                      key={a.id}
                      onClick={() => {
                        setSelectedId(a.id);
                        setView('detail');
                      }}
                      className="hover:bg-carbon-50 cursor-pointer"
                    >
                      <td className="px-4 py-3 font-bold text-emerald-700">#{a.number}</td>
                      <td className="px-4 py-3 text-carbon-600">{formatShortDate(a.date)}</td>
                      <td className="px-4 py-3 font-medium text-carbon-900">{a.branch}</td>
                      <td className="px-4 py-3 capitalize font-semibold text-sky-700">{a.kind}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-carbon-950">{totalUnits}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            a.status === 'confirmado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {a.status === 'confirmado' ? 'Confirmado' : 'Borrador'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-carbon-600">{a.reason}</td>
                      <td className="px-4 py-3 text-carbon-500">{a.user}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-módulo C: Órdenes de Fabricación (Páginas 27–36)                */
/* ------------------------------------------------------------------ */

function ManufacturingSection({
  onNotify,
  onGoToProduct,
}: {
  onNotify: (msg: string) => void;
  onGoToProduct?: (productId: string) => void;
}) {
  const {
    products,
    manufacturingOrders,
    createManufacturingOrder,
    startManufacturingOrder,
    finishManufacturingOrder,
    cancelManufacturingOrder,
    deleteManufacturingOrder,
    addManufacturingComment,
  } = useInventory();
  const { branchList, defaultBranch } = useTenantBranches();
  const { productPrefs, activeUser } = usePreferences();
  const currentUserLabel = activeUser
    ? `${activeUser.firstName} ${activeUser.lastName}`.trim() || activeUser.email
    : CURRENT_USER;

  const [view, setView] = useState<'list' | 'create' | 'detail'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<'all' | BranchName>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ManufacturingOrder['status']>('all');
  const [sort, setSort] = useState<'recent' | 'oldest'>('recent');

  // Create state
  const [targetProductId, setTargetProductId] = useState('');
  const [qtyToProduce, setQtyToProduce] = useState(1);
  const [mfgBranch, setMfgBranch] = useState<BranchName>(
    productPrefs.defaultManufacturingBranch && branchList.includes(productPrefs.defaultManufacturingBranch)
      ? productPrefs.defaultManufacturingBranch
      : defaultBranch
  );
  const [inputs, setInputs] = useState<{ productId: string; unitQty: number }[]>([]);
  const [notes, setNotes] = useState('');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);

  // Detail state
  const [moreOpen, setMoreOpen] = useState(false);
  const [startConfirmOpen, setStartConfirmOpen] = useState(false);
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [finishMode, setFinishMode] = useState<'total' | 'partial'>('total');
  const [partialQty, setPartialQty] = useState(1);
  const [comment, setComment] = useState('');
  const [quickViewProduct, setQuickViewProduct] = useState<InventoryProduct | null>(null);

  const physicalProducts = products.filter((p) => p.type === 'producto');
  const selected = manufacturingOrders.find((o) => o.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = manufacturingOrders.filter((o) => {
      if (branchFilter !== 'all' && o.branch !== branchFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (q && !o.productName.toLowerCase().includes(q) && !`#${o.number}`.includes(q)) return false;
      return true;
    });
    return [...list].sort((a, b) =>
      sort === 'recent'
        ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [manufacturingOrders, query, branchFilter, statusFilter, sort]);

  const statusMeta: Record<ManufacturingOrder['status'], { label: string; cls: string }> = {
    no_iniciado: { label: 'No Iniciado', cls: 'bg-amber-50 text-amber-800' },
    en_proceso: { label: 'En Proceso', cls: 'bg-sky-50 text-sky-700' },
    fabricado: { label: 'Fabricado', cls: 'bg-emerald-50 text-emerald-700' },
    cancelado: { label: 'Cancelado', cls: 'bg-rose-50 text-rose-700' },
  };

  /* ---- Nueva Fabricación (Páginas 27–29) ---- */
  if (view === 'create') {
    const targetProduct = products.find((p) => p.id === targetProductId);
    const availableInputs = physicalProducts.filter((p) => p.id !== targetProductId);

    const maxProducible =
      inputs.length === 0
        ? 0
        : Math.min(
            ...inputs.map((inp) => {
              const p = products.find((x) => x.id === inp.productId);
              const avail = p ? getProductTotalStock(p, mfgBranch) : 0;
              return inp.unitQty > 0 ? Math.floor(avail / inp.unitQty) : 0;
            })
          );

    const selectTarget = (pid: string) => {
      setTargetProductId(pid);
      const p = products.find((x) => x.id === pid);
      if (p?.manufacturingRecipe?.length) {
        setInputs(p.manufacturingRecipe.map((r) => ({ productId: r.productId, unitQty: r.quantity })));
      } else {
        setInputs([]);
      }
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Nueva Fabricación</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-carbon-950">Producto a Fabricar</h3>
                <button
                  type="button"
                  onClick={() => setQuickCreateOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Crear Producto
                </button>
              </div>

              {!targetProduct ? (
                <div className="space-y-2">
                  <select
                    value={targetProductId}
                    onChange={(e) => selectTarget(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2.5 text-xs font-medium"
                  >
                    <option value="">Selecciona el producto a fabricar…</option>
                    {physicalProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({getProductTotalStock(p, mfgBranch)} uds en {mfgBranch})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-carbon-50 border border-carbon-200/70">
                    <div className="flex items-center gap-3">
                      <ProductAvatar product={targetProduct} />
                      <div>
                        <p className="text-sm font-bold text-carbon-950">{targetProduct.name}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-carbon-500">Cantidad a fabricar:</span>
                          <input
                            type="number"
                            min={1}
                            value={qtyToProduce}
                            onChange={(e) => setQtyToProduce(Math.max(1, Number(e.target.value) || 1))}
                            className="w-20 rounded-lg border border-carbon-200 bg-white px-2.5 py-1 text-xs font-bold text-center tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetProductId('');
                        setInputs([]);
                      }}
                      className="p-2 text-carbon-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {inputs.length > 0 && (
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          maxProducible >= qtyToProduce ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                      <span className={maxProducible >= qtyToProduce ? 'text-emerald-700' : 'text-rose-600'}>
                        {maxProducible >= qtyToProduce
                          ? `Insumos suficientes para fabricar ${maxProducible} unidades`
                          : `Insumos insuficientes en ${mfgBranch} (máximo actual: ${maxProducible} uds)`}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Insumos */}
            <div className="premium-card rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-carbon-950">Insumos de Fabricación</h3>
              {!targetProduct ? (
                <p className="text-xs text-carbon-400 text-center py-6">
                  Elige el producto a fabricar para ver o configurar los insumos
                </p>
              ) : (
                <>
                  {inputs.length > 0 && (
                    <div className="divide-y divide-carbon-100 border border-carbon-200/70 rounded-xl overflow-hidden">
                      {inputs.map((inp, idx) => (
                        <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-3.5 py-2.5">
                          <select
                            value={inp.productId}
                            onChange={(e) =>
                              setInputs((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, productId: e.target.value } : x))
                              )
                            }
                            className="flex-1 min-w-[160px] rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs font-medium"
                          >
                            {availableInputs.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({getProductTotalStock(p, mfgBranch)} disp.)
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className="text-carbon-400">Unit:</span>
                            <input
                              type="number"
                              min={0.1}
                              step="0.1"
                              value={inp.unitQty}
                              onChange={(e) =>
                                setInputs((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, unitQty: Math.max(0.1, Number(e.target.value) || 1) } : x
                                  )
                                )
                              }
                              className="w-16 rounded-lg border border-carbon-200 px-2 py-1 text-center font-bold tabular-nums"
                            />
                          </div>
                          <span className="text-xs font-bold text-carbon-900 tabular-nums w-16 text-right">
                            Total: {inp.unitQty * qtyToProduce}
                          </span>
                          <button
                            type="button"
                            onClick={() => setInputs((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-carbon-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={availableInputs.length === 0}
                    onClick={() => setInputs((prev) => [...prev, { productId: availableInputs[0].id, unitQty: 1 }])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Agregar Insumo
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-4 h-fit">
            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1.5">Ubicación de Fabricación</label>
              <select
                value={mfgBranch}
                onChange={(e) => setMfgBranch(e.target.value as BranchName)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1.5">Notas</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="No hay ninguna nota"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex items-center justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/15 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!targetProductId || inputs.length === 0}
            onClick={() => {
              const created = createManufacturingOrder(
                targetProductId,
                qtyToProduce,
                mfgBranch,
                inputs,
                notes.trim() || undefined
              );
              setSelectedId(created.id);
              setView('detail');
              onNotify(`¡Éxito! Nueva Orden de Fabricación #${created.number} creada.`);
            }}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Crear Orden
          </button>
        </div>

        <QuickCreateProductModal
          open={quickCreateOpen}
          onClose={() => setQuickCreateOpen(false)}
          onCreated={(p) => {
            selectTarget(p.id);
            onNotify(`Producto "${p.name}" creado.`);
          }}
        />
      </div>
    );
  }

  /* ---- Detalle de Fabricación (Páginas 30–35) ---- */
  if (view === 'detail' && selected) {
    const prod = products.find((p) => p.id === selected.productId);
    const st = statusMeta[selected.status];
    const inputsAvailable = selected.inputs.every((inp) => {
      const p = products.find((x) => x.id === inp.productId);
      return (p ? getProductTotalStock(p, selected.branch) : 0) >= inp.unitQty * selected.quantityToProduce;
    });

    const handlePrint = () => {
      const rows = selected.inputs
        .map(
          (i) =>
            `<tr><td>${i.productName}</td><td class="num">${i.unitQty}</td><td class="num">${i.unitQty * selected.quantityToProduce}</td></tr>`
        )
        .join('');
      openPrintableDocument(
        `Orden de Fabricación #${selected.number}`,
        `<p><strong>Producto:</strong> ${selected.productName} (${selected.quantityToProduce} uds) · <strong>Sucursal:</strong> ${selected.branch}</p>
         <p class="muted">Estado: ${st.label}</p>
         <table><thead><tr><th>Insumo</th><th class="num">Cant. Unitaria</th><th class="num">Cant. Total</th></tr></thead><tbody>${rows}</tbody></table>`
      );
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">Fabricación #{selected.number}</h2>
          </div>

          <div className="flex items-center gap-2">
            {(selected.status === 'no_iniciado' || selected.status === 'en_proceso') && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                >
                  Más Acciones <ChevronDown className="h-3.5 w-3.5" />
                </button>
                {moreOpen && (
                  <>
                    <div className="fixed inset-0 z-20" onClick={() => setMoreOpen(false)} />
                    <div className="absolute right-0 mt-1.5 w-48 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1">
                      {selected.status === 'no_iniciado' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            deleteManufacturingOrder(selected.id);
                            setSelectedId(null);
                            setView('list');
                            onNotify(`Fabricación #${selected.number} eliminada.`);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Eliminar Fabricación
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreOpen(false);
                            cancelManufacturingOrder(selected.id);
                            onNotify(`Fabricación #${selected.number} cancelada e insumos devueltos.`);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Cancelar Fabricación
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Descargar PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            {/* Producto a fabricar */}
            <div className="premium-card rounded-2xl p-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {prod && <ProductAvatar product={prod} />}
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-carbon-400">Producto a Fabricar</p>
                  <p className="text-sm font-bold text-carbon-950">{selected.productName}</p>
                  <p className="text-xs text-carbon-500">
                    {selected.quantityToProduce} {selected.quantityToProduce === 1 ? 'Unidad' : 'Unidades'}
                  </p>
                </div>
              </div>
              {prod && (
                <button
                  type="button"
                  onClick={() => setQuickViewProduct(prod)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-carbon-200 text-xs font-semibold text-carbon-600 hover:bg-carbon-50 cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" /> Ver Producto
                </button>
              )}
            </div>

            {/* Insumos */}
            <div className="premium-card rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-carbon-100 font-display text-sm font-bold text-carbon-950">
                Insumos de Fabricación
              </div>
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-semibold">Insumo</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Cantidad Unitaria</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Cantidad Total</th>
                    <th className="w-10 px-4" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {selected.inputs.map((inp) => {
                    const inpProd = products.find((p) => p.id === inp.productId);
                    return (
                      <tr key={inp.productId}>
                        <td className="px-5 py-3 flex items-center gap-2.5 font-semibold text-carbon-950">
                          {inpProd && <ProductAvatar product={inpProd} size="sm" />}
                          {inp.productName}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-carbon-700">{inp.unitQty}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-carbon-950">
                          {inp.unitQty * selected.quantityToProduce}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {inpProd && (
                            <button
                              type="button"
                              onClick={() => setQuickViewProduct(inpProd)}
                              title="Ver Producto"
                              className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-950 hover:bg-carbon-100 cursor-pointer"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Historial */}
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 font-display text-sm font-bold text-carbon-950">
                <History className="h-4 w-4 text-carbon-500" /> Historial
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!comment.trim()) return;
                  addManufacturingComment(selected.id, comment);
                  setComment('');
                }}
                className="flex items-center gap-2"
              >
                <span
                  title={currentUserLabel}
                  className="h-8 w-8 rounded-full bg-carbon-950 text-emerald-400 text-xs font-bold flex items-center justify-center shrink-0"
                >
                  {currentUserLabel.charAt(0).toUpperCase()}
                </span>
                <input
                  type="text"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Añadir un comentario…"
                  className="flex-1 rounded-xl border border-carbon-200 px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={!comment.trim()}
                  className="px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
              <div className="space-y-3 pl-3 border-l-2 border-carbon-100 ml-4">
                {selected.history.map((h) => (
                  <div key={h.id} className="relative pl-4">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-white" />
                    <div className="flex justify-between gap-2">
                      <p className="text-xs font-bold text-carbon-900">{h.action}</p>
                      <span className="text-[11px] text-carbon-400">{formatShortDate(h.date)}</span>
                    </div>
                    <p className="text-[11px] text-carbon-500">
                      {h.user}
                      {h.branch ? ` en ${h.branch}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Panel lateral derecho */}
          <div className="space-y-4">
            <div className="premium-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-carbon-900">Estado</span>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${st.cls}`}>{st.label}</span>
              </div>

              {selected.status === 'no_iniciado' && (
                <>
                  <button
                    type="button"
                    disabled={!inputsAvailable && !productPrefs.allowOutOfStockInputs}
                    onClick={() => setStartConfirmOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" /> Iniciar Fabricación
                  </button>
                  <p className={`text-[11px] font-medium flex items-center gap-1.5 ${inputsAvailable ? 'text-emerald-700' : productPrefs.allowOutOfStockInputs ? 'text-amber-700' : 'text-rose-600'}`}>
                    <span className={`h-2 w-2 rounded-full ${inputsAvailable ? 'bg-emerald-500' : productPrefs.allowOutOfStockInputs ? 'bg-amber-500' : 'bg-rose-500'}`} />
                    {inputsAvailable
                      ? 'Insumos disponibles para iniciar'
                      : productPrefs.allowOutOfStockInputs
                        ? 'Faltan insumos, pero Preferencias permite fabricar sin stock'
                        : 'Faltan insumos en esta sucursal'}
                  </p>
                </>
              )}

              {selected.status === 'en_proceso' && (
                <button
                  type="button"
                  onClick={() => {
                    setFinishMode('total');
                    setPartialQty(selected.quantityToProduce);
                    setFinishModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Finalizar Fabricación
                </button>
              )}
            </div>

            <div className="premium-card rounded-2xl p-5 divide-y divide-carbon-100 text-xs space-y-3">
              <div>
                <p className="font-bold text-carbon-900">Fecha de Inicio</p>
                <p className="text-carbon-500 mt-0.5">{selected.startedAt ? formatShortDate(selected.startedAt) : '—'}</p>
              </div>
              <div className="pt-3">
                <p className="font-bold text-carbon-900">Fecha de Finalización</p>
                <p className="text-carbon-500 mt-0.5">{selected.finishedAt ? formatShortDate(selected.finishedAt) : '—'}</p>
              </div>
              <div className="pt-3">
                <p className="font-bold text-carbon-900">Total Fabricados</p>
                <p className="text-carbon-700 font-semibold mt-0.5 tabular-nums">
                  {selected.producedQuantity} de {selected.quantityToProduce}{' '}
                  {selected.quantityToProduce === 1 ? 'unidad' : 'unidades'}
                </p>
              </div>
              <div className="pt-3">
                <p className="font-bold text-carbon-900">Ubicación de Fabricación</p>
                <p className="text-carbon-600 mt-0.5">{selected.branch}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Confirmación Iniciar Fabricación (Página 32) */}
        <ConfirmModal
          open={startConfirmOpen}
          onClose={() => setStartConfirmOpen(false)}
          title="Confirma que quieres iniciar la fabricación"
          message="Al comenzar la fabricación se descontará el stock de los insumos en la sucursal seleccionada."
          confirmLabel="Iniciar Fabricación"
          tone="emerald"
          onConfirm={() => {
            const res = startManufacturingOrder(selected.id, {
              allowOutOfStockInputs: productPrefs.allowOutOfStockInputs,
              allowNegativeStock: productPrefs.allowNegativeStock,
            });
            if (!res.ok) onNotify(res.error || 'No se pudo iniciar la fabricación.');
            else onNotify(`Fabricación #${selected.number} iniciada. Insumos descontados del inventario.`);
          }}
        />

        {/* Modal Finalizar Fabricación (Página 35) */}
        <ResponsiveModal
          open={finishModalOpen}
          onClose={() => setFinishModalOpen(false)}
          title="Finalizar Fabricación"
          maxWidth="max-w-md"
          footer={
            <>
              <button
                type="button"
                onClick={() => setFinishModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const qty = finishMode === 'total' ? selected.quantityToProduce : partialQty;
                  finishManufacturingOrder(selected.id, qty);
                  setFinishModalOpen(false);
                  onNotify(`¡Fabricación #${selected.number} finalizada! Se sumaron ${qty} unidad(es) al inventario.`);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Confirmar
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <label className="flex items-center gap-3 p-3.5 rounded-xl border border-carbon-200 cursor-pointer">
              <input
                type="radio"
                name="finishMode"
                checked={finishMode === 'total'}
                onChange={() => setFinishMode('total')}
                className="accent-emerald-600"
              />
              <span className="text-xs font-semibold text-carbon-900">
                Fabricación Total · {selected.quantityToProduce} de {selected.quantityToProduce}{' '}
                {selected.quantityToProduce === 1 ? 'Unidad' : 'Unidades'}
              </span>
            </label>

            <label className="block p-3.5 rounded-xl border border-carbon-200 cursor-pointer space-y-2">
              <span className="flex items-center gap-3">
                <input
                  type="radio"
                  name="finishMode"
                  checked={finishMode === 'partial'}
                  onChange={() => setFinishMode('partial')}
                  className="accent-emerald-600"
                />
                <span className="text-xs font-semibold text-carbon-900">Fabricación Parcial</span>
              </span>
              {finishMode === 'partial' && (
                <div className="pl-7 flex items-center gap-2 text-xs">
                  <span className="text-carbon-500">Unidades terminadas:</span>
                  <input
                    type="number"
                    min={1}
                    max={selected.quantityToProduce}
                    value={partialQty}
                    onChange={(e) =>
                      setPartialQty(Math.max(1, Math.min(selected.quantityToProduce, Number(e.target.value) || 1)))
                    }
                    className="w-20 rounded-lg border border-carbon-200 px-2.5 py-1 text-center font-bold tabular-nums"
                  />
                </div>
              )}
            </label>
          </div>
        </ResponsiveModal>

        <QuickProductDetailModal
          product={quickViewProduct}
          onClose={() => setQuickViewProduct(null)}
          onGoToProduct={onGoToProduct}
        />
      </div>
    );
  }

  /* ---- Lista de Órdenes de Fabricación ---- */
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-carbon-950">Órdenes de Fabricación</h2>
          <p className="text-xs text-carbon-500">Fabrica productos utilizando tus insumos con descuento automático.</p>
        </div>
        <div className="flex items-center gap-2">
          {manufacturingOrders.length > 0 && (
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `puntualpos-fabricacion-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Orden', 'Producto', 'Estado', 'Fabricado', 'Inicio', 'Finalización', 'Ubicación'],
                  filtered.map((o) => [
                    `#${o.number}`,
                    o.productName,
                    statusMeta[o.status].label,
                    `${o.producedQuantity} de ${o.quantityToProduce}`,
                    o.startedAt ? formatShortDate(o.startedAt) : '-',
                    o.finishedAt ? formatShortDate(o.finishedAt) : '-',
                    o.branch,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Descargar Órdenes
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTargetProductId('');
              setQtyToProduce(1);
              setInputs([]);
              setNotes('');
              setView('create');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Nueva Fabricación
          </button>
        </div>
      </div>

      {manufacturingOrders.length === 0 ? (
        <div className="premium-card rounded-2xl py-16 px-6 text-center space-y-3">
          <span className="h-14 w-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <Factory className="h-7 w-7" />
          </span>
          <h3 className="font-display text-base font-bold text-carbon-950">Realiza tu primera fabricación</h3>
          <p className="text-xs text-carbon-500 max-w-sm mx-auto">
            Usa Fabricación para crear productos terminados a partir de insumos y mantener tu inventario siempre exacto.
          </p>
          <button
            type="button"
            onClick={() => setView('create')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Crear Fabricación
          </button>
        </div>
      ) : (
        <>
          <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar fabricaciones…"
                className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value as 'all' | BranchName)}
                className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold text-carbon-700"
              >
                <option value="all">Todas las Sucursales</option>
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ManufacturingOrder['status'])}
                className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold text-carbon-700"
              >
                <option value="all">Todos los Estados</option>
                <option value="no_iniciado">No Iniciado</option>
                <option value="en_proceso">En Proceso</option>
                <option value="fabricado">Fabricado</option>
                <option value="cancelado">Cancelado</option>
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as 'recent' | 'oldest')}
                className="rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold text-carbon-700"
              >
                <option value="recent">Más recientes</option>
                <option value="oldest">Más antiguas</option>
              </select>
            </div>
          </div>

          <div className="premium-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Orden</th>
                    <th className="text-left px-4 py-3 font-semibold">Producto</th>
                    <th className="text-left px-4 py-3 font-semibold">Estado</th>
                    <th className="text-left px-4 py-3 font-semibold">Fabricado</th>
                    <th className="text-left px-4 py-3 font-semibold">Inicio</th>
                    <th className="text-left px-4 py-3 font-semibold">Finalización</th>
                    <th className="text-left px-4 py-3 font-semibold">Ubicación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {filtered.map((o) => {
                    const p = products.find((x) => x.id === o.productId);
                    const st = statusMeta[o.status];
                    return (
                      <tr
                        key={o.id}
                        onClick={() => {
                          setSelectedId(o.id);
                          setView('detail');
                        }}
                        className="hover:bg-carbon-50 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-bold text-emerald-700">#{o.number}</td>
                        <td className="px-4 py-3 flex items-center gap-2.5">
                          {p && <ProductAvatar product={p} size="sm" />}
                          <div>
                            <p className="font-bold text-carbon-950">{o.productName}</p>
                            {o.productBarcode && (
                              <p className="text-[10px] text-carbon-400 font-mono">{o.productBarcode}</p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                        </td>
                        <td className="px-4 py-3 tabular-nums font-semibold text-carbon-700">
                          {o.producedQuantity} de {o.quantityToProduce}
                        </td>
                        <td className="px-4 py-3 text-carbon-500">{o.startedAt ? formatShortDate(o.startedAt) : '—'}</td>
                        <td className="px-4 py-3 text-carbon-500">{o.finishedAt ? formatShortDate(o.finishedAt) : '—'}</td>
                        <td className="px-4 py-3 text-carbon-700">{o.branch}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sub-módulo D: Stock por Sucursal (Vista consolidada)                */
/* ------------------------------------------------------------------ */

function BranchStockOverview({ onGoToProduct }: { onGoToProduct?: (productId: string) => void }) {
  const { products } = useInventory();
  const { branchList } = useTenantBranches();
  const [query, setQuery] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);

  const tracked = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.trackStock || p.type !== 'producto') return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) return false;
      if (onlyLow && !p.stockByBranch.some((b) => b.quantity <= b.minStock)) return false;
      return true;
    });
  }, [products, query, onlyLow]);

  return (
    <div className="space-y-4">
      <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar producto en todas las sucursales…"
            className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <button
          type="button"
          onClick={() => setOnlyLow((v) => !v)}
          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
            onlyLow ? 'border-rose-500 bg-rose-50 text-rose-700' : 'border-carbon-200 bg-white text-carbon-700'
          }`}
        >
          {onlyLow ? 'Mostrando solo stock bajo' : 'Filtrar stock bajo'}
        </button>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              'stock-por-sucursal-puntualpos.csv',
              ['Producto', 'SKU', ...branchList, 'Total', 'Apartado', 'Disponible Neto'],
              tracked.map((p) => {
                const tot = getProductTotalStock(p);
                const resv = getProductReservedStock(p);
                return [
                  p.name,
                  p.sku,
                  ...branchList.map((b) => p.stockByBranch.find((x) => x.branch === b)?.quantity ?? 0),
                  tot,
                  resv,
                  Math.max(0, tot - resv),
                ];
              })
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-carbon-700 text-xs font-semibold cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      <div className="premium-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
              <tr>
                <th className="text-left px-4 py-3 font-semibold">Producto</th>
                {branchList.map((b) => (
                  <th key={b} className="text-right px-4 py-3 font-semibold">
                    {b}
                  </th>
                ))}
                <th className="text-right px-4 py-3 font-semibold">Apartado</th>
                <th className="text-right px-5 py-3 font-semibold">Disponible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-carbon-100">
              {tracked.map((p) => {
                const total = getProductTotalStock(p);
                const reserved = getProductReservedStock(p);
                const netAvail = Math.max(0, total - reserved);
                return (
                  <tr
                    key={p.id}
                    onClick={() => onGoToProduct?.(p.id)}
                    className="hover:bg-carbon-50 cursor-pointer"
                  >
                    <td className="px-4 py-3 flex items-center gap-2.5">
                      <ProductAvatar product={p} size="sm" />
                      <div>
                        <p className="font-bold text-carbon-950">{p.name}</p>
                        <p className="text-[10px] text-carbon-400 font-mono">{p.sku}</p>
                      </div>
                    </td>
                    {branchList.map((b) => {
                      const bs = p.stockByBranch.find((x) => x.branch === b);
                      const qty = bs?.quantity ?? 0;
                      const low = qty <= (bs?.minStock ?? 0);
                      return (
                        <td key={b} className="px-4 py-3 text-right tabular-nums">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              qty === 0
                                ? 'bg-rose-50 text-rose-700'
                                : low
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'text-carbon-800'
                            }`}
                          >
                            {qty}
                          </span>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right font-semibold text-sky-700 tabular-nums">{reserved}</td>
                    <td className="px-5 py-3 text-right font-extrabold text-carbon-950 tabular-nums" title={`Total físico: ${total}`}>
                      {netAvail}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hub Principal de Existencias                                        */
/* ------------------------------------------------------------------ */

export function StockModule({
  initialTab = 'stock',
  onNotify,
  onGoToProduct,
}: {
  initialTab?: StockTab;
  onNotify: (msg: string) => void;
  onGoToProduct?: (productId: string) => void;
}) {
  const { productPrefs } = usePreferences();
  const safeInitial =
    initialTab === 'fabricacion' && !productPrefs.showManufacturingSection ? 'stock' : initialTab;
  const [tab, setTab] = useState<StockTab>(safeInitial);

  const tabs: { id: StockTab; label: string; icon: typeof Boxes }[] = [
    { id: 'stock', label: 'Stock por sucursal', icon: Building2 },
    { id: 'traspasos', label: 'Traspasos', icon: Truck },
    { id: 'ajustes', label: 'Ajustes y Conteos', icon: ClipboardCheck },
    ...(productPrefs.showManufacturingSection
      ? [{ id: 'fabricacion' as const, label: 'Fabricación', icon: Factory }]
      : []),
    { id: 'kardex', label: 'Entradas y Salidas', icon: Clock },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">Existencias</h1>
          <p className="text-xs text-carbon-500">
            Control total de inventario multi-sucursal, traspasos, conteos y fabricación.
          </p>
        </div>

        {/* Sub-navegación rápida */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-carbon-950 text-white shadow-sm'
                    : 'bg-white border border-carbon-200/80 text-carbon-600 hover:text-carbon-950 hover:bg-carbon-50'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-emerald-400' : 'text-carbon-400'}`} />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'stock' && <BranchStockOverview onGoToProduct={onGoToProduct} />}
      {tab === 'traspasos' && <TransfersSection onNotify={onNotify} />}
      {tab === 'ajustes' && <AdjustmentsSection onNotify={onNotify} />}
      {tab === 'fabricacion' && <ManufacturingSection onNotify={onNotify} onGoToProduct={onGoToProduct} />}
      {tab === 'kardex' && <KardexView onSelectProduct={onGoToProduct} />}
    </div>
  );
}
