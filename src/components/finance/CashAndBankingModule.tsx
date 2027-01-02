import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Banknote,
  Building2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Download,
  Landmark,
  MessageCircle,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  CURRENT_USER,
  downloadCsv,
  formatMXN,
  formatShortDate,
  openPrintableDocument,
  openThermalTicketDocument,
  round2,
  type BranchName,
} from '../../data/inventoryStore';
import {
  SAT_PAYMENT_FORMS,
  useBusiness,
  type BankAccount,
  type CashCutMethodLine,
  type MoneyMovement,
} from '../../data/businessStore';
import { ConfirmModal, FilterDrawer, ResponsiveModal } from '../inventory/ui';
import { SupervisorPinModal } from '../pos/PosSecurityModals';
import { usePreferences, useTenantBranches } from '../../data/preferencesStore';
import { parseCsvLine } from '../../lib/barcodeSvg';

export type CashHubTab = 'caja' | 'cortes' | 'movimientos' | 'conciliacion' | 'metodos' | 'seguridad';

const CUT_METHODS: CashCutMethodLine['method'][] = [
  'Efectivo',
  'Tarjeta de Crédito',
  'Tarjeta de Débito',
  'Transferencia',
];

/* ------------------------------------------------------------------ */
/* Modal reutilizable: Total Esperado por Método (Páginas 28–30, 33)   */
/* ------------------------------------------------------------------ */

