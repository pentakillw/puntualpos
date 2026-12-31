import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  KeyRound,
  Lock,
  Monitor,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { usePreferences, type UserAccount } from '../../data/preferencesStore';
import {
  getDeviceLabel,
  isValidFourDigitPin,
  setDeviceLabel,
  type CashSecurityConfig,
  type CashSecurityProfile,
} from '../../lib/cashSecurity';
import type { PrefSectionProps } from './PrefsGeneralAndTeam';

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  badge?: string;
}

function ToggleRow({ title, description, checked, onChange, badge }: ToggleRowProps) {
  return (
    <label className="flex items-start justify-between gap-4 py-3.5 px-5 hover:bg-carbon-50/60 cursor-pointer transition-colors">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-carbon-900">{title}</span>
          {badge && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
              {badge}
            </span>
          )}
        </div>
        <p className="text-[11px] text-carbon-500 mt-0.5 leading-relaxed">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer mt-0.5 ${
          checked ? 'bg-emerald-600' : 'bg-carbon-300'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-1'
          }`}
        />
      </button>
    </label>
  );
}

const PROFILE_CARDS: {
  id: Exclude<CashSecurityProfile, 'personalizado'>;
  title: string;
  subtitle: string;
  highlights: string[];
  accent: string;
}[] = [
  {
    id: 'agil',
    title: 'Ágil',
    subtitle: 'Ideal si el dueño atiende directo',
    highlights: ['Turno opcional', 'Bloqueo PIN manual', 'Sin fricción en cobro'],
    accent: 'border-sky-200 bg-sky-50/40',
  },
  {
    id: 'estandar',
    title: 'Estándar',
    subtitle: 'Recomendado para 1 a 5 empleados',
    highlights: ['Turno obligatorio', '1 caja por empleado', 'PIN Master en cancelaciones y descuentos'],
    accent: 'border-emerald-300 bg-emerald-50/50',
  },
  {
    id: 'blindado',
    title: 'Blindado',
    subtitle: 'Sucursales y control anti-fraude total',
    highlights: ['Fondo inicial > $0', 'Corte de caja ciego', 'PIN Master para quitar ítems y editar'],
    accent: 'border-amber-300 bg-amber-50/50',
  },
];

export function CashSecurityPrefsView({ onNotify }: PrefSectionProps) {
  const {
    users,
    cashSecurity,
    updateCashSecurity,
    applyCashSecurityPreset,
    setUserPin,
    hasAnyMasterPinConfigured,
  } = usePreferences();

  const [terminalName, setTerminalName] = useState(() => getDeviceLabel());
  const [pinModalUser, setPinModalUser] = useState<UserAccount | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinMasterFlag, setPinMasterFlag] = useState(false);
  const [pinMaxDiscount, setPinMaxDiscount] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const setToggle = <K extends keyof CashSecurityConfig>(key: K, value: CashSecurityConfig[K], msg?: string) => {
    updateCashSecurity({ [key]: value } as Partial<CashSecurityConfig>);
    if (msg) onNotify(msg);
  };

  const openPinModal = (u: UserAccount) => {
    setPinModalUser(u);
    setPinInput('');
    setPinConfirm('');
    setPinMasterFlag(Boolean(u.isPinMaster || u.role === 'propietario'));
    setPinMaxDiscount(u.maxDiscountPercent != null ? String(u.maxDiscountPercent) : '');
    setPinError(null);
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModalUser) return;
    if (pinInput.trim() !== '') {
      if (!isValidFourDigitPin(pinInput)) {
        setPinError('El PIN debe tener exactamente 4 dígitos numéricos (0-9).');
        return;
      }
      if (pinInput !== pinConfirm) {
        setPinError('Los dos PIN no coinciden.');
        return;
      }
    }
    setPinSaving(true);
    setPinError(null);
    const maxDisc = pinMaxDiscount.trim() === '' ? null : Math.max(0, Math.min(100, Number(pinMaxDiscount) || 0));
    const res = await setUserPin(
      pinModalUser.id,
      pinInput.trim() === '' ? undefined : pinInput,
      {
        isPinMaster: pinMasterFlag,
        maxDiscountPercent: maxDisc,
      }
    );
    setPinSaving(false);
    if (!res.ok) {
      setPinError(res.error || 'No se pudo guardar el PIN.');
      return;
    }
    onNotify(`Seguridad de PIN actualizada para ${pinModalUser.firstName} ${pinModalUser.lastName}.`);
    setPinModalUser(null);
  };

  const handleClearPin = async (u: UserAccount) => {
    const res = await setUserPin(u.id, null, { isPinMaster: u.isPinMaster });
    if (res.ok) {
      onNotify(`PIN eliminado para ${u.firstName} ${u.lastName}.`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h2 className="font-display text-xl font-bold text-carbon-950">Seguridad de Caja</h2>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
            Perfil: {cashSecurity.profile.charAt(0).toUpperCase() + cashSecurity.profile.slice(1)}
          </span>
        </div>
        <p className="text-xs text-carbon-500 mt-0.5">
          Configura las reglas de apertura, bloqueo por PIN inteligente, autorizaciones con PIN Master y controles anti-fraude. Se sincroniza al instante en todas tus cajas.
        </p>
      </div>

      {!hasAnyMasterPinConfigured && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900">
            <p className="font-bold">Aún no has configurado un PIN Master de 4 dígitos</p>
            <p className="mt-0.5 text-amber-800">
              Asigna un PIN al propietario o gerente en la tabla inferior para activar el bloqueo rápido de caja y las autorizaciones instantáneas sin cerrar sesión.
            </p>
          </div>
        </div>
      )}

      {/* Perfiles Rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {PROFILE_CARDS.map((card) => {
          const active = cashSecurity.profile === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                applyCashSecurityPreset(card.id);
                onNotify(`Perfil de seguridad "${card.title}" aplicado a todas las cajas.`);
              }}
              className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                active
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-sm'
                  : `${card.accent} hover:border-carbon-400`
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-sm font-extrabold text-carbon-950 flex items-center gap-1.5">
                  {card.id === 'blindado' ? (
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                  ) : card.id === 'estandar' ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Shield className="h-4 w-4 text-sky-600" />
                  )}
                  {card.title}
                </span>
                {active && (
                  <span className="h-5 w-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </div>
              <p className="text-[11px] text-carbon-600 mt-1">{card.subtitle}</p>
              <ul className="mt-2.5 space-y-1">
                {card.highlights.map((h) => (
                  <li key={h} className="text-[11px] text-carbon-700 flex items-center gap-1.5">
                    <span className="h-1 w-1 rounded-full bg-carbon-400" />
                    {h}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      {/* Gestión de PINs del Equipo y PIN Master */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-carbon-900 flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-emerald-600" />
              PINs de 4 Dígitos y Autorizadores PIN Master
            </h3>
            <p className="text-[11px] text-carbon-500 mt-0.5">
              Cada cajero usa su PIN para desbloquear rápido su caja. Los usuarios marcados como <strong>PIN Master</strong> autorizan cancelaciones, descuentos y salidas en segundos.
            </p>
          </div>
        </div>
        <div className="divide-y divide-carbon-100">
          {users.map((u) => (
            <div key={u.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-carbon-950">
                    {u.firstName} {u.lastName}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-carbon-100 text-carbon-600 text-[10px] font-semibold capitalize">
                    {u.role}
                  </span>
                  {(u.isPinMaster || u.role === 'propietario') && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                      <UserCheck className="h-2.5 w-2.5" />
                      PIN Master
                    </span>
                  )}
                  {u.pinHash ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                      PIN Activo (••••)
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-semibold">
                      Sin PIN
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-carbon-500 mt-0.5">
                  {u.email || 'Usuario local'}
                  {u.maxDiscountPercent != null ? ` · Tope de descuento: ${u.maxDiscountPercent}%` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openPinModal(u)}
                  className="px-3 py-1.5 rounded-xl bg-carbon-950 hover:bg-carbon-800 text-white text-[11px] font-bold cursor-pointer"
                >
                  {u.pinHash ? 'Cambiar PIN / Rol' : 'Configurar PIN'}
                </button>
                {u.pinHash && (
                  <button
                    type="button"
                    onClick={() => void handleClearPin(u)}
                    className="px-2.5 py-1.5 rounded-xl border border-carbon-200 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 1. Apertura de Turno, Fondo y Multi-Sucursal */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden divide-y divide-carbon-100">
        <div className="px-5 py-3.5 bg-carbon-50/50">
          <h3 className="text-xs font-bold text-carbon-900">1. Apertura de Turno, Fondo Inicial y Multi-Sucursal</h3>
        </div>
        <ToggleRow
          title="Exigir turno abierto para poder cobrar"
          description="Impide registrar ventas en el POS si la caja aún no ha sido aperturada formalmente."
          badge="Recomendado"
          checked={cashSecurity.requireOpenShiftToSell}
          onChange={(v) => setToggle('requireOpenShiftToSell', v, 'Regla de apertura obligatoria actualizada.')}
        />
        <ToggleRow
          title="Permitir abrir caja sin fondo inicial ($0.00)"
          description="Si está desactivado, exigirás un fondo inicial mayor a $0.00 MXN o autorización con PIN Master para abrir en ceros."
          checked={cashSecurity.allowZeroOpeningCash}
          onChange={(v) => setToggle('allowZeroOpeningCash', v, 'Regla de fondo inicial actualizada.')}
        />
        <ToggleRow
          title="Bloquear doble turno por empleado entre sucursales/cajas"
          description="Un mismo usuario no podrá abrir otra caja en otra sucursal si ya tiene un turno abierto sin cerrar."
          badge="Anti-duplicado"
          checked={cashSecurity.oneOpenShiftPerUser}
          onChange={(v) => setToggle('oneOpenShiftPerUser', v, 'Control de 1 turno por empleado actualizado.')}
        />
        <ToggleRow
          title="Requerir internet para aperturar la caja"
          description="Evita conflictos si dos computadoras intentan abrir la misma caja al mismo tiempo estando desconectadas. Una vez abierta, podrás vender 100% offline."
          checked={cashSecurity.requireOnlineToOpenShift}
          onChange={(v) => setToggle('requireOnlineToOpenShift', v, 'Regla de apertura en línea actualizada.')}
        />
        <ToggleRow
          title="Vincular esta computadora a su caja física"
          description="Recuerda automáticamente la caja asignada a este equipo para evitar que el cajero cobre en la caja equivocada."
          checked={cashSecurity.bindRegisterToDevice}
          onChange={(v) => setToggle('bindRegisterToDevice', v, 'Vínculo de terminal actualizado.')}
        />
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-carbon-700">
            <Monitor className="h-4 w-4 text-carbon-400" />
            <span className="font-semibold">Nombre de esta terminal:</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={terminalName}
              onChange={(e) => setTerminalName(e.target.value)}
              placeholder="Ej. Mostrador 1"
              className="rounded-xl border border-carbon-200 px-3 py-1.5 text-xs font-semibold text-carbon-900 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => {
                setDeviceLabel(terminalName);
                onNotify(`Terminal identificada como "${terminalName.trim()}".`);
              }}
              className="px-3 py-1.5 rounded-xl bg-carbon-100 hover:bg-carbon-200 text-xs font-bold text-carbon-800 cursor-pointer"
            >
              Guardar
            </button>
          </div>
        </div>
      </div>

      {/* 2. Salida de Caja (Modo Kiosco) y PIN Inteligente */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden divide-y divide-carbon-100">
        <div className="px-5 py-3.5 bg-carbon-50/50">
          <h3 className="text-xs font-bold text-carbon-900 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-emerald-600" />
            2. Modo Kiosco (Salida de Caja) y PIN Inteligente de 4 Dígitos
          </h3>
        </div>
        <ToggleRow
          title="Restringir salida de caja según permisos del usuario"
          description="Los cajeros sin permiso 'Salir de caja al panel administrativo' no podrán salir del POS salvo con PIN Master de un supervisor."
          badge="Modo Kiosco"
          checked={cashSecurity.kioskLockExitWithoutPermission}
          onChange={(v) => setToggle('kioskLockExitWithoutPermission', v, 'Control de salida de caja actualizado.')}
        />
        <ToggleRow
          title="Permanecer en el POS al completar cada venta"
          description="Evita sacar al cajero al módulo de ventas tras cobrar, dejándolo listo de inmediato para el siguiente cliente."
          checked={cashSecurity.stayInPosAfterSale}
          onChange={(v) => setToggle('stayInPosAfterSale', v)}
        />
        <ToggleRow
          title="Activar bloqueo rápido con PIN Inteligente (4 dígitos)"
          description="Permite pausar la caja sin cerrar turno. Al teclear el 4.º dígito correcto desbloquea al instante sin pulsar Enter."
          checked={cashSecurity.pinLockEnabled}
          onChange={(v) => setToggle('pinLockEnabled', v, 'Bloqueo con PIN inteligente actualizado.')}
        />
        <div className="px-5 py-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-bold text-carbon-700 mb-1">
              Bloqueo automático por inactividad
            </label>
            <select
              value={cashSecurity.autoLockMinutes}
              onChange={(e) => setToggle('autoLockMinutes', Number(e.target.value))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-semibold text-carbon-900 bg-white focus:outline-none focus:border-emerald-500"
            >
              <option value={0}>Desactivado (solo manual)</option>
              <option value={2}>2 minutos</option>
              <option value={3}>3 minutos</option>
              <option value={5}>5 minutos</option>
              <option value={10}>10 minutos</option>
              <option value={15}>15 minutos</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-carbon-700 mb-1">
              Máximo de intentos de PIN
            </label>
            <input
              type="number"
              min={3}
              max={20}
              value={cashSecurity.pinMaxAttempts}
              onChange={(e) =>
                setToggle('pinMaxAttempts', Math.max(3, Math.min(20, Number(e.target.value) || 10)))
              }
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-bold text-carbon-900 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-carbon-700 mb-1">
              Minutos de bloqueo tras fallar
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={cashSecurity.pinLockoutMinutes}
              onChange={(e) =>
                setToggle('pinLockoutMinutes', Math.max(1, Math.min(60, Number(e.target.value) || 10)))
              }
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-bold text-carbon-900 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      </div>

      {/* 3. Autorizaciones Rápidas con PIN Master */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden divide-y divide-carbon-100">
        <div className="px-5 py-3.5 bg-carbon-50/50">
          <h3 className="text-xs font-bold text-carbon-900">
            3. Autorizaciones Instantáneas con PIN Master (Sin Cerrar Sesión)
          </h3>
        </div>
        <ToggleRow
          title="Pedir PIN Master para cancelar ventas"
          description="Si el cajero no tiene permiso de cancelar, un supervisor autoriza en 2 segundos con su PIN Master."
          checked={cashSecurity.requireMasterPinForCancelSale}
          onChange={(v) => setToggle('requireMasterPinForCancelSale', v)}
        />
        <ToggleRow
          title="Pedir PIN Master para devoluciones"
          description="Protege devoluciones de mercancía y reembolsos de efectivo."
          checked={cashSecurity.requireMasterPinForReturnSale}
          onChange={(v) => setToggle('requireMasterPinForReturnSale', v)}
        />
        <ToggleRow
          title="Pedir PIN Master para quitar productos del carrito"
          description="Previene el fraude de escanear, cobrar en efectivo y borrar artículos antes de cerrar el ticket."
          checked={cashSecurity.requireMasterPinForVoidItem}
          onChange={(v) => setToggle('requireMasterPinForVoidItem', v)}
        />
        <ToggleRow
          title="Pedir PIN Master para vaciar carrito completo"
          description="Exige autorización de supervisor cuando un cajero intenta borrar todo un ticket en curso."
          checked={cashSecurity.requireMasterPinForClearCart}
          onChange={(v) => setToggle('requireMasterPinForClearCart', v)}
        />
        <ToggleRow
          title="Pedir PIN Master para entrada de importe manual"
          description="Evita cobros de artículos genéricos sin código de barras sin supervisión."
          checked={cashSecurity.requireMasterPinForManualPrice}
          onChange={(v) => setToggle('requireMasterPinForManualPrice', v)}
        />
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <label className="flex items-center gap-2.5 text-xs font-bold text-carbon-900 cursor-pointer">
              <input
                type="checkbox"
                checked={cashSecurity.requireMasterPinForDiscountOver}
                onChange={(e) => setToggle('requireMasterPinForDiscountOver', e.target.checked)}
                className="accent-emerald-600 rounded"
              />
              <span>Pedir PIN Master al superar el descuento máximo del cajero</span>
            </label>
            <p className="text-[11px] text-carbon-500 mt-0.5 pl-6">
              Descuentos menores pasan directo; cualquier descuento mayor solicita PIN Master.
            </p>
          </div>
          {cashSecurity.requireMasterPinForDiscountOver && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-carbon-600">Tope:</span>
              <input
                type="number"
                min={0}
                max={100}
                value={cashSecurity.maxCashierDiscountPercent}
                onChange={(e) =>
                  setToggle(
                    'maxCashierDiscountPercent',
                    Math.max(0, Math.min(100, Number(e.target.value) || 0))
                  )
                }
                className="w-20 rounded-xl border border-carbon-200 px-2.5 py-1.5 text-xs font-bold text-carbon-900 text-right"
              />
              <span className="text-xs font-bold text-carbon-500">%</span>
            </div>
          )}
        </div>
        <ToggleRow
          title="Pedir PIN Master para retiros de efectivo de caja"
          description="Todo retiro / sangría de efectivo queda autorizado y registrado en la bitácora."
          checked={cashSecurity.requireMasterPinForCashWithdrawal}
          onChange={(v) => setToggle('requireMasterPinForCashWithdrawal', v)}
        />
        <ToggleRow
          title="Pedir PIN Master para crear productos rápidos desde el POS"
          description="Impide que cajeros sin permiso agreguen productos arbitrarios al catálogo desde caja."
          checked={cashSecurity.requireMasterPinForQuickCreateProduct}
          onChange={(v) => setToggle('requireMasterPinForQuickCreateProduct', v)}
        />
      </div>

      {/* 4. Controles Anti-Fraude y Efectivo */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden divide-y divide-carbon-100">
        <div className="px-5 py-3.5 bg-carbon-50/50">
          <h3 className="text-xs font-bold text-carbon-900">4. Controles Anti-Fraude y Efectivo en Caja</h3>
        </div>
        <ToggleRow
          title="Corte de Caja Ciego (Blind Cash Cut)"
          description="Oculta al cajero el monto esperado por el sistema mientras cuenta su dinero. Al finalizar, solo administradores ven la diferencia exacta."
          badge="Anti-robo"
          checked={cashSecurity.blindCashCut}
          onChange={(v) => setToggle('blindCashCut', v, 'Modo de Corte Ciego actualizado.')}
        />
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-carbon-900">Alerta de efectivo máximo en cajón (Sangría)</p>
            <p className="text-[11px] text-carbon-500 mt-0.5">
              Avisa al cajero cuando el efectivo acumulado supera este monto para realizar un retiro parcial seguro (0 = desactivado).
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-carbon-500">$</span>
            <input
              type="number"
              min={0}
              step={500}
              value={cashSecurity.maxCashInDrawerAlert}
              onChange={(e) =>
                setToggle('maxCashInDrawerAlert', Math.max(0, Number(e.target.value) || 0))
              }
              className="w-28 rounded-xl border border-carbon-200 px-3 py-1.5 text-xs font-bold text-carbon-900 text-right tabular-nums"
            />
            <span className="text-[11px] font-semibold text-carbon-500">MXN</span>
          </div>
        </div>
        <ToggleRow
          title="Registrar en bitácora cada vaciado de carrito y artículo borrado"
          description="Guarda evidencia de tickets cancelados antes de cobrar para detectar fugas en mostrador."
          checked={cashSecurity.logCartClearsAndVoids}
          onChange={(v) => setToggle('logCartClearsAndVoids', v)}
        />
        <ToggleRow
          title="Marcar reimpresiones de ticket como COPIA"
          description="Evita fraudes de doble entrega o devolución usando el mismo ticket impreso dos veces."
          checked={cashSecurity.markReprintedTicketsAsCopy}
          onChange={(v) => setToggle('markReprintedTicketsAsCopy', v)}
        />
      </div>

      {/* Modal Configurar PIN de Usuario */}
      {pinModalUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-carbon-950/60 backdrop-blur-xs">
          <form
            onSubmit={handleSavePin}
            className="w-full max-w-md rounded-3xl bg-white border border-carbon-200 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-extrabold text-carbon-950">
                  Configurar PIN de 4 dígitos
                </h3>
                <p className="text-xs text-carbon-500">
                  {pinModalUser.firstName} {pinModalUser.lastName} · {pinModalUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPinModalUser(null)}
                className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-carbon-700 mb-1">Nuevo PIN (4 dígitos)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder={pinModalUser.pinHash ? '••••' : 'Ej. 4829'}
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-center text-lg font-mono font-extrabold tracking-[0.4em] focus:outline-none focus:border-emerald-500"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-carbon-700 mb-1">Confirmar PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-center text-lg font-mono font-extrabold tracking-[0.4em] focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={pinMasterFlag}
                onChange={(e) => setPinMasterFlag(e.target.checked)}
                className="accent-amber-600 mt-0.5 rounded"
              />
              <span className="text-xs text-amber-950">
                <strong className="block">Autorizador PIN Master</strong>
                <span className="text-[11px] text-amber-800">
                  Permite autorizar cancelaciones, descuentos, retiros y desbloqueos de emergencia en cualquier caja.
                </span>
              </span>
            </label>

            <div>
              <label className="block text-xs font-bold text-carbon-700 mb-1">
                Tope de descuento personal (%) — opcional
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={pinMaxDiscount}
                onChange={(e) => setPinMaxDiscount(e.target.value)}
                placeholder={`Por defecto: ${cashSecurity.maxCashierDiscountPercent}%`}
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-emerald-500"
              />
            </div>

            {pinError && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                {pinError}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPinModalUser(null)}
                className="flex-1 py-2.5 rounded-xl border border-carbon-200 text-xs font-bold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pinSaving}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {pinSaving ? 'Guardando…' : 'Guardar PIN'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