function MethodBreakdownModal({
  open,
  method,
  movements,
  onClose,
  onSeeAllMovements,
}: {
  open: boolean;
  method: string | null;
  movements: MoneyMovement[];
  onClose: () => void;
  onSeeAllMovements: () => void;
}) {
  const [tab, setTab] = useState<'resumen' | 'detalle'>('resumen');
  if (!method) return null;

  const list = movements.filter((m) => m.method === method);
  const sumCat = (cat: MoneyMovement['category']) =>
    round2(list.filter((m) => m.category === cat).reduce((s, m) => s + m.amount, 0));

  const initial = sumCat('inicio');
  const salesSum = sumCat('venta');
  const cobros = sumCat('cobro');
  const ingresos = sumCat('ingreso');
  const retiros = sumCat('retiro') + sumCat('corte');
  const gastos = sumCat('gasto');
  const devoluciones = sumCat('devolucion');
  const totalExpected = round2(list.reduce((s, m) => s + m.amount, 0));

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={`Total Esperado en ${method}`}
      maxWidth="max-w-md"
      footer={
        <div className="flex items-center justify-between w-full text-xs">
          <span className="font-bold text-carbon-900">Total Esperado</span>
          <span className="text-base font-extrabold text-carbon-950 tabular-nums">{formatMXN(totalExpected)}</span>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 rounded-xl bg-carbon-100 p-1">
          <button
            type="button"
            onClick={() => setTab('resumen')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'resumen' ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-500'
            }`}
          >
            Resumen
          </button>
          <button
            type="button"
            onClick={() => setTab('detalle')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'detalle' ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-500'
            }`}
          >
            Detalle de Movimientos ({list.length})
          </button>
        </div>

        {tab === 'resumen' ? (
          <div className="divide-y divide-carbon-100 text-xs">
            {method === 'Efectivo' && (
              <div className="py-2.5 flex justify-between">
                <span className="font-semibold text-carbon-800">Efectivo al inicio</span>
                <span className="font-bold text-emerald-700 tabular-nums">{formatMXN(initial)}</span>
              </div>
            )}
            <div className="py-2.5 flex justify-between">
              <span className="font-semibold text-carbon-800">Ventas en {method}</span>
              <span className="font-bold text-emerald-700 tabular-nums">+{formatMXN(salesSum)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="font-semibold text-carbon-800">Cobros de Crédito</span>
              <span className="font-bold text-emerald-700 tabular-nums">+{formatMXN(cobros)}</span>
            </div>
            {method === 'Efectivo' && (
              <>
                <div className="py-2.5 flex justify-between">
                  <span className="font-semibold text-carbon-800">Ingresos</span>
                  <span className="font-bold text-emerald-700 tabular-nums">+{formatMXN(ingresos)}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="font-semibold text-carbon-800">Retiros</span>
                  <span className="font-bold text-rose-600 tabular-nums">{formatMXN(retiros)}</span>
                </div>
                {gastos !== 0 && (
                  <div className="py-2.5 flex justify-between">
                    <span className="font-semibold text-carbon-800">Gastos pagados de caja</span>
                    <span className="font-bold text-rose-600 tabular-nums">{formatMXN(gastos)}</span>
                  </div>
                )}
              </>
            )}
            <div className="py-2.5 flex justify-between">
              <span className="font-semibold text-carbon-800">Devoluciones</span>
              <span className="font-bold text-rose-600 tabular-nums">{formatMXN(devoluciones)}</span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {list.length === 0 ? (
              <p className="text-xs text-carbon-400 text-center py-6">Sin movimientos registrados en este método.</p>
            ) : (
              <div className="divide-y divide-carbon-100 max-h-60 overflow-y-auto">
                {list.map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-carbon-900">{m.concept}</p>
                      <p className="text-[11px] text-carbon-500">
                        {m.user} · {formatShortDate(m.date)}
                      </p>
                    </div>
                    <span className={`font-extrabold tabular-nums ${m.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {m.amount >= 0 ? `+${formatMXN(m.amount)}` : formatMXN(m.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onSeeAllMovements();
              }}
              className="w-full py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              Ver Todos los Movimientos
            </button>
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* Hub Principal: Caja, Cortes, Movimientos, Conciliación y Métodos    */
/* ------------------------------------------------------------------ */

export function CashAndBankingModule({
  initialTab = 'caja',
  onNotify,
}: {
  initialTab?: CashHubTab;
  onNotify: (msg: string) => void;
}) {
  const {
    moneyMovements,
    cashCuts,
    bankAccounts,
    paymentMethods,
    bankStatements,
    cashShifts,
    securityAuditLogs,
    getActiveShift,
    openCashShift,
    forceCloseCashShift,
    logSecurityEvent,
    addCashMovement,
    createCashCut,
    deleteCashCut,
    addBankAccount,
    addPaymentMethod,
    updatePaymentMethod,
    importBankStatements,
    toggleStatementReconciled,
  } = useBusiness();

  const [tab, setTab] = useState<CashHubTab>(initialTab);
  const [selectedCutId, setSelectedCutId] = useState<string | null>(null);
  const [filterCutIdForMovs, setFilterCutIdForMovs] = useState<string | null>(null);

  // Modales de Caja
  const [cashActionKind, setCashActionKind] = useState<'ingreso' | 'retiro' | null>(null);
  const [cashAmount, setCashAmount] = useState('');
  const [cashReason, setCashReason] = useState('');
  const [cutModalOpen, setCutModalOpen] = useState(false);
  const [cutCounted, setCutCounted] = useState<Record<string, string>>({});
  const [cutWithdraw, setCutWithdraw] = useState('0');
  const [cutComments, setCutComments] = useState('');
  const [breakdownMethod, setBreakdownMethod] = useState<string | null>(null);
  const [breakdownMovs, setBreakdownMovs] = useState<MoneyMovement[]>([]);

  // Cortes filters
  const [cutQuery, setCutQuery] = useState('');
  const [cutResultFilter, setCutResultFilter] = useState<'' | 'exact' | 'surplus' | 'missing'>('');
  const [cutFilterOpen, setCutFilterOpen] = useState(false);
  const [cutMoreOpen, setCutMoreOpen] = useState(false);
  const [cutDeleteConfirm, setCutDeleteConfirm] = useState(false);

  // Movimientos filters
  const [movTab, setMovTab] = useState<'todos' | 'entrada' | 'salida'>('todos');
  const [movQuery, setMovQuery] = useState('');
  const { branchList } = useTenantBranches();
  const [movBranch, setMovBranch] = useState<'all' | BranchName>('all');

  // Conciliación bancaria
  const [selectedBankAccount, setSelectedBankAccount] = useState<BankAccount | null>(null);
  const [associateOpen, setAssociateOpen] = useState(false);
  const [importExtractOpen, setImportExtractOpen] = useState(false);

  // Métodos de pago modal
  const [newMethodOpen, setNewMethodOpen] = useState(false);
  const [pmName, setPmName] = useState('');
  const [pmSatForm, setPmSatForm] = useState('Transferencia');
  const [pmUsage, setPmUsage] = useState<'cobrar' | 'pagar' | 'ambas'>('ambas');
  const [pmBankId, setPmBankId] = useState('');
  const [newAccountOpen, setNewAccountOpen] = useState(false);
  const [accName, setAccName] = useState('');
  const [accKind, setAccKind] = useState<BankAccount['kind']>('Cuenta Bancaria');

  const {
    general,
    tickets,
    bankingPrefs,
    activeBranchName,
    registers,
    activeUser,
    cashSecurity,
    hasPermission,
    canAccessBranch,
    canAccessRegister,
  } = usePreferences();
  const branchRegisters = registers.filter((r) => r.branchName === activeBranchName);
  const [selectedRegisterName, setSelectedRegisterName] = useState(
    () => branchRegisters.find((r) => r.isDefault)?.name || branchRegisters[0]?.name || 'Caja Principal'
  );
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftCashInput, setShiftCashInput] = useState('500');
  const [shiftNotesInput, setShiftNotesInput] = useState('');
  const [shiftLoading, setShiftLoading] = useState(false);
  const [pendingWithdrawalPin, setPendingWithdrawalPin] = useState<{ amount: number; reason: string } | null>(null);
  const [pendingDeleteCutPin, setPendingDeleteCutPin] = useState<(typeof cashCuts)[number] | null>(null);
  const [forcingShiftId, setForcingShiftId] = useState<string | null>(null);
  const activeShift = getActiveShift(activeBranchName, selectedRegisterName);
  const isBlindCut = cashSecurity.blindCashCut && activeUser?.role === 'limitado';
  const canDeleteCashCut = activeUser?.role === 'propietario' || activeUser?.role === 'administrador';
  const actorLabel = activeUser ? `${activeUser.firstName} ${activeUser.lastName}`.trim() : CURRENT_USER;

  // Cortes históricos filtrados por permisos de sucursal/caja, búsqueda y resultado
  const filteredHistoricalCuts = useMemo(() => {
    const q = cutQuery.trim().toLowerCase();
    return cashCuts.filter((c) => {
      if (!canAccessBranch(c.branch)) return false;
      if (c.register && !canAccessRegister(c.register)) return false;
      if (
        q &&
        !c.user.toLowerCase().includes(q) &&
        !c.branch.toLowerCase().includes(q) &&
        !c.register.toLowerCase().includes(q) &&
        !(c.comments || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (!isBlindCut) {
        if (cutResultFilter === 'exact' && c.differenceTotal !== 0) return false;
        if (cutResultFilter === 'surplus' && c.differenceTotal <= 0) return false;
        if (cutResultFilter === 'missing' && c.differenceTotal >= 0) return false;
      }
      return true;
    });
  }, [cashCuts, canAccessBranch, canAccessRegister, cutQuery, cutResultFilter, isBlindCut]);

  const buildHistoricalCutHtml = (cut: (typeof cashCuts)[number], isThermal: boolean) => {
    const copyBanner = cashSecurity.markReprintedTicketsAsCopy
      ? `<div style="text-align:center;font-weight:800;font-size:${isThermal ? '11px' : '12px'};padding:4px 8px;border:1px dashed #111;margin-bottom:8px;letter-spacing:1px;">*** COPIA REIMPRESA ***</div>`
      : '';
    const headerBlock = tickets.headerText
      ? `<p style="text-align:center;font-size:11px;margin:0 0 6px;">${tickets.headerText}</p>`
      : '';
    const footerBlock = tickets.footerText
      ? `<p style="text-align:center;font-size:10px;color:#52525b;margin-top:10px;">${tickets.footerText}</p>`
      : '';
    const rowsHtml = cut.lines
      .map(
        (l) => `<tr>
          <td>${l.method}</td>
          <td class="num">${formatMXN(l.counted)}</td>
          <td class="num">${isBlindCut ? '••••' : formatMXN(l.expected)}</td>
          <td class="num">${isBlindCut ? '••••' : formatMXN(l.difference)}</td>
        </tr>`
      )
      .join('');
    return `
      ${copyBanner}
      ${headerBlock}
      <p style="margin:0 0 4px;"><strong>${general.businessName}</strong></p>
      <p style="margin:0 0 8px;font-size:11px;">
        <strong>Caja:</strong> ${cut.register} (${cut.branch})<br/>
        <strong>Fecha:</strong> ${formatShortDate(cut.date)}<br/>
        <strong>Realizado por:</strong> ${cut.user}
      </p>
      <table style="width:100%;border-collapse:collapse;font-size:${isThermal ? '10px' : '12px'};">
        <thead>
          <tr>
            <th style="text-align:left;border-bottom:1px solid #ccc;padding:4px 2px;">Método</th>
            <th class="num" style="text-align:right;border-bottom:1px solid #ccc;padding:4px 2px;">Contado</th>
            <th class="num" style="text-align:right;border-bottom:1px solid #ccc;padding:4px 2px;">Esperado</th>
            <th class="num" style="text-align:right;border-bottom:1px solid #ccc;padding:4px 2px;">Dif.</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr style="font-weight:800;border-top:1px solid #111;">
            <td style="padding:5px 2px;">TOTAL</td>
            <td class="num" style="text-align:right;padding:5px 2px;">${formatMXN(cut.countedTotal)}</td>
            <td class="num" style="text-align:right;padding:5px 2px;">${isBlindCut ? '••••' : formatMXN(cut.expectedTotal)}</td>
            <td class="num" style="text-align:right;padding:5px 2px;">${isBlindCut ? '••••' : formatMXN(cut.differenceTotal)}</td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:8px;padding-top:6px;border-top:1px dashed #aaa;font-size:${isThermal ? '10px' : '12px'};">
        <div>Efectivo al inicio: <strong>${formatMXN(cut.initialCash)}</strong></div>
        <div>Retiro por corte: <strong>${formatMXN(cut.withdrawnAtCut)}</strong></div>
        <div>Restante en caja: <strong>${formatMXN(cut.remainingCash)}</strong></div>
        ${cut.comments ? `<div style="margin-top:4px;">Comentarios: ${cut.comments}</div>` : ''}
      </div>
      ${footerBlock}
    `;
  };

  // Movimientos abiertos SOLO de la sucursal y caja actual
  const openMovements = useMemo(
    () =>
      moneyMovements.filter(
        (m) =>
          !m.cutId &&
          (!activeBranchName || m.branch === activeBranchName) &&
          (!selectedRegisterName || m.register === selectedRegisterName)
      ),
    [moneyMovements, activeBranchName, selectedRegisterName]
  );
  const activeCutMethods = useMemo(() => {
    const set = new Set<string>(CUT_METHODS);
    paymentMethods.forEach((pm) => {
      if (pm.enabled && !pm.name.toLowerCase().includes('a crédito')) {
        set.add(pm.name);
      }
    });
    openMovements.forEach((m) => {
      if (m.method) set.add(m.method);
    });
    return Array.from(set);
  }, [paymentMethods, openMovements]);

  const expectedByMethod = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of activeCutMethods) {
      map[m] = round2(openMovements.filter((x) => x.method === m).reduce((s, x) => s + x.amount, 0));
    }
    return map;
  }, [openMovements, activeCutMethods]);
  const totalExpectedOpen = round2(activeCutMethods.reduce((s, m) => s + (expectedByMethod[m] || 0), 0));
  const initialCashOpen = round2(
    openMovements.filter((m) => m.category === 'inicio').reduce((s, m) => s + m.amount, 0)
  );

  const handlePrintCorteX = () => {
    const rowsHtml = activeCutMethods.map(
      (m) => `<tr><td>${m}</td><td class="num">${formatMXN(expectedByMethod[m] || 0)}</td></tr>`
    ).join('');
    openPrintableDocument(
      `Corte X (Arqueo Parcial) · ${selectedRegisterName} · ${activeBranchName}`,
      `<p><strong>Estado de turno:</strong> ${
        activeShift
          ? `Abierto por ${activeShift.openedByName} (${formatShortDate(activeShift.openedAt)})`
          : 'Sin apertura formal declarada'
      }</p>
       <p><strong>Fondo inicial:</strong> ${formatMXN(initialCashOpen)} · <strong>Movimientos abiertos:</strong> ${openMovements.length}</p>
       <table>
         <thead><tr><th>Método de pago</th><th class="num">Esperado en caja</th></tr></thead>
         <tbody>${rowsHtml}</tbody>
       </table>
       <div class="totals">
         <div class="grand"><span>Total Esperado (Corte X)</span><span>${formatMXN(totalExpectedOpen)}</span></div>
       </div>
       <p class="muted" style="margin-top:14px">Este reporte parcial (Corte X) no cierra el turno ni reinicia la caja.</p>`
    );
  };

  const handleOpenShift = async () => {
    if (shiftLoading) return;
    const cashVal = Math.max(0, Number(shiftCashInput) || 0);
    if (!cashSecurity.allowZeroOpeningCash && cashVal <= 0 && activeUser?.role === 'limitado') {
      onNotify('Tu negocio exige fondo inicial mayor a $0.00 MXN para abrir caja.');
      return;
    }
    setShiftLoading(true);
    const res = await openCashShift({
      branch: activeBranchName,
      registerName: selectedRegisterName,
      openingCash: cashVal,
      notes: shiftNotesInput,
      userName: actorLabel,
      requireOnline: cashSecurity.requireOnlineToOpenShift,
      oneShiftPerUser: cashSecurity.oneOpenShiftPerUser,
    });
    setShiftLoading(false);
    if (!res.ok) {
      onNotify(res.error || 'No se pudo abrir el turno.');
      return;
    }
    setShiftModalOpen(false);
    setShiftNotesInput('');
    onNotify(`Turno abierto en ${selectedRegisterName} con fondo inicial de ${formatMXN(cashVal)}.`);
  };

  const openCutModal = () => {
    const init: Record<string, string> = {};
    activeCutMethods.forEach((m) => {
      init[m] = isBlindCut ? '' : String(expectedByMethod[m] || 0);
    });
    setCutCounted(init);
    setCutWithdraw('0');
    setCutComments('');
    setCutModalOpen(true);
  };

  const handleConfirmCut = () => {
    const lines: CashCutMethodLine[] = activeCutMethods.map((m) => {
      const exp = expectedByMethod[m] || 0;
      const cnt = Number(cutCounted[m]) || 0;
      return { method: m, expected: exp, counted: cnt, difference: round2(cnt - exp) };
    });
    const created = createCashCut(
      lines,
      Number(cutWithdraw) || 0,
      cutComments,
      activeBranchName,
      selectedRegisterName
    );
    setCutModalOpen(false);
    if (!isBlindCut) {
      setSelectedCutId(created.id);
      setTab('cortes');
      onNotify(`Corte Z y cierre de turno registrados. Diferencia total: ${formatMXN(created.differenceTotal)}.`);
    } else {
      logSecurityEvent({
        branchName: activeBranchName,
        registerName: selectedRegisterName,
        shiftId: activeShift?.id,
        action: 'blind_cash_cut',
        severity: Math.abs(created.differenceTotal) > 0.01 ? 'warning' : 'info',
        actorName: actorLabel,
        details: { countedTotal: created.countedTotal, expectedTotal: created.expectedTotal, differenceTotal: created.differenceTotal },
      });
      onNotify('Corte Ciego registrado y enviado al administrador.');
    }
  };

  const selectedCut = cashCuts.find((c) => c.id === selectedCutId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">
            {tab === 'caja'
              ? `${selectedRegisterName} · ${activeBranchName}`
              : tab === 'cortes'
                ? 'Cortes de Caja'
                : tab === 'movimientos'
                  ? 'Movimientos de Dinero'
                  : tab === 'conciliacion'
                    ? 'Conciliación Bancaria'
                    : tab === 'seguridad'
                      ? 'Turnos en Vivo y Bitácora de Seguridad'
                      : 'Métodos de Pago'}
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <p className="text-xs text-carbon-500">
              Control de efectivo, cortes por turno, flujos de dinero, bancos y métodos SAT.
            </p>
            {tab === 'caja' && branchRegisters.length > 1 && (
              <select
                value={selectedRegisterName}
                onChange={(e) => setSelectedRegisterName(e.target.value)}
                className="rounded-lg border border-carbon-200 bg-white px-2.5 py-1 text-xs font-semibold text-carbon-800"
              >
                {branchRegisters.map((r) => (
                  <option key={r.id} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              { id: 'caja', label: 'Caja actual' },
              { id: 'cortes', label: 'Cortes históricos' },
              { id: 'movimientos', label: 'Movimientos' },
              ...(bankingPrefs.showBankReconciliation
                ? [{ id: 'conciliacion' as const, label: 'Conciliación' }]
                : []),
              { id: 'metodos', label: 'Métodos de pago' },
              ...(hasPermission('cajas.ver_auditoria') || hasPermission('cajas.forzar_cierre')
                ? [{ id: 'seguridad' as const, label: 'Seguridad y turnos' }]
                : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setSelectedCutId(null);
                setSelectedBankAccount(null);
                if (t.id !== 'movimientos') setFilterCutIdForMovs(null);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-carbon-950 text-white'
                  : 'bg-white border border-carbon-200 text-carbon-600 hover:text-carbon-950'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ============================================================ */}
      {/* TAB 1: CAJA PRINCIPAL (Páginas 26–30)                        */}
      {/* ============================================================ */}
      {tab === 'caja' && (
        <div className="space-y-4">
          {/* Estado formal del turno por caja y cajero */}
          <div
            className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 ${
              activeShift
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-amber-50/80 border-amber-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  activeShift ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <div>
                <p className="text-xs font-extrabold text-carbon-950">
                  {activeShift
                    ? `Turno abierto · ${activeShift.openedByName}`
                    : `Sin turno abierto en ${selectedRegisterName}`}
                </p>
                <p className="text-[11px] text-carbon-600">
                  {activeShift
                    ? `Abierto ${formatShortDate(activeShift.openedAt)} · Fondo inicial: ${formatMXN(activeShift.openingCash)}${
                        activeShift.openingNotes ? ` · ${activeShift.openingNotes}` : ''
                      }`
                    : 'Declara el fondo inicial de efectivo al iniciar el turno para un arqueo exacto al cierre.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!activeShift && (
                <button
                  type="button"
                  onClick={() => setShiftModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Abrir Turno
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintCorteX}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-bold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-carbon-500" /> Corte X (Parcial)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCashAmount('');
                setCashReason('');
                setCashActionKind('ingreso');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5 text-emerald-600" /> Ingresar Efectivo
            </button>
            <button
              type="button"
              onClick={() => {
                setCashAmount('');
                setCashReason('');
                setCashActionKind('retiro');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5 text-rose-600" /> Retirar Efectivo
            </button>
            <button
              type="button"
              onClick={openCutModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Banknote className="h-3.5 w-3.5" /> Hacer Corte de Caja
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 premium-card rounded-2xl overflow-hidden">
              <div className="px-5 py-3 bg-carbon-50 border-b border-carbon-100 flex justify-between text-xs font-bold text-carbon-500">
                <span>Método de Pago (clic para ver desglose)</span>
                <span>Total Esperado</span>
              </div>
              <div className="divide-y divide-carbon-100">
                {activeCutMethods.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setBreakdownMethod(m);
                      setBreakdownMovs(openMovements);
                    }}
                    className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-carbon-50 text-xs cursor-pointer"
                  >
                    <span className="font-bold text-carbon-900 flex items-center gap-2.5">
                      <Wallet className="h-4 w-4 text-emerald-600" /> {m}
                    </span>
                    <span className="font-extrabold text-carbon-950 tabular-nums flex items-center gap-2">
                      {formatMXN(expectedByMethod[m] || 0)}
                      <ChevronRight className="h-3.5 w-3.5 text-carbon-400" />
                    </span>
                  </button>
                ))}
                <div className="px-5 py-4 bg-carbon-50/80 flex items-center justify-between text-sm font-extrabold text-carbon-950">
                  <span>Total</span>
                  <span className="tabular-nums">{formatMXN(totalExpectedOpen)}</span>
                </div>
              </div>
            </div>

            <div className="premium-card rounded-2xl p-5 space-y-3 h-fit text-xs">
              <p className="font-display text-sm font-bold text-carbon-950">Efectivo</p>
              <div className="flex justify-between">
                <span className="text-carbon-500">Al inicio</span>
                <span className="font-bold text-carbon-950 tabular-nums">{formatMXN(initialCashOpen)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-carbon-500">Esperado actual</span>
                <span className="font-extrabold text-emerald-700 tabular-nums">
                  {formatMXN(expectedByMethod['Efectivo'] || 0)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: CORTES HISTÓRICOS + DETALLE (Páginas 31–33)           */}
      {/* ============================================================ */}
      {tab === 'cortes' &&
        (selectedCut ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedCutId(null)}
                  className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <h2 className="font-display text-xl font-bold text-carbon-950">Detalle de Corte de Caja</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setCutMoreOpen((o) => !o)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                  >
                    Más Acciones <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  {cutMoreOpen && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setCutMoreOpen(false)} />
                      <div className="absolute right-0 mt-1.5 w-48 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 text-xs space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setCutMoreOpen(false);
                            openPrintableDocument(
                              `Corte de Caja — ${selectedCut.register} (${selectedCut.branch})${cashSecurity.markReprintedTicketsAsCopy ? ' [COPIA]' : ''}`,
                              buildHistoricalCutHtml(selectedCut, false),
                              general.businessName
                            );
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" /> Descargar PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCutMoreOpen(false);
                            const waMsg = isBlindCut
                              ? `Corte de Caja ${selectedCut.register} (${selectedCut.branch}) · Contado: ${formatMXN(selectedCut.countedTotal)}`
                              : `Corte de Caja ${selectedCut.register} (${selectedCut.branch}): Esperado ${formatMXN(selectedCut.expectedTotal)}, Contado ${formatMXN(selectedCut.countedTotal)}, Diferencia ${formatMXN(selectedCut.differenceTotal)}`;
                            window.open(`https://wa.me/?text=${encodeURIComponent(waMsg)}`, '_blank');
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 cursor-pointer"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Enviar por WhatsApp
                        </button>
                        {canDeleteCashCut && (
                          <button
                            type="button"
                            onClick={() => {
                              setCutMoreOpen(false);
                              setCutDeleteConfirm(true);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-rose-50 text-rose-600 font-semibold cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Eliminar Corte
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFilterCutIdForMovs(selectedCut.id);
                    setTab('movimientos');
                  }}
                  className="px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                >
                  Ver Movimientos
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openThermalTicketDocument(
                      `Corte de Caja ${selectedCut.register}${cashSecurity.markReprintedTicketsAsCopy ? ' (COPIA)' : ''}`,
                      buildHistoricalCutHtml(selectedCut, true),
                      { paperWidthMm: tickets.paperWidthMm ?? 80, autoPrint: true }
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Imprimir Ticket
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 premium-card rounded-2xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Método</th>
                      <th className="text-right px-4 py-3 font-semibold">Recuento Manual</th>
                      <th className="text-right px-4 py-3 font-semibold">Total Esperado</th>
                      <th className="text-right px-4 py-3 font-semibold">Diferencia</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-carbon-100">
                    {selectedCut.lines.map((l) => (
                      <tr
                        key={l.method}
                        onClick={() => {
                          if (isBlindCut) return;
                          setBreakdownMethod(l.method);
                          setBreakdownMovs(moneyMovements.filter((m) => m.cutId === selectedCut.id));
                        }}
                        className={`hover:bg-carbon-50 ${isBlindCut ? '' : 'cursor-pointer'}`}
                      >
                        <td className="px-4 py-3 font-bold text-carbon-900">{l.method}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatMXN(l.counted)}</td>
                        <td className="px-4 py-3 text-right text-carbon-600 tabular-nums">
                          {isBlindCut ? '••••' : formatMXN(l.expected)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isBlindCut ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold">
                              Corte ciego
                            </span>
                          ) : l.difference === 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                              Sin diferencia
                            </span>
                          ) : l.difference > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold tabular-nums">
                              {formatMXN(l.difference)} sobrantes
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold tabular-nums">
                              {formatMXN(Math.abs(l.difference))} faltantes
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-carbon-50 font-extrabold">
                      <td className="px-4 py-3">Total</td>
                      <td className="px-4 py-3 text-right tabular-nums">{formatMXN(selectedCut.countedTotal)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {isBlindCut ? '••••' : formatMXN(selectedCut.expectedTotal)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {isBlindCut ? '••••' : formatMXN(selectedCut.differenceTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="space-y-4 text-xs">
                <div className="premium-card rounded-2xl p-5 space-y-1.5">
                  <p className="font-bold text-carbon-950">Información</p>
                  <p className="text-carbon-700">{selectedCut.register}</p>
                  <p className="text-carbon-500">{selectedCut.branch}</p>
                  <p className="text-carbon-500">{formatShortDate(selectedCut.date)}</p>
                </div>
                <div className="premium-card rounded-2xl p-5 space-y-2">
                  <p className="font-bold text-carbon-950">Efectivo</p>
                  <div className="flex justify-between">
                    <span className="text-carbon-500">Al inicio</span>
                    <span className="font-bold tabular-nums">{formatMXN(selectedCut.initialCash)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-carbon-500">Retiro por corte</span>
                    <span className="font-bold tabular-nums">{formatMXN(selectedCut.withdrawnAtCut)}</span>
                  </div>
                  <div className="flex justify-between border-t border-carbon-100 pt-2">
                    <span className="text-carbon-700 font-bold">Restante en caja</span>
                    <span className="font-extrabold text-emerald-700 tabular-nums">
                      {formatMXN(selectedCut.remainingCash)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <ConfirmModal
              open={cutDeleteConfirm}
              onClose={() => setCutDeleteConfirm(false)}
              title="¿Eliminar corte de caja?"
              message="Esta acción altera el historial financiero. Se solicitará autorización con PIN Master y quedará registrada en la bitácora de auditoría."
              confirmLabel="Continuar con PIN Master"
              tone="danger"
              onConfirm={() => {
                setCutDeleteConfirm(false);
                if (!canDeleteCashCut) {
                  onNotify('Solo propietarios o administradores pueden eliminar cortes históricos.');
                  return;
                }
                setPendingDeleteCutPin(selectedCut);
              }}
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `puntualpos-cortes-${new Date().toISOString().slice(0, 10)}.csv`,
                    isBlindCut
                      ? ['Fecha', 'Caja', 'Realizado por', 'Total Contado', 'Comentarios']
                      : ['Fecha', 'Caja', 'Realizado por', 'Total Contado', 'Total Esperado', 'Diferencia', 'Comentarios'],
                    filteredHistoricalCuts.map((c) =>
                      isBlindCut
                        ? [formatShortDate(c.date), `${c.register} (${c.branch})`, c.user, c.countedTotal, c.comments || '']
                        : [formatShortDate(c.date), `${c.register} (${c.branch})`, c.user, c.countedTotal, c.expectedTotal, c.differenceTotal, c.comments || '']
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Exportar ({filteredHistoricalCuts.length})
              </button>
              <button
                type="button"
                onClick={openCutModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                <Banknote className="h-3.5 w-3.5" /> Hacer Corte de Caja
              </button>
            </div>

            <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={cutQuery}
                  onChange={(e) => setCutQuery(e.target.value)}
                  placeholder="Buscar por caja o vendedor…"
                  className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setCutFilterOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  cutResultFilter ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-carbon-200 bg-white text-carbon-700'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filtrar {cutResultFilter && '(1)'}
              </button>
            </div>

            <div className="premium-card rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                      <th className="text-left px-4 py-3 font-semibold">Caja</th>
                      <th className="text-left px-4 py-3 font-semibold">Realizado por</th>
                      <th className="text-right px-4 py-3 font-semibold">Total Esperado</th>
                      <th className="text-right px-4 py-3 font-semibold">Diferencia</th>
                      <th className="text-left px-4 py-3 font-semibold">Comentarios</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-carbon-100">
                    {filteredHistoricalCuts.map((c) => (
                        <tr
                          key={c.id}
                          onClick={() => setSelectedCutId(c.id)}
                          className="hover:bg-carbon-50 cursor-pointer"
                        >
                          <td className="px-4 py-3 font-bold text-emerald-700">{formatShortDate(c.date)}</td>
                          <td className="px-4 py-3 text-carbon-700">{c.register} ({c.branch})</td>
                          <td className="px-4 py-3 text-carbon-600">{c.user}</td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">
                            {isBlindCut ? '••••' : formatMXN(c.expectedTotal)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isBlindCut ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold">
                                Corte ciego
                              </span>
                            ) : c.differenceTotal === 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                Sin diferencia
                              </span>
                            ) : c.differenceTotal > 0 ? (
                              <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold tabular-nums">
                                {formatMXN(c.differenceTotal)} sobrantes
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold tabular-nums">
                                {formatMXN(Math.abs(c.differenceTotal))} faltantes
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-carbon-500">{c.comments || '—'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            <FilterDrawer
              open={cutFilterOpen}
              onClose={() => setCutFilterOpen(false)}
              activeCount={cutResultFilter ? 1 : 0}
              onClear={() => setCutResultFilter('')}
            >
              <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
                <p className="text-xs font-bold text-carbon-900">Resultado</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { v: 'exact', l: 'Sin diferencia' },
                      { v: 'surplus', l: 'Con sobrantes' },
                      { v: 'missing', l: 'Con faltantes' },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      onClick={() => setCutResultFilter(cutResultFilter === o.v ? '' : o.v)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                        cutResultFilter === o.v ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white border-carbon-200'
                      }`}
                    >
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
            </FilterDrawer>
          </div>
        ))}

      {/* ============================================================ */}
      {/* TAB 3: MOVIMIENTOS DE DINERO (Página 34)                     */}
      {/* ============================================================ */}
      {tab === 'movimientos' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {filterCutIdForMovs && (
                <button
                  type="button"
                  onClick={() => setFilterCutIdForMovs(null)}
                  className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold cursor-pointer"
                >
                  Filtrado por Corte ×
                </button>
              )}
              <div className="inline-flex rounded-xl bg-carbon-100 p-1">
                {(['todos', 'entrada', 'salida'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMovTab(t)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                      movTab === t ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-500'
                    }`}
                  >
                    {t === 'todos' ? 'Todos' : t === 'entrada' ? 'Entradas' : 'Salidas'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `puntualpos-movimientos-dinero-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Fecha', 'Movimiento', 'Método de Pago', 'Tipo', 'Monto', 'Caja', 'Sucursal', 'Usuario'],
                  moneyMovements.map((m) => [formatShortDate(m.date), m.concept, m.method, m.type, m.amount, m.register, m.branch, m.user])
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Descargar Reporte
            </button>
          </div>

          <div className="premium-card rounded-2xl p-3 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={movQuery}
                onChange={(e) => setMovQuery(e.target.value)}
                placeholder="Buscar movimiento…"
                className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="relative flex items-center">
              <Building2 className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
              <select
                value={movBranch}
                onChange={(e) => setMovBranch(e.target.value as 'all' | BranchName)}
                className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold"
              >
                <option value="all">Todas las Sucursales</option>
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="premium-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                    <th className="text-left px-4 py-3 font-semibold">Movimiento</th>
                    <th className="text-left px-4 py-3 font-semibold">Método de Pago</th>
                    <th className="text-center px-4 py-3 font-semibold">Tipo</th>
                    <th className="text-right px-4 py-3 font-semibold">Monto</th>
                    <th className="text-left px-4 py-3 font-semibold">Caja</th>
                    <th className="text-left px-4 py-3 font-semibold">Sucursal</th>
                    <th className="text-left px-4 py-3 font-semibold">Usuario</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {moneyMovements
                    .filter((m) => {
                      if (filterCutIdForMovs && m.cutId !== filterCutIdForMovs) return false;
                      if (movTab !== 'todos' && m.type !== movTab) return false;
                      if (movBranch !== 'all' && m.branch !== movBranch) return false;
                      if (movQuery.trim() && !m.concept.toLowerCase().includes(movQuery.toLowerCase())) return false;
                      return true;
                    })
                    .map((m) => (
                      <tr key={m.id} className="hover:bg-carbon-50/70">
                        <td className="px-4 py-3 text-carbon-500 whitespace-nowrap">{formatShortDate(m.date)}</td>
                        <td className="px-4 py-3 font-bold text-carbon-900">{m.concept}</td>
                        <td className="px-4 py-3 text-carbon-600">{m.method}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              m.type === 'entrada' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {m.type === 'entrada' ? '↑ Entrada' : '↓ Salida'}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-extrabold tabular-nums ${
                            m.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {m.amount >= 0 ? `+${formatMXN(m.amount)}` : formatMXN(m.amount)}
                        </td>
                        <td className="px-4 py-3 text-sky-700 font-semibold">{m.register}</td>
                        <td className="px-4 py-3 text-carbon-600">{m.branch}</td>
                        <td className="px-4 py-3 text-carbon-500">{m.user}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 4: CONCILIACIÓN BANCARIA (Páginas 46–48, 61)             */}
      {/* ============================================================ */}
      {tab === 'conciliacion' &&
        (selectedBankAccount ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedBankAccount(null)}
                  className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <h2 className="font-display text-xl font-bold text-carbon-950">Nueva Conciliación</h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImportExtractOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-800 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" /> Importar Extracto
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.open(
                      `https://wa.me/?text=${encodeURIComponent(`Resumen de conciliación ${selectedBankAccount.name} (${selectedBankAccount.bankName}) listo en PuntualPOS.`)}`,
                      '_blank'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5" /> Enviar a Contador
                </button>
              </div>
            </div>

            <div className="premium-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
                  <Landmark className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[11px] text-carbon-500">{selectedBankAccount.kind}</p>
                  <p className="text-sm font-bold text-carbon-950">{selectedBankAccount.name} · Diciembre 2026</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssociateOpen(true)}
                className="px-3.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-bold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
              >
                Asociar Métodos
              </button>
            </div>

            <div className="premium-card rounded-2xl p-6">
              {bankStatements.filter((b) => b.accountId === selectedBankAccount.id).length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-sm font-bold text-carbon-900">Sube un Extracto para Comenzar</p>
                  <p className="text-xs text-carbon-500">
                    Concilia tus movimientos bancarios con las operaciones de PuntualPOS en segundos.
                  </p>
                  <button
                    type="button"
                    onClick={() => setImportExtractOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" /> Importar Extracto Bancario
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-carbon-100">
                  {bankStatements
                    .filter((b) => b.accountId === selectedBankAccount.id)
                    .map((st) => (
                      <div key={st.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-bold text-carbon-950">{st.description}</p>
                          <p className="text-[11px] text-carbon-500">{st.date}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`font-extrabold tabular-nums ${st.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {formatMXN(st.amount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleStatementReconciled(st.id)}
                            className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                              st.reconciled ? 'bg-emerald-50 text-emerald-700' : 'bg-carbon-100 text-carbon-700 hover:bg-emerald-50'
                            }`}
                          >
                            {st.reconciled ? '✓ Conciliado' : 'Conciliar'}
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="premium-card rounded-2xl overflow-hidden">
              <div className="px-5 py-3 bg-carbon-50 border-b border-carbon-100 text-xs font-bold text-carbon-700">
                Diciembre 2026
              </div>
              <div className="divide-y divide-carbon-100">
                {bankAccounts.map((acc) => {
                  const pendingCount = bankStatements.filter((b) => b.accountId === acc.id && !b.reconciled).length;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setSelectedBankAccount(acc)}
                      className="w-full px-5 py-4 flex items-center justify-between hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span className="h-9 w-9 rounded-xl bg-carbon-100 text-carbon-700 flex items-center justify-center">
                          <CreditCard className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-[11px] text-carbon-500">{acc.kind}</p>
                          <p className="text-xs font-bold text-carbon-950">{acc.name}</p>
                        </div>
                      </div>
                      <span className="text-xs text-carbon-500 flex items-center gap-2">
                        {pendingCount > 0 ? `${pendingCount} por conciliar` : 'Sin Movimientos por Conciliar'}
                        <ChevronRight className="h-4 w-4 text-carbon-400" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ))}

      {/* ============================================================ */}
      {/* TAB 5: MÉTODOS DE PAGO (Páginas 49–60)                       */}
      {/* ============================================================ */}
      {tab === 'metodos' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setPmName('');
                setPmSatForm('Transferencia');
                setPmUsage('ambas');
                setPmBankId('');
                setNewMethodOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar Método de Pago
            </button>
          </div>

          <div className="premium-card rounded-2xl divide-y divide-carbon-100">
            {paymentMethods.map((pm) => {
              const bank = bankAccounts.find((b) => b.id === pm.bankAccountId);
              return (
                <div key={pm.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-carbon-950">{pm.name}</span>
                      <span className="px-2 py-0.5 rounded bg-carbon-100 text-[10px] font-semibold text-carbon-600 capitalize">
                        {pm.allowedUsage === 'ambas' ? 'Pago y Cobro' : pm.allowedUsage}
                      </span>
                    </div>
                    <p className="text-[11px] text-carbon-500">
                      SAT: {pm.satForm} {bank ? `· Cuenta: ${bank.name}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updatePaymentMethod(pm.id, { enabled: !pm.enabled })}
                    className={`h-6 w-11 rounded-full transition-colors p-0.5 cursor-pointer ${
                      pm.enabled ? 'bg-emerald-500' : 'bg-carbon-200'
                    }`}
                  >
                    <span
                      className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        pm.enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODALES COMPARTIDOS DE CAJA Y BANCOS                         */}
      {/* ============================================================ */}

      {/* Ingresar / Retirar Efectivo (Página 27) */}
      <ResponsiveModal
        open={cashActionKind !== null}
        onClose={() => setCashActionKind(null)}
        title={cashActionKind === 'ingreso' ? 'Ingresar Efectivo a Caja' : 'Retirar Efectivo de Caja'}
        maxWidth="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCashActionKind(null)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={(Number(cashAmount) || 0) <= 0}
              onClick={() => {
                if (!cashActionKind) return;
                const amt = Number(cashAmount) || 0;
                const needsMasterPin =
                  cashActionKind === 'retiro' &&
                  activeUser?.role === 'limitado' &&
                  (cashSecurity.requireMasterPinForCashWithdrawal || !hasPermission('cajas.ingresar_retirar'));
                if (needsMasterPin) {
                  setPendingWithdrawalPin({ amount: amt, reason: cashReason });
                  setCashActionKind(null);
                  return;
                }
                addCashMovement(cashActionKind, amt, cashReason, activeBranchName, {
                  register: selectedRegisterName,
                  user: actorLabel,
                });
                onNotify(
                  `${cashActionKind === 'ingreso' ? 'Ingreso' : 'Retiro'} de ${formatMXN(amt)} registrado en ${selectedRegisterName}.`
                );
                setCashActionKind(null);
              }}
              className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
            >
              Confirmar
            </button>
          </>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Monto</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-carbon-400 font-bold">$</span>
              <input
                type="number"
                min={0.01}
                step="0.01"
                value={cashAmount}
                onChange={(e) => setCashAmount(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-carbon-200 pl-7 pr-3 py-2 text-sm font-bold tabular-nums"
                autoFocus
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Motivo (opcional)</label>
            <input
              type="text"
              value={cashReason}
              onChange={(e) => setCashReason(e.target.value)}
              placeholder={cashActionKind === 'ingreso' ? 'Ej: Reposición de billetes' : 'Ej: Pago de luz'}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <p className="font-semibold text-carbon-700">Realizado por</p>
            <p className="text-carbon-500 mt-0.5">{CURRENT_USER}</p>
          </div>
        </div>
      </ResponsiveModal>

      {/* Hacer Corte de Caja (Página 26) */}
      <ResponsiveModal
        open={cutModalOpen}
        onClose={() => setCutModalOpen(false)}
        title={isBlindCut ? 'Corte de Caja Ciego' : 'Corte de Caja'}
        subtitle={
          isBlindCut
            ? 'Captura el monto real contado por método de pago. La comparación con lo esperado se enviará al administrador.'
            : 'Haz un recuento manual del efectivo y otros métodos para compararlos con lo registrado.'
        }
        maxWidth="max-w-xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCutModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmCut}
              className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
            >
              Confirmar Corte
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="divide-y divide-carbon-100 border border-carbon-200/70 rounded-xl">
            {activeCutMethods.map((m) => {
              const exp = expectedByMethod[m] || 0;
              const cnt = Number(cutCounted[m]) || 0;
              const diff = round2(cnt - exp);
              return (
                <div key={m} className="p-3 grid grid-cols-12 items-center gap-2 text-xs">
                  <span className={isBlindCut ? 'col-span-6 font-bold text-carbon-900' : 'col-span-4 font-bold text-carbon-900'}>
                    {m}
                  </span>
                  <div className={isBlindCut ? 'col-span-6' : 'col-span-3'}>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={cutCounted[m] ?? ''}
                      onChange={(e) => setCutCounted((prev) => ({ ...prev, [m]: e.target.value }))}
                      className="w-full rounded-lg border border-carbon-200 px-2 py-1.5 text-xs font-bold tabular-nums"
                    />
                  </div>
                  {!isBlindCut && (
                    <>
                      <span className="col-span-2 text-right text-carbon-500 tabular-nums">{formatMXN(exp)}</span>
                      <span className="col-span-3 text-right">
                        {diff === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                            Exacto
                          </span>
                        ) : diff > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-bold">
                            +{formatMXN(diff)}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10px] font-bold">
                            -{formatMXN(Math.abs(diff))}
                          </span>
                        )}
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-carbon-700 mb-1">Retiro de efectivo por corte</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={cutWithdraw}
                onChange={(e) => setCutWithdraw(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block font-semibold text-carbon-700 mb-1">Comentarios (opcional)</label>
              <input
                type="text"
                value={cutComments}
                onChange={(e) => setCutComments(e.target.value)}
                placeholder="Registra comentarios de este corte"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2"
              />
            </div>
          </div>
        </div>
      </ResponsiveModal>

      {/* Modal Asociar Métodos a Banco (Página 48) */}
      <ResponsiveModal
        open={associateOpen}
        onClose={() => setAssociateOpen(false)}
        title="Asociar Métodos"
        maxWidth="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => {
              setAssociateOpen(false);
              setNewMethodOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
          >
            + Crear Método de Pago
          </button>
        }
      >
        <div className="space-y-3">
          {paymentMethods
            .filter((pm) => !pm.isSystem)
            .map((pm) => (
              <div key={pm.id} className="p-3.5 rounded-xl border border-carbon-200 space-y-2 text-xs">
                <p className="font-bold text-carbon-950">{pm.name}</p>
                <select
                  value={pm.bankAccountId || ''}
                  onChange={(e) => {
                    updatePaymentMethod(pm.id, { bankAccountId: e.target.value || undefined });
                    onNotify(`Método "${pm.name}" actualizado.`);
                  }}
                  className="w-full rounded-lg border border-carbon-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Sin Banco Asociado</option>
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.kind})
                    </option>
                  ))}
                </select>
              </div>
            ))}
        </div>
      </ResponsiveModal>

      {/* Modal Importar Extracto Bancario (CSV real + periodo actual) */}
      <ResponsiveModal
        open={importExtractOpen}
        onClose={() => setImportExtractOpen(false)}
        title="Importar Extracto Bancario"
        subtitle={
          selectedBankAccount
            ? `Extracto de ${selectedBankAccount.name} · ${new Date().toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })}`
            : ''
        }
        maxWidth="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => setImportExtractOpen(false)}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cerrar
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          <label className="block p-6 rounded-2xl border-2 border-dashed border-carbon-300 hover:border-emerald-500 text-center space-y-2 cursor-pointer transition-colors">
            <Upload className="h-7 w-7 text-emerald-600 mx-auto" />
            <p className="font-bold text-carbon-900">Seleccionar archivo .CSV del banco</p>
            <p className="text-carbon-500">Columnas esperadas: Fecha, Descripción, Monto (positivo = abono, negativo = cargo/comisión)</p>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file || !selectedBankAccount) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const text = String(reader.result || '');
                  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                  const rows: { date: string; description: string; amount: number }[] = [];
                  for (const line of lines.slice(1)) {
                    const cols = parseCsvLine(line);
                    const date = cols[0] || new Date().toLocaleDateString('es-MX');
                    const description = cols[1] || 'Movimiento bancario';
                    const rawAmt = Number(String(cols[2] || '0').replace(/[^0-9.-]/g, ''));
                    if (Number.isFinite(rawAmt) && rawAmt !== 0) {
                      rows.push({ date, description, amount: round2(rawAmt) });
                    }
                  }
                  if (rows.length === 0) {
                    onNotify('No se encontraron movimientos válidos en el archivo CSV.');
                    return;
                  }
                  const periodKey = new Date().toISOString().slice(0, 7);
                  importBankStatements(selectedBankAccount.id, periodKey, rows);
                  setImportExtractOpen(false);
                  onNotify(`Extracto importado (${rows.length} movimientos) para ${periodKey}.`);
                };
                reader.readAsText(file);
              }}
            />
          </label>
          <button
            type="button"
            onClick={() =>
              downloadCsv('plantilla-extracto-bancario.csv', ['Fecha', 'Descripcion', 'Monto'], [
                [new Date().toLocaleDateString('es-MX'), 'ABONO TERMINAL POS', '1250.00'],
                [new Date().toLocaleDateString('es-MX'), 'COMISION BANCARIA', '-24.50'],
              ])
            }
            className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:underline cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Descargar plantilla CSV de extracto
          </button>
        </div>
      </ResponsiveModal>

      {/* Modal Nuevo Método de Pago (Páginas 50–60) */}
      <ResponsiveModal
        open={newMethodOpen}
        onClose={() => setNewMethodOpen(false)}
        title="Nuevo Método de Pago"
        maxWidth="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewMethodOpen(false)}
              className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!pmName.trim()}
              onClick={() => {
                addPaymentMethod({
                  name: pmName.trim(),
                  satForm: pmSatForm,
                  allowedUsage: pmUsage,
                  enabled: true,
                  bankAccountId: pmBankId || undefined,
                });
                setNewMethodOpen(false);
                onNotify(`Método de pago "${pmName.trim()}" agregado.`);
              }}
              className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
            >
              Agregar
            </button>
          </>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Nombre *</label>
            <input
              type="text"
              maxLength={35}
              value={pmName}
              onChange={(e) => setPmName(e.target.value)}
              placeholder="Ej: Tarjeta de crédito Visa / Clip / Mercado Pago"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Forma de Pago del SAT</label>
            <select
              value={pmSatForm}
              onChange={(e) => setPmSatForm(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
            >
              {SAT_PAYMENT_FORMS.map((f) => (
                <option key={f.code} value={f.label}>
                  {f.code} · {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1.5">Usos Permitidos</label>
            <div className="flex gap-2">
              {(['cobrar', 'pagar', 'ambas'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setPmUsage(u)}
                  className={`px-3.5 py-1.5 rounded-lg border font-semibold capitalize cursor-pointer ${
                    pmUsage === u ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white border-carbon-200 text-carbon-700'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-carbon-700">El dinero entra a (opcional)</label>
              <button
                type="button"
                onClick={() => setNewAccountOpen(true)}
                className="text-emerald-700 font-bold hover:underline cursor-pointer"
              >
                + Crear Cuenta
              </button>
            </div>
            <select
              value={pmBankId}
              onChange={(e) => setPmBankId(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">No Asociar Cuenta</option>
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.kind})
                </option>
              ))}
            </select>
          </div>
        </div>
      </ResponsiveModal>

      <ResponsiveModal
        open={newAccountOpen}
        onClose={() => setNewAccountOpen(false)}
        title="Crear Cuenta Bancaria / Digital"
        maxWidth="max-w-sm"
        footer={
          <button
            type="button"
            disabled={!accName.trim()}
            onClick={() => {
              const created = addBankAccount({ name: accName.trim(), kind: accKind, bankName: accName.trim() });
              setPmBankId(created.id);
              setAccName('');
              setNewAccountOpen(false);
            }}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold cursor-pointer"
          >
            Guardar Cuenta
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Nombre de la cuenta</label>
            <input
              type="text"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              placeholder="Ej: BBVA Negocio"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Tipo</label>
            <select
              value={accKind}
              onChange={(e) => setAccKind(e.target.value as BankAccount['kind'])}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2"
            >
              <option value="Cuenta Bancaria">Cuenta Bancaria</option>
              <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
              <option value="Cuenta Digital">Cuenta Digital</option>
            </select>
          </div>
        </div>
      </ResponsiveModal>

      {/* Modal Apertura Formal de Turno */}
      <ResponsiveModal
        open={shiftModalOpen}
        onClose={() => setShiftModalOpen(false)}
        title="Abrir Turno de Caja"
        subtitle={`${activeBranchName} · ${selectedRegisterName}`}
        maxWidth="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShiftModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-carbon-200 text-xs font-bold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={shiftLoading}
              onClick={() => void handleOpenShift()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {shiftLoading ? 'Abriendo…' : 'Confirmar Apertura'}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-carbon-700 mb-1">Fondo inicial en efectivo (MXN)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={shiftCashInput}
              onChange={(e) => setShiftCashInput(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm font-extrabold tabular-nums"
              placeholder="0.00"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['0', '200', '500', '1000', '2000'].map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setShiftCashInput(amt)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                  shiftCashInput === amt
                    ? 'bg-carbon-950 text-white border-carbon-950'
                    : 'bg-carbon-50 text-carbon-700 border-carbon-200 hover:bg-carbon-100'
                }`}
              >
                ${amt}
              </button>
            ))}
          </div>
          <div>
            <label className="block text-xs font-bold text-carbon-700 mb-1">Notas de apertura (opcional)</label>
            <input
              type="text"
              value={shiftNotesInput}
              onChange={(e) => setShiftNotesInput(e.target.value)}
              placeholder="Ej. Turno matutino, fondo completo"
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </ResponsiveModal>

      {/* ============================================================ */}
      {/* TAB 6: SEGURIDAD, TURNOS EN VIVO Y BITÁCORA DE AUDITORÍA     */}
      {/* ============================================================ */}
      {tab === 'seguridad' && (
        <div className="space-y-5">
          {/* Turnos abiertos en todas las sucursales */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-carbon-950">Turnos Abiertos en Vivo</h2>
                <p className="text-[11px] text-carbon-500">
                  Supervisa todas las cajas activas de tus sucursales. Si una PC sufrió un apagón, puedes forzar el cierre del turno aquí.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                {cashShifts.filter((s) => s.status === 'open').length} abiertos
              </span>
            </div>
            <div className="divide-y divide-carbon-100">
              {cashShifts.filter((s) => s.status === 'open').length === 0 ? (
                <p className="p-6 text-center text-xs text-carbon-400">
                  No hay turnos abiertos en este momento.
                </p>
              ) : (
                cashShifts
                  .filter((s) => s.status === 'open')
                  .map((sh) => (
                    <div key={sh.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          <span className="text-xs font-extrabold text-carbon-950">
                            {sh.branch} · {sh.registerName}
                          </span>
                          <span className="text-[11px] font-semibold text-carbon-600">
                            Cajero: {sh.openedByName}
                          </span>
                          {sh.deviceLabel && (
                            <span className="px-2 py-0.5 rounded-md bg-carbon-100 text-carbon-600 text-[10px] font-mono">
                              {sh.deviceLabel}
                            </span>
                          )}
                          {sh.conflictStatus === 'offline_conflict' && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Apertura Offline
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-carbon-500 mt-0.5">
                          Abierto: {formatShortDate(sh.openedAt)} · Fondo inicial: {formatMXN(sh.openingCash)}
                          {sh.lastSeenAt ? ` · Última actividad: ${formatShortDate(sh.lastSeenAt)}` : ''}
                        </p>
                      </div>
                      {hasPermission('cajas.forzar_cierre') && (
                        <button
                          type="button"
                          disabled={forcingShiftId === sh.id}
                          onClick={async () => {
                            setForcingShiftId(sh.id);
                            const res = await forceCloseCashShift({
                              sessionId: sh.id,
                              actorName: actorLabel,
                              reason: 'Cierre forzado por supervisor (recuperación / relevo)',
                            });
                            setForcingShiftId(null);
                            if (res.ok) {
                              onNotify(`Turno de ${sh.registerName} (${sh.branch}) cerrado forzadamente.`);
                            } else {
                              onNotify(res.error || 'No se pudo forzar el cierre.');
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          {forcingShiftId === sh.id ? 'Cerrando…' : 'Forzar cierre'}
                        </button>
                      )}
                    </div>
                  ))
              )}
            </div>
          </div>

          {/* Bitácora de Auditoría de Seguridad */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-carbon-950">Bitácora de Seguridad de Caja</h2>
                <p className="text-[11px] text-carbon-500">
                  Registro automático de autorizaciones con PIN Master, bloqueos de 10 intentos, cancelaciones, retiros y vaciados de carrito.
                </p>
              </div>
              <span className="text-xs font-bold text-carbon-500">{securityAuditLogs.length} eventos</span>
            </div>
            <div className="divide-y divide-carbon-100 max-h-[460px] overflow-y-auto">
              {securityAuditLogs.length === 0 ? (
                <p className="p-6 text-center text-xs text-carbon-400">
                  Aún no hay eventos de seguridad registrados.
                </p>
              ) : (
                securityAuditLogs.map((ev) => (
                  <div key={ev.id} className="px-5 py-3 flex flex-wrap items-start justify-between gap-2 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            ev.severity === 'critical'
                              ? 'bg-rose-100 text-rose-700'
                              : ev.severity === 'warning'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-carbon-100 text-carbon-600'
                          }`}
                        >
                          {ev.action.replace(/_/g, ' ')}
                        </span>
                        <span className="font-bold text-carbon-900">{ev.actorName}</span>
                        {ev.authorizedByName && (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            · Autorizó: {ev.authorizedByName}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-carbon-500">
                        {ev.branchName || 'Sucursal'} · {ev.registerName}
                        {ev.reason ? ` · Motivo: ${ev.reason}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] text-carbon-400 tabular-nums shrink-0">
                      {formatShortDate(ev.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <MethodBreakdownModal
        open={Boolean(breakdownMethod)}
        method={breakdownMethod}
        movements={breakdownMovs}
        onClose={() => setBreakdownMethod(null)}
        onSeeAllMovements={() => setTab('movimientos')}
      />

      {/* PIN Master para Retiros de Efectivo */}
      <SupervisorPinModal
        open={pendingWithdrawalPin !== null}
        title="Autorizar Retiro de Efectivo"
        description={
          pendingWithdrawalPin
            ? `Retiro de ${formatMXN(pendingWithdrawalPin.amount)} de ${selectedRegisterName}.`
            : undefined
        }
        requireReason={!pendingWithdrawalPin?.reason?.trim()}
        reasonPlaceholder="Motivo del retiro (ej. Pago a proveedor / sangría)"
        onCancel={() => setPendingWithdrawalPin(null)}
        onAuthorized={({ authorizedByName, reason }) => {
          if (!pendingWithdrawalPin) return;
          const finalReason = pendingWithdrawalPin.reason?.trim() || reason || 'Retiro autorizado';
          addCashMovement('retiro', pendingWithdrawalPin.amount, finalReason, activeBranchName, {
            register: selectedRegisterName,
            user: actorLabel,
          });
          logSecurityEvent({
            branchName: activeBranchName,
            registerName: selectedRegisterName,
            shiftId: activeShift?.id,
            action: 'cash_withdrawal_master_pin',
            severity: 'warning',
            actorName: actorLabel,
            authorizedByName,
            reason: finalReason,
            details: { amount: pendingWithdrawalPin.amount },
          });
          onNotify(`Retiro de ${formatMXN(pendingWithdrawalPin.amount)} autorizado por ${authorizedByName}.`);
          setPendingWithdrawalPin(null);
        }}
      />

      {/* PIN Master obligatorio para eliminar Corte Histórico + Auditoría crítica */}
      <SupervisorPinModal
        open={pendingDeleteCutPin !== null}
        title="Autorizar Eliminación de Corte Histórico"
        description={
          pendingDeleteCutPin
            ? `Eliminar corte de ${pendingDeleteCutPin.register} (${pendingDeleteCutPin.branch}) del ${formatShortDate(pendingDeleteCutPin.date)} por ${formatMXN(pendingDeleteCutPin.countedTotal)}.`
            : undefined
        }
        requireReason
        reasonPlaceholder="Motivo obligatorio de eliminación del corte histórico"
        onCancel={() => setPendingDeleteCutPin(null)}
        onAuthorized={({ authorizedByName, reason }) => {
          if (!pendingDeleteCutPin) return;
          const target = pendingDeleteCutPin;
          deleteCashCut(target.id);
          logSecurityEvent({
            branchName: target.branch,
            registerName: target.register,
            action: 'delete_cash_cut',
            severity: 'critical',
            actorName: actorLabel,
            authorizedByName,
            reason: reason || 'Eliminación de corte histórico',
            details: {
              cutId: target.id,
              cutDate: target.date,
              expectedTotal: target.expectedTotal,
              countedTotal: target.countedTotal,
              differenceTotal: target.differenceTotal,
            },
          });
          setSelectedCutId(null);
          setPendingDeleteCutPin(null);
          onNotify(`Corte histórico eliminado con autorización de ${authorizedByName} y registrado en auditoría.`);
        }}
      />
    </div>
  );
}
