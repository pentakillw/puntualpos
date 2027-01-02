import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Edit3,
  Gift,
  HelpCircle,
  Info,
  Landmark,
  Link2,
  Mail,
  MoreHorizontal,
  PlayCircle,
  Plus,
  Receipt,
  RefreshCw,
  Rocket,
  Search,
  Smartphone,
  Smile,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  SAT_PAYMENT_FORMS,
  SAT_TAX_REGIMES,
  useBusiness,
  type BankAccount,
  type PaymentMethodConfig,
} from '../../data/businessStore';
import { formatMXN, useInventory, type BranchName } from '../../data/inventoryStore';
import { usePreferences, type EmailNotificationRule } from '../../data/preferencesStore';
import { useAuth } from '../../data/authStore';
import type { PrefSectionProps } from './PrefsGeneralAndTeam';

/* ================================================================== */
/* 1. FACTURACIÓN (Por Sucursal + Sello Digital CSD)                  */
/* ================================================================== */

export function InvoicingPrefsView({ onNotify }: PrefSectionProps) {
  const { branches } = usePreferences();
  const { branchFiscalConfigs, updateBranchFiscalConfig } = useBusiness();
  const [modalBranch, setModalBranch] = useState<string | null>(null);
  const [cerName, setCerName] = useState('');
  const [keyName, setKeyName] = useState('');
  const [keyPass, setKeyPass] = useState('');
  const [rfc, setRfc] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [taxRegime, setTaxRegime] = useState(SAT_TAX_REGIMES[0]);

  const openBranchCsd = (branchName: string) => {
    const existing = branchFiscalConfigs.find((c) => c.branch === branchName);
    setModalBranch(branchName);
    setCerName(existing?.csdLoaded ? 'certificado_sat.cer' : '');
    setKeyName(existing?.csdLoaded ? 'llave_privada.key' : '');
    setKeyPass('');
    setRfc(existing?.rfc || '');
    setRazonSocial(existing?.razonSocial || '');
    setPostalCode(existing?.postalCode || '');
    setTaxRegime(existing?.taxRegime || SAT_TAX_REGIMES[0]);
  };

  const handleSaveCsd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalBranch) return;
    updateBranchFiscalConfig(modalBranch as BranchName, {
      rfc: rfc.trim().toUpperCase() || 'XAXX010101000',
      razonSocial: razonSocial.trim() || 'MI EMPRESA SA DE CV',
      postalCode: postalCode.trim() || '06600',
      taxRegime,
      csdLoaded: true,
    });
    onNotify(`Sello Digital (CSD) y datos fiscales CFDI 4.0 guardados para ${modalBranch}.`);
    setModalBranch(null);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Facturación</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Carga tu Sello Digital (CSD) del SAT por sucursal para timbrar facturas CFDI 4.0.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Configuración por Sucursal</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {branches.map((b) => {
            const cfg = branchFiscalConfigs.find((c) => c.branch === b.name);
            const configured = Boolean(cfg?.csdLoaded);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => openBranchCsd(b.name)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-carbon-50/70 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-carbon-900">{b.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          configured ? 'bg-emerald-50 text-emerald-700' : 'bg-carbon-100 text-carbon-500'
                        }`}
                      >
                        {configured ? 'Configurada' : 'Sin Configurar'}
                      </span>
                    </div>
                    <p className="text-xs text-carbon-400 mt-0.5">
                      {configured
                        ? `${cfg?.rfc} · ${cfg?.razonSocial}`
                        : 'Sin datos de facturación'}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-carbon-400" />
              </button>
            );
          })}
        </div>
      </div>

      {modalBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveCsd}
            className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-carbon-950">
                  Comencemos cargando tu Sello Digital
                </h3>
                <p className="text-xs text-carbon-500">{modalBranch} · CFDI 4.0</p>
              </div>
              <button
                type="button"
                onClick={() => setModalBranch(null)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Certificado (.cer)</label>
                <input
                  type="file"
                  accept=".cer"
                  onChange={(e) => setCerName(e.target.files?.[0]?.name || '')}
                  className="block w-full text-xs text-carbon-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-carbon-200 file:text-xs file:font-semibold file:bg-carbon-50 file:text-carbon-700 hover:file:bg-carbon-100"
                />
                {cerName && <p className="text-[11px] text-emerald-700 mt-1">Archivo: {cerName}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Llave Privada (.key)</label>
                <input
                  type="file"
                  accept=".key"
                  onChange={(e) => setKeyName(e.target.files?.[0]?.name || '')}
                  className="block w-full text-xs text-carbon-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-carbon-200 file:text-xs file:font-semibold file:bg-carbon-50 file:text-carbon-700 hover:file:bg-carbon-100"
                />
                {keyName && <p className="text-[11px] text-emerald-700 mt-1">Archivo: {keyName}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                  Contraseña de la Llave Privada
                </label>
                <input
                  type="password"
                  value={keyPass}
                  onChange={(e) => setKeyPass(e.target.value)}
                  placeholder="Ingresar contraseña"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="pt-3 border-t border-carbon-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">RFC Emisor</label>
                  <input
                    type="text"
                    value={rfc}
                    onChange={(e) => setRfc(e.target.value.toUpperCase())}
                    placeholder="XAXX010101000"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Código Postal</label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="06600"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Razón Social</label>
                  <input
                    type="text"
                    value={razonSocial}
                    onChange={(e) => setRazonSocial(e.target.value)}
                    placeholder="MI NEGOCIO SA DE CV"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Régimen Fiscal</label>
                  <select
                    value={taxRegime}
                    onChange={(e) => setTaxRegime(e.target.value)}
                    className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                  >
                    {SAT_TAX_REGIMES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="text-[11px] text-carbon-400">
                El Sello Digital te lo otorga el SAT para que puedas facturar CFDI 4.0.
              </p>
            </div>

            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalBranch(null)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Continuar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 2. MONEDERO ELECTRÓNICO                                            */
/* ================================================================== */

export function WalletPrefsView({ onNotify }: PrefSectionProps) {
  const { walletConfig, updateWalletConfig } = useBusiness();
  const { categories, products } = useInventory();
  const { branches, priceListsPrefs } = usePreferences();

  const [presetChoice, setPresetChoice] = useState<'1' | '2' | '3' | 'custom'>('1');
  const [customPct, setCustomPct] = useState(5);
  const [catSearch, setCatSearch] = useState('');
  const [prodSearch, setProdSearch] = useState('');

  const selectedPct = presetChoice === 'custom' ? customPct : Number(presetChoice);

  if (!walletConfig.enabled) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-carbon-950">Monedero Electrónico</h2>
          <button
            type="button"
            onClick={() => onNotify('Tutorial de Monedero Electrónico: tus clientes acumulan cashback en cada compra.')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            <PlayCircle className="h-3.5 w-3.5" /> Ver Tutorial
          </button>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-7 p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-carbon-950">
              ¡Ofrece recompensas a tus clientes para que regresen!
            </h3>
            <p className="text-xs font-semibold text-carbon-600">Porcentaje a Otorgar:</p>
            <div className="space-y-2.5">
              {[
                { id: '1' as const, label: '1% de sus compras' },
                { id: '2' as const, label: '2% de sus compras' },
                { id: '3' as const, label: '3% de sus compras' },
                { id: 'custom' as const, label: 'Porcentaje personalizado' },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 cursor-pointer transition ${
                    presetChoice === opt.id
                      ? 'border-emerald-500 bg-emerald-50/40'
                      : 'border-carbon-200 hover:bg-carbon-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5 text-xs font-semibold text-carbon-800">
                    <input
                      type="radio"
                      name="walletPreset"
                      checked={presetChoice === opt.id}
                      onChange={() => setPresetChoice(opt.id)}
                      className="accent-emerald-600"
                    />
                    {opt.label}
                  </span>
                  {opt.id === 'custom' && presetChoice === 'custom' && (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0.5}
                        max={50}
                        step={0.5}
                        value={customPct}
                        onChange={(e) => setCustomPct(Math.max(0.5, Number(e.target.value) || 1))}
                        className="w-16 rounded-lg border border-carbon-200 px-2 py-1 text-xs font-mono text-right bg-white"
                      />
                      <span className="text-xs font-bold text-carbon-500">%</span>
                    </div>
                  )}
                </label>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                updateWalletConfig({ enabled: true, cashbackPercent: selectedPct });
                onNotify(`Monedero Electrónico activado con ${selectedPct}% de recompensa.`);
              }}
              className="mt-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              Activar Monedero Electrónico
            </button>
          </div>

          <div className="lg:col-span-5 bg-gradient-to-br from-carbon-950 via-emerald-950 to-teal-950 p-8 text-white flex flex-col justify-center gap-6">
            <div className="flex items-center gap-4">
              <span className="h-11 w-11 rounded-full bg-white/10 ring-1 ring-white/15 flex items-center justify-center shrink-0">
                <Banknote className="h-5 w-5 text-emerald-300" />
              </span>
              <div>
                <p className="text-xs text-emerald-200/80">Tus clientes gastan</p>
                <p className="text-lg font-display font-bold">$100</p>
              </div>
            </div>

            <div className="ml-5 h-6 w-px bg-emerald-400/30" />

            <div className="flex items-center gap-4">
              <span className="h-11 w-11 rounded-full bg-white/10 ring-1 ring-white/15 flex items-center justify-center shrink-0">
                <Wallet className="h-5 w-5 text-emerald-300" />
              </span>
              <div>
                <p className="text-xs text-emerald-200/80">Reciben en Monedero</p>
                <p className="text-lg font-display font-bold">${selectedPct}</p>
              </div>
            </div>

            <div className="ml-5 h-6 w-px bg-emerald-400/30" />

            <div className="flex items-center gap-4">
              <span className="h-11 w-11 rounded-full bg-white/10 ring-1 ring-white/15 flex items-center justify-center shrink-0">
                <Smile className="h-5 w-5 text-emerald-300" />
              </span>
              <div>
                <p className="text-sm font-bold">¡Regresan a tu Tienda!</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const toggleAllowedBranch = (branchName: string) => {
    const curr = walletConfig.allowedBranches ?? [];
    const next = curr.includes(branchName) ? curr.filter((b) => b !== branchName) : [...curr, branchName];
    updateWalletConfig({ allowedBranches: next });
  };

  const toggleAllowedPriceList = (listName: string) => {
    const curr = walletConfig.allowedPriceLists ?? [];
    const next = curr.includes(listName) ? curr.filter((l) => l !== listName) : [...curr, listName];
    updateWalletConfig({ allowedPriceLists: next });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Monedero Electrónico</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Activo · Tus clientes acumulan saldo automáticamente en cada venta registrada.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNotify('El Monedero Electrónico acumula puntos automáticamente al cobrar en POS.')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
        >
          <PlayCircle className="h-3.5 w-3.5" /> Ver Tutorial
        </button>
      </div>

      {/* Porcentaje a Otorgar */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Porcentaje a Otorgar</h3>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center rounded-xl border border-carbon-200 overflow-hidden w-28">
              <input
                type="number"
                min={0.5}
                max={50}
                step={0.5}
                value={walletConfig.cashbackPercent}
                onChange={(e) =>
                  updateWalletConfig({ cashbackPercent: Math.max(0.5, Number(e.target.value) || 1) })
                }
                className="w-full px-3 py-2 text-xs font-mono font-bold text-carbon-900 focus:outline-none"
              />
              <span className="px-2.5 py-2 bg-carbon-50 border-l border-carbon-200 text-xs font-bold text-carbon-500">
                %
              </span>
            </div>
            <span className="text-xs text-carbon-600">del total de la venta</span>
          </div>
          <p className="text-xs text-carbon-600 pt-2 border-t border-carbon-100">
            En una venta de $100, el cliente obtendrá{' '}
            <strong className="text-emerald-700 font-bold">💳 ${walletConfig.cashbackPercent}</strong>
          </p>
        </div>
      </div>

      {/* Porcentajes Especiales */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Porcentajes Especiales</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(walletConfig.specialCategoryEnabled)}
                onChange={(e) => updateWalletConfig({ specialCategoryEnabled: e.target.checked })}
                className="accent-emerald-600 rounded"
              />
              <span>Aplicar porcentajes especiales en ciertas categorías</span>
              <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
            </label>
            {walletConfig.specialCategoryEnabled && (
              <div className="pl-6 space-y-2">
                <div className="relative max-w-sm">
                  <Search className="h-3.5 w-3.5 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder="Buscar Categoría"
                    className="w-full rounded-xl border border-carbon-200 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {categories
                    .filter((c) => !catSearch || c.toLowerCase().includes(catSearch.toLowerCase()))
                    .slice(0, 6)
                    .map((cat) => {
                      const pct = walletConfig.specialCategoryPercents?.[cat];
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            const next = { ...(walletConfig.specialCategoryPercents ?? {}) };
                            if (pct !== undefined) delete next[cat];
                            else next[cat] = Math.min(20, walletConfig.cashbackPercent + 2);
                            updateWalletConfig({ specialCategoryPercents: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            pct !== undefined
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-white border-carbon-200 text-carbon-600 hover:bg-carbon-50'
                          }`}
                        >
                          {cat} {pct !== undefined ? `(${pct}%)` : '+'}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(walletConfig.specialProductEnabled)}
                onChange={(e) => updateWalletConfig({ specialProductEnabled: e.target.checked })}
                className="accent-emerald-600 rounded"
              />
              <span>Aplicar porcentajes especiales a ciertos productos</span>
              <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
            </label>
            {walletConfig.specialProductEnabled && (
              <div className="pl-6 space-y-2">
                <div className="relative max-w-sm">
                  <Search className="h-3.5 w-3.5 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Buscar Productos"
                    className="w-full rounded-xl border border-carbon-200 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {products
                    .filter((p) => !prodSearch || p.name.toLowerCase().includes(prodSearch.toLowerCase()))
                    .slice(0, 5)
                    .map((p) => {
                      const pct = walletConfig.specialProductPercents?.[p.id];
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            const next = { ...(walletConfig.specialProductPercents ?? {}) };
                            if (pct !== undefined) delete next[p.id];
                            else next[p.id] = Math.min(25, walletConfig.cashbackPercent + 3);
                            updateWalletConfig({ specialProductPercents: next });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            pct !== undefined
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-white border-carbon-200 text-carbon-600 hover:bg-carbon-50'
                          }`}
                        >
                          {p.name} {pct !== undefined ? `(${pct}%)` : '+'}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Condiciones */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Condiciones</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(walletConfig.minPurchaseEnabled)}
                onChange={(e) => updateWalletConfig({ minPurchaseEnabled: e.target.checked })}
                className="accent-emerald-600 rounded"
              />
              <span>Limitar a un monto mínimo de compra</span>
            </label>
            {walletConfig.minPurchaseEnabled && (
              <div className="pl-6 flex items-center rounded-xl border border-carbon-200 w-44 overflow-hidden">
                <span className="px-3 py-1.5 text-xs text-carbon-400">$</span>
                <input
                  type="number"
                  min={0}
                  value={walletConfig.minPurchaseAmount ?? 0}
                  onChange={(e) => updateWalletConfig({ minPurchaseAmount: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full py-1.5 pr-3 text-xs font-mono focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(walletConfig.limitBranchesEnabled)}
                onChange={(e) => updateWalletConfig({ limitBranchesEnabled: e.target.checked })}
                className="accent-emerald-600 rounded"
              />
              <span>Limitar a ciertas sucursales</span>
            </label>
            {walletConfig.limitBranchesEnabled && (
              <div className="pl-6 flex flex-wrap gap-2">
                {branches.map((b) => {
                  const active = (walletConfig.allowedBranches ?? []).includes(b.name);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => toggleAllowedBranch(b.name)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                          : 'bg-white border-carbon-200 text-carbon-600'
                      }`}
                    >
                      {b.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(walletConfig.limitPriceListsEnabled)}
                onChange={(e) => updateWalletConfig({ limitPriceListsEnabled: e.target.checked })}
                className="accent-emerald-600 rounded"
              />
              <span>Limitar a ciertas listas de precio</span>
            </label>
            {walletConfig.limitPriceListsEnabled && (
              <div className="pl-6 flex flex-wrap gap-2">
                {priceListsPrefs.lists.map((l) => {
                  const active = (walletConfig.allowedPriceLists ?? []).includes(l.name);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => toggleAllowedPriceList(l.name)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                          : 'bg-white border-carbon-200 text-carbon-600'
                      }`}
                    >
                      {l.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Otras Opciones */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Otras Opciones</h3>
        </div>
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-carbon-900">Desactivar Monedero Electrónico</p>
            <p className="text-xs text-carbon-500 mt-0.5">
              Tus clientes no perderán su saldo acumulado, pero no podrán gastar ni ganar saldo nuevo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              updateWalletConfig({ enabled: false });
              onNotify('Monedero Electrónico desactivado.');
            }}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Desactivar Monedero
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 3. RECARGAS Y SERVICIOS                                            */
/* ================================================================== */

export function RechargesPrefsView({ onNotify }: PrefSectionProps) {
  const { rechargesConfig, updateRechargesConfig } = usePreferences();
  const [editingFee, setEditingFee] = useState<'recargas' | 'servicios' | 'giftcards' | null>(null);
  const [feeDraft, setFeeDraft] = useState('0');
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupAmt, setTopupAmt] = useState('500');

  const saveFee = () => {
    const val = Math.max(0, Number(feeDraft) || 0);
    if (editingFee === 'recargas') updateRechargesConfig({ recargasExtraFee: val });
    if (editingFee === 'servicios') updateRechargesConfig({ serviciosExtraFee: val });
    if (editingFee === 'giftcards') updateRechargesConfig({ giftCardsExtraFee: val });
    onNotify('Cargo extra al cliente actualizado.');
    setEditingFee(null);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Recargas y Servicios</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Administra tu saldo para tiempo aire, pago de servicios y tarjetas de regalo.
        </p>
      </div>

      {/* Saldo */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Saldo</h3>
        </div>
        <div className="p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-2xl font-extrabold text-carbon-950">
              {formatMXN(rechargesConfig.balance)}
            </span>
            <button
              type="button"
              onClick={() => onNotify('Saldo de Recargas y Servicios actualizado.')}
              className="p-1.5 rounded-lg text-sky-600 hover:bg-sky-50 cursor-pointer"
              title="Actualizar saldo"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setTopupOpen(true)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            Cargar Saldo
          </button>
        </div>
        <div className="px-5 py-2.5 bg-carbon-50/70 border-t border-carbon-100 text-[11px] text-carbon-500">
          Acreditación: 1 min. para transferencias, 30 min. para depósitos de efectivo
        </div>
      </div>

      {/* Productos y Comisiones */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Productos y Comisiones</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {/* Recargas */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2.5 text-sm font-bold text-carbon-900">
                <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Smartphone className="h-4 w-4" />
                </span>
                Recargas
              </span>
              <span className="text-xs font-semibold text-sky-600">Telcel, AT&amp;T, Movistar, Bait</span>
            </div>
            <div className="grid grid-cols-3 gap-4 pl-10">
              <div>
                <div className="flex items-center gap-1.5">
                  {editingFee === 'recargas' ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={feeDraft}
                        onChange={(e) => setFeeDraft(e.target.value)}
                        className="w-16 rounded border border-carbon-200 px-1.5 py-0.5 text-xs"
                      />
                      <button type="button" onClick={saveFee} className="text-[11px] font-bold text-emerald-700 cursor-pointer">
                        OK
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-sky-700">${rechargesConfig.recargasExtraFee}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFee('recargas');
                          setFeeDraft(String(rechargesConfig.recargasExtraFee));
                        }}
                        className="text-sky-600 hover:text-sky-800 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
                <p className="text-[11px] text-carbon-500">Cargo Extra al Cliente</p>
              </div>
              <div>
                <p className="text-sm font-bold text-carbon-900">{rechargesConfig.recargasBasePercent}%</p>
                <p className="text-[11px] text-carbon-500">Tu Ganancia Base</p>
              </div>
              <div>
                <p className="text-sm font-bold text-emerald-600">
                  {rechargesConfig.recargasBasePercent}%{rechargesConfig.recargasExtraFee > 0 ? ` + $${rechargesConfig.recargasExtraFee}` : ''}
                </p>
                <p className="text-[11px] text-carbon-500">Tu Ganancia Total</p>
              </div>
            </div>
          </div>

          {/* Servicios */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2.5 text-sm font-bold text-carbon-900">
                <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Receipt className="h-4 w-4" />
                </span>
                Servicios
              </span>
              <span className="text-xs font-semibold text-sky-600">CFE, Telmex, Agua, Izzi</span>
            </div>
            <div className="grid grid-cols-3 gap-4 pl-10">
              <div>
                <div className="flex items-center gap-1.5">
                  {editingFee === 'servicios' ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={feeDraft}
                        onChange={(e) => setFeeDraft(e.target.value)}
                        className="w-16 rounded border border-carbon-200 px-1.5 py-0.5 text-xs"
                      />
                      <button type="button" onClick={saveFee} className="text-[11px] font-bold text-emerald-700 cursor-pointer">
                        OK
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-sky-700">${rechargesConfig.serviciosExtraFee}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFee('servicios');
                          setFeeDraft(String(rechargesConfig.serviciosExtraFee));
                        }}
                        className="text-sky-600 hover:text-sky-800 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
                <p className="text-[11px] text-carbon-500">Cargo Extra al Cliente</p>
              </div>
              <div>
                <p className="text-sm font-bold text-carbon-900">${rechargesConfig.serviciosFixedCost.toFixed(2)}</p>
                <p className="text-[11px] text-carbon-500">Tu Costo Fijo</p>
              </div>
              <div>
                <p className="text-sm font-bold text-emerald-600">
                  ${Math.max(0, rechargesConfig.serviciosExtraFee - rechargesConfig.serviciosFixedCost).toFixed(2)}
                </p>
                <p className="text-[11px] text-carbon-500">Tu Ganancia Total</p>
              </div>
            </div>
          </div>

          {/* Gift Cards */}
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2.5 text-sm font-bold text-carbon-900">
                <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Gift className="h-4 w-4" />
                </span>
                Gift Cards
              </span>
              <span className="text-xs font-semibold text-sky-600">Netflix, Xbox, Spotify, Amazon</span>
            </div>
            <div className="grid grid-cols-3 gap-4 pl-10">
              <div>
                <div className="flex items-center gap-1.5">
                  {editingFee === 'giftcards' ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={feeDraft}
                        onChange={(e) => setFeeDraft(e.target.value)}
                        className="w-16 rounded border border-carbon-200 px-1.5 py-0.5 text-xs"
                      />
                      <button type="button" onClick={saveFee} className="text-[11px] font-bold text-emerald-700 cursor-pointer">
                        OK
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-sky-700">${rechargesConfig.giftCardsExtraFee}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFee('giftcards');
                          setFeeDraft(String(rechargesConfig.giftCardsExtraFee));
                        }}
                        className="text-sky-600 hover:text-sky-800 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
                <p className="text-[11px] text-carbon-500">Cargo Extra al Cliente</p>
              </div>
              <div>
                <p className="text-sm font-bold text-carbon-900">{rechargesConfig.giftCardsBasePercent}%</p>
                <p className="text-[11px] text-carbon-500">Tu Ganancia Base</p>
              </div>
              <div>
                <p className="text-sm font-bold text-emerald-600">
                  {rechargesConfig.giftCardsBasePercent}%{rechargesConfig.giftCardsExtraFee > 0 ? ` + $${rechargesConfig.giftCardsExtraFee}` : ''}
                </p>
                <p className="text-[11px] text-carbon-500">Tu Ganancia Total</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Facturación de Recargas */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Facturación</h3>
        </div>
        <div className="p-5 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-carbon-800">
            Recibir facturas por mis compras de Recargas y Servicios
          </span>
          <button
            type="button"
            onClick={() => {
              updateRechargesConfig({ receiveInvoices: !rechargesConfig.receiveInvoices });
              onNotify(
                rechargesConfig.receiveInvoices
                  ? 'Facturación automática de recargas desactivada.'
                  : 'Facturación automática de recargas activada.'
              );
            }}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
              rechargesConfig.receiveInvoices
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                : 'bg-white border-carbon-200 text-carbon-700 hover:bg-carbon-50'
            }`}
          >
            {rechargesConfig.receiveInvoices ? 'Activado' : 'Activar'}
          </button>
        </div>
      </div>

      {topupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">Cargar Saldo</h3>
              <button type="button" onClick={() => setTopupOpen(false)} className="p-1 text-carbon-400 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <label className="block text-xs font-semibold text-carbon-700">Monto a abonar (MXN)</label>
              <input
                type="number"
                min={100}
                step={50}
                value={topupAmt}
                onChange={(e) => setTopupAmt(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTopupOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const amt = Math.max(0, Number(topupAmt) || 0);
                  updateRechargesConfig({ balance: rechargesConfig.balance + amt });
                  onNotify(`Se acreditaron ${formatMXN(amt)} a tu saldo de Recargas y Servicios.`);
                  setTopupOpen(false);
                }}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Abonar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 4. BANCOS Y TARJETAS                                               */
/* ================================================================== */

export function BanksPrefsView({ onNotify }: PrefSectionProps) {
  const { bankAccounts, paymentMethods, addBankAccount, updateBankAccount, deleteBankAccount } = useBusiness();
  const { bankingPrefs, updateBankingPrefs } = usePreferences();

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [modalKind, setModalKind] = useState<'none' | 'bank' | 'card'>('none');
  const [editingAcc, setEditingAcc] = useState<BankAccount | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<'Cuenta Bancaria' | 'Cuenta Digital'>('Cuenta Bancaria');
  const [deleteTarget, setDeleteTarget] = useState<BankAccount | null>(null);

  const bankAndDigital = bankAccounts.filter((a) => a.kind !== 'Tarjeta de Crédito');
  const creditCards = bankAccounts.filter((a) => a.kind === 'Tarjeta de Crédito');

  const openBankModal = (acc: BankAccount | null) => {
    setCreateMenuOpen(false);
    setEditingAcc(acc);
    setAccName(acc?.name ?? '');
    setAccType(acc?.kind === 'Cuenta Digital' ? 'Cuenta Digital' : 'Cuenta Bancaria');
    setModalKind('bank');
  };

  const openCardModal = (acc: BankAccount | null) => {
    setCreateMenuOpen(false);
    setEditingAcc(acc);
    setAccName(acc?.name ?? '');
    setModalKind('card');
  };

  const saveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = accName.trim().slice(0, 50);
    if (!clean) return;
    const kind = modalKind === 'card' ? 'Tarjeta de Crédito' : accType;
    if (editingAcc) {
      updateBankAccount(editingAcc.id, { name: clean, kind, bankName: clean });
      onNotify(`Cuenta "${clean}" actualizada.`);
    } else {
      addBankAccount({ name: clean, kind, bankName: clean });
      onNotify(`${kind} "${clean}" creada.`);
    }
    setModalKind('none');
  };

  const renderAccountRow = (acc: BankAccount) => {
    const linked = paymentMethods.filter((pm) => pm.bankAccountId === acc.id);
    return (
      <div key={acc.id} className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-carbon-50/50">
        <div className="flex items-center gap-3">
          <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Landmark className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[11px] text-carbon-400">{acc.kind}</p>
            <p className="text-sm font-bold text-carbon-900">{acc.name}</p>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {linked.length > 0 ? (
                linked.map((pm) => (
                  <span
                    key={pm.id}
                    className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold"
                  >
                    {pm.name}
                  </span>
                ))
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-carbon-100 text-carbon-500 text-[10px] font-medium">
                  Sin Métodos de Pago Asociados
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => (acc.kind === 'Tarjeta de Crédito' ? openCardModal(acc) : openBankModal(acc))}
            className="p-2 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(acc)}
            className="p-2 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  const linkedToDelete = deleteTarget
    ? paymentMethods.filter((pm) => pm.bankAccountId === deleteTarget.id)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Bancos y Tarjetas</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Registra las cuentas y tarjetas de tu negocio para poder conciliarlas con tus extractos bancarios mensualmente.
          </p>
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCreateMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Crear <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {createMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-72 rounded-2xl bg-white border border-carbon-200 shadow-xl py-1.5 z-30">
              <button
                type="button"
                onClick={() => openBankModal(null)}
                className="w-full px-4 py-2.5 text-left hover:bg-carbon-50 flex items-start gap-3 cursor-pointer"
              >
                <Landmark className="h-4 w-4 text-carbon-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-carbon-900">Nuevo Banco</p>
                  <p className="text-[11px] text-carbon-500">Crea bancos y concílialos con los movimientos de PuntualPOS</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => openCardModal(null)}
                className="w-full px-4 py-2.5 text-left hover:bg-carbon-50 flex items-start gap-3 cursor-pointer"
              >
                <CreditCard className="h-4 w-4 text-carbon-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-carbon-900">Nueva Tarjeta de Crédito</p>
                  <p className="text-[11px] text-carbon-500">Crea tarjetas y concílialas con los movimientos de PuntualPOS</p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bancos y Cuentas Digitales */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Mis Bancos y Cuentas Digitales</h3>
        </div>
        <div className="divide-y divide-carbon-100">{bankAndDigital.map(renderAccountRow)}</div>
        <button
          type="button"
          onClick={() => openBankModal(null)}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-sky-600 hover:bg-sky-50/50 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Nuevo
        </button>
      </div>

      {/* Tarjetas de Crédito */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Mis Tarjetas de Crédito</h3>
        </div>
        <div className="divide-y divide-carbon-100">{creditCards.map(renderAccountRow)}</div>
        <button
          type="button"
          onClick={() => openCardModal(null)}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-sky-600 hover:bg-sky-50/50 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Nuevo
        </button>
      </div>

      {/* Visibilidad */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Visibilidad</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
          <input
            type="checkbox"
            checked={bankingPrefs.showBankReconciliation}
            onChange={(e) => {
              updateBankingPrefs({ showBankReconciliation: e.target.checked });
              onNotify(
                e.target.checked
                  ? 'Sección de Conciliación Bancaria visible en el menú Dinero.'
                  : 'Sección de Conciliación Bancaria ocultada del menú.'
              );
            }}
            className="accent-emerald-600 rounded"
          />
          <span>Mostrar Sección de Conciliación Bancaria</span>
        </label>
      </div>

      {/* Modal Nueva Cuenta / Nueva Tarjeta */}
      {modalKind !== 'none' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={saveAccount}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">
                {editingAcc ? 'Editar Cuenta' : modalKind === 'card' ? 'Nueva Tarjeta' : 'Nueva Cuenta'}
              </h3>
              <button
                type="button"
                onClick={() => setModalKind('none')}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-carbon-50 border border-carbon-100 p-3 flex items-center gap-3">
                <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Landmark className="h-4 w-4" />
                </span>
                <span className="text-xs font-bold text-carbon-800">
                  {modalKind === 'card' ? 'Tarjeta de Crédito' : accType}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre</label>
                <input
                  type="text"
                  required
                  maxLength={50}
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder={modalKind === 'card' ? 'Ej: AMEX Corporativa' : 'Ej: Santander Cuenta Principal'}
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <p className="text-right text-[10px] text-carbon-400 mt-1">{accName.length}/50</p>
              </div>

              {modalKind === 'bank' && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-carbon-700">Tipo</p>
                  <label className="flex items-center gap-2.5 text-xs text-carbon-800 cursor-pointer">
                    <input
                      type="radio"
                      name="bankType"
                      checked={accType === 'Cuenta Bancaria'}
                      onChange={() => setAccType('Cuenta Bancaria')}
                      className="accent-emerald-600"
                    />
                    <span className="font-semibold">Cuenta Bancaria</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-carbon-800 cursor-pointer">
                    <input
                      type="radio"
                      name="bankType"
                      checked={accType === 'Cuenta Digital'}
                      onChange={() => setAccType('Cuenta Digital')}
                      className="accent-emerald-600"
                    />
                    <span>
                      <strong className="font-semibold">Cuenta Digital</strong> · Mercado Pago, Clip, etc.
                    </span>
                  </label>
                </div>
              )}
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalKind('none')}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!accName.trim()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {editingAcc ? 'Guardar' : 'Crear'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Advertencia Eliminar Cuenta */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="h-8 w-8 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <h3 className="font-display text-base font-bold text-carbon-950">¿Deseas eliminar esta cuenta?</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-carbon-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 text-xs text-carbon-700 space-y-3">
              {linkedToDelete.length > 0 ? (
                <>
                  <p>
                    Los siguientes métodos de pago están asociados a tu cuenta <strong>{deleteTarget.name}</strong>:
                  </p>
                  <ul className="list-disc pl-5 font-semibold text-carbon-900 space-y-1">
                    {linkedToDelete.map((pm) => (
                      <li key={pm.id}>{pm.name}</li>
                    ))}
                  </ul>
                  <p>Al continuar, quedarán sin una cuenta bancaria asociada.</p>
                </>
              ) : (
                <p>
                  Esta acción eliminará la cuenta <strong>{deleteTarget.name}</strong> de tu configuración bancaria.
                </p>
              )}
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteBankAccount(deleteTarget.id);
                  onNotify(`Cuenta "${deleteTarget.name}" eliminada.`);
                  setDeleteTarget(null);
                }}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 5. MÉTODOS DE PAGO                                                 */
/* ================================================================== */

export function PaymentMethodsPrefsView({ onNotify }: PrefSectionProps) {
  const { paymentMethods, bankAccounts, addPaymentMethod, updatePaymentMethod, deletePaymentMethod } = useBusiness();
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [satForm, setSatForm] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);

  const usageLabel = (u: PaymentMethodConfig['allowedUsage']) =>
    u === 'ambas' ? 'Pago y Cobro' : u === 'cobrar' ? 'Cobro' : 'Pago';

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !satForm) return;
    addPaymentMethod({
      name: name.trim().slice(0, 35),
      satForm,
      allowedUsage: 'ambas',
      enabled: true,
    });
    onNotify(`Método de pago "${name.trim()}" agregado y disponible en Punto de Venta.`);
    setName('');
    setSatForm('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Métodos de Pago</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Activa, personaliza o vincula a un banco los métodos aceptados en Caja y Compras.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Método de Pago
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-visible">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Métodos Permitidos</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {paymentMethods.map((pm) => {
            const linkedAcc = bankAccounts.find((a) => a.id === pm.bankAccountId);
            return (
              <div key={pm.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-carbon-50/50">
                <div className="flex items-center gap-3">
                  <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <CreditCard className="h-4 w-4" />
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-carbon-900">{pm.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-carbon-100 text-carbon-600 text-[10px] font-semibold">
                      {usageLabel(pm.allowedUsage)}
                    </span>
                    {linkedAcc && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[10px] font-semibold">
                        {linkedAcc.name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setMenuId(menuId === pm.id ? null : pm.id)}
                      className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    {menuId === pm.id && (
                      <div className="absolute right-0 mt-1 w-56 rounded-xl bg-white border border-carbon-200 shadow-xl py-1.5 z-20">
                        <p className="px-3 py-1 text-[10px] font-bold uppercase text-carbon-400">
                          Asociar cuenta bancaria
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            updatePaymentMethod(pm.id, { bankAccountId: undefined });
                            setMenuId(null);
                            onNotify(`Cuenta desvinculada de "${pm.name}".`);
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs text-carbon-600 hover:bg-carbon-50 cursor-pointer"
                        >
                          Sin cuenta asociada
                        </button>
                        {bankAccounts.map((acc) => (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => {
                              updatePaymentMethod(pm.id, { bankAccountId: acc.id });
                              setMenuId(null);
                              onNotify(`"${pm.name}" vinculado a ${acc.name}.`);
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs text-carbon-800 hover:bg-carbon-50 cursor-pointer"
                          >
                            {acc.name} ({acc.kind})
                          </button>
                        ))}
                        {!pm.isSystem && (
                          <button
                            type="button"
                            onClick={() => {
                              deletePaymentMethod(pm.id);
                              setMenuId(null);
                              onNotify(`Método "${pm.name}" eliminado.`);
                            }}
                            className="w-full mt-1 pt-1.5 border-t border-carbon-100 px-3 py-1.5 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            Eliminar método
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={pm.enabled}
                    onClick={() => {
                      updatePaymentMethod(pm.id, { enabled: !pm.enabled });
                      onNotify(`Método "${pm.name}" ${pm.enabled ? 'desactivado' : 'activado'}.`);
                    }}
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
                      pm.enabled ? 'bg-emerald-600' : 'bg-carbon-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-0.5 ${
                        pm.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-sky-600 hover:bg-sky-50/50 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Nuevo
        </button>
      </div>

      {/* Modal Nuevo Método de Pago */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAdd}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">Nuevo Método de Pago</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-carbon-50 border border-carbon-100 p-3 flex items-center gap-3">
                <Banknote className="h-4 w-4 text-carbon-600" />
                <span className="text-xs font-bold text-carbon-800">Método de Pago Personalizado</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre</label>
                <input
                  type="text"
                  required
                  maxLength={35}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: Tarjeta de crédito Visa"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <p className="text-right text-[10px] text-carbon-400 mt-1">{name.length}/35</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Forma de Pago del SAT</label>
                <select
                  required
                  value={satForm}
                  onChange={(e) => setSatForm(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  <option value="">Seleccionar</option>
                  {SAT_PAYMENT_FORMS.map((f) => (
                    <option key={f.code} value={`${f.code} - ${f.label}`}>
                      {f.label} — {f.desc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!name.trim() || !satForm}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Agregar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 6. WHATSAPP                                                        */
/* ================================================================== */

const WA_FAQS = [
  {
    q: '¿Qué opción debo elegir para conectar mi WhatsApp?',
    a: 'Te recomendamos conectar tu cuenta de WhatsApp Business oficial para mantener tus chats y habilitar respuestas automáticas con IA.',
  },
  {
    q: '¿Necesito una cuenta de Meta Business?',
    a: 'Sí, durante el flujo de conexión se vincula tu cuenta de Meta Business en menos de 2 minutos.',
  },
  {
    q: '¿Qué requisitos debe cumplir mi negocio para conectarse?',
    a: 'Solo necesitas un número activo de WhatsApp Business y acceso administrador a tu cuenta de PuntualPOS.',
  },
  {
    q: '¿Pierdo mi WhatsApp del celular al conectarlo?',
    a: 'No. Seguirás teniendo acceso a la app de WhatsApp Business en tu celular en todo momento.',
  },
  {
    q: '¿Puedo usar un número que ya tengo?',
    a: 'Sí, puedes usar el mismo número con el que ya atiendes a tus clientes.',
  },
  {
    q: '¿Qué pasa si me equivoco al conectar?',
    a: 'Puedes desconectar y volver a vincular tu número en cualquier momento sin perder tus contactos.',
  },
];

export function WhatsAppPrefsView({ onNotify }: PrefSectionProps) {
  const { whatsappConfig, updateWhatsAppConfig } = usePreferences();
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">WhatsApp</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Integra WhatsApp Business para enviar tickets, cotizaciones y atender clientes con IA.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-carbon-950">Conecta tu WhatsApp Business</h3>
          <p className="text-xs text-carbon-500 mt-0.5">
            Gestiona las consultas directamente en PuntualPOS y permite a la IA responder de forma automática.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="tel"
            value={whatsappConfig.phoneNumber || ''}
            onChange={(e) => updateWhatsAppConfig({ phoneNumber: e.target.value })}
            placeholder="+52 55 0000 0000"
            className="w-48 rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
          />
          <button
            type="button"
            onClick={() => {
              const nextConnected = !whatsappConfig.connected;
              if (nextConnected && !(whatsappConfig.phoneNumber || '').trim()) {
                onNotify('Ingresa el número de WhatsApp de tu negocio antes de conectar.');
                return;
              }
              updateWhatsAppConfig({
                connected: nextConnected,
              });
              onNotify(
                nextConnected
                  ? `WhatsApp Business conectado (${whatsappConfig.phoneNumber}).`
                  : 'WhatsApp Business desconectado.'
              );
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              whatsappConfig.connected
                ? 'border border-rose-200 text-rose-600 hover:bg-rose-50'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            {whatsappConfig.connected ? 'Desconectar WhatsApp' : 'Conectar WhatsApp'}
          </button>
          <button
            type="button"
            onClick={() => onNotify('Tutorial: vincula WhatsApp Business para enviar comprobantes con un clic.')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            <PlayCircle className="h-3.5 w-3.5" /> Ver Tutorial
          </button>
        </div>

        <div className="rounded-xl bg-sky-50 border border-sky-200/70 px-4 py-2.5 flex items-center gap-2.5 text-xs text-sky-900">
          <Info className="h-4 w-4 text-sky-600 shrink-0" />
          <span>Seguirás teniendo acceso a la app de WhatsApp Business en tu celular.</span>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Preguntas Frecuentes</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {WA_FAQS.map((item, idx) => (
            <div key={item.q}>
              <button
                type="button"
                onClick={() => setOpenIdx(openIdx === idx ? null : idx)}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 text-carbon-400 transition-transform ${openIdx === idx ? 'rotate-180' : ''}`}
                />
              </button>
              {openIdx === idx && <p className="px-5 pb-3.5 text-xs text-carbon-600">{item.a}</p>}
            </div>
          ))}
        </div>
        <div className="px-5 py-3.5 border-t border-carbon-100 text-xs text-carbon-500">
          Si tienes más dudas, escríbenos a nuestro WhatsApp:{' '}
          <span className="font-semibold text-sky-600">+52 55 7437 2464</span>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">General</h3>
        </div>
        <label className="p-5 flex items-center gap-3 text-xs font-medium text-carbon-800 cursor-pointer">
          <input
            type="checkbox"
            checked={whatsappConfig.showWhatsAppSection}
            onChange={(e) => {
              updateWhatsAppConfig({ showWhatsAppSection: e.target.checked });
              onNotify('Visibilidad de sección WhatsApp actualizada.');
            }}
            className="accent-emerald-600 rounded"
          />
          <span>Mostrar Sección de WhatsApp</span>
        </label>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 7. NOTIFICACIONES POR EMAIL                                        */
/* ================================================================== */

export function NotificationsPrefsView({ onNotify }: PrefSectionProps) {
  const { emailNotifications, users, updateNotificationRecipients } = usePreferences();
  const [editingRule, setEditingRule] = useState<EmailNotificationRule | null>(null);
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [extraEmail, setExtraEmail] = useState('');

  const openEdit = (rule: EmailNotificationRule) => {
    setEditingRule(rule);
    setSelectedRecipients([...rule.recipients]);
    setExtraEmail('');
  };

  const toggleRecipient = (label: string) => {
    setSelectedRecipients((prev) => (prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]));
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Notificaciones por Email</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Elige qué miembros de tu equipo reciben cada alerta automática por correo.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-carbon-50/80 border-b border-carbon-100 text-carbon-500 font-semibold">
            <tr>
              <th className="px-5 py-3">Email</th>
              <th className="px-5 py-3">Destinatarios</th>
              <th className="px-5 py-3 text-right" />
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon-100">
            {emailNotifications.map((rule) => (
              <tr key={rule.id} className="hover:bg-carbon-50/50">
                <td className="px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                      <Mail className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="font-bold text-carbon-900">{rule.title}</p>
                      <p className="text-[11px] text-carbon-500">{rule.description}</p>
                    </div>
                  </div>
                </td>
                <td className="px-5 py-4 text-carbon-700 font-medium">
                  {rule.recipients.length > 0 ? rule.recipients.join(', ') : 'Sin destinatarios'}
                </td>
                <td className="px-5 py-4 text-right">
                  <button
                    type="button"
                    onClick={() => openEdit(rule)}
                    className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                    title="Editar destinatarios"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingRule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-carbon-950">{editingRule.title}</h3>
                <p className="text-xs text-carbon-500">Selecciona quién recibe este correo</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="p-1 text-carbon-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-2">
                {users.map((u) => {
                  const fullName = `${u.firstName} ${u.lastName}`.trim();
                  const recipientValue = u.email?.trim() || fullName;
                  return (
                    <label
                      key={u.id}
                      className="flex items-center justify-between rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs cursor-pointer hover:bg-carbon-50"
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={selectedRecipients.includes(recipientValue)}
                          onChange={() => toggleRecipient(recipientValue)}
                          className="accent-emerald-600 rounded"
                        />
                        <span className="font-semibold text-carbon-900">{fullName}</span>
                      </span>
                      <span className="text-carbon-400">{u.email}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="email"
                  value={extraEmail}
                  onChange={(e) => setExtraEmail(e.target.value)}
                  placeholder="Agregar otro correo..."
                  className="flex-1 rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!extraEmail.trim()) return;
                    if (!selectedRecipients.includes(extraEmail.trim())) {
                      setSelectedRecipients((prev) => [...prev, extraEmail.trim()]);
                    }
                    setExtraEmail('');
                  }}
                  className="px-3 py-2 rounded-xl border border-carbon-200 bg-carbon-50 text-xs font-semibold cursor-pointer"
                >
                  Añadir
                </button>
              </div>
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  updateNotificationRecipients(editingRule.id, selectedRecipients);
                  onNotify(`Destinatarios de "${editingRule.title}" actualizados.`);
                  setEditingRule(null);
                }}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 8. MI SUSCRIPCIÓN                                                  */
/* ================================================================== */

export function SubscriptionPrefsView() {
  const { organization, subscription } = useAuth();
  const planKey = subscription?.plan || organization?.plan || 'trial';
  const statusKey = subscription?.status || (planKey === 'trial' ? 'trialing' : 'active');
  const endDateRaw = subscription?.current_period_end || organization?.trial_ends_at;
  const daysLeft = endDateRaw
    ? Math.max(0, Math.ceil((new Date(endDateRaw).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 14;
  const planNames: Record<string, string> = {
    trial: 'Prueba gratuita',
    emprendedor: 'Plan Emprendedor',
    crecimiento: 'Plan Crecimiento',
    empresarial: 'Plan Empresarial',
    personalizado: 'Plan Personalizado',
  };
  const statusLabel =
    statusKey === 'trialing'
      ? 'Prueba gratuita activa'
      : statusKey === 'active'
        ? 'Suscripción activa'
        : statusKey === 'past_due'
          ? 'Pago pendiente'
          : 'Suscripción inactiva';
  const headline =
    statusKey === 'trialing'
      ? `Te quedan ${daysLeft} día(s) de prueba`
      : `${planNames[planKey] || planKey}${subscription?.amount_mxn ? ` · ${formatMXN(subscription.amount_mxn)}/${subscription.billing_cycle === 'anual' ? 'año' : 'mes'}` : ''}`;
  const progressPct =
    statusKey === 'trialing'
      ? Math.min(100, Math.max(8, Math.round(((14 - Math.min(14, daysLeft)) / 14) * 100)))
      : 100;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Mi Suscripción</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Revisa tu plan actual, complementos activos y facturación de tu suscripción en PuntualPOS.
        </p>
      </div>

      <div className="rounded-2xl bg-gradient-to-br from-carbon-950 via-carbon-900 to-emerald-950 text-white p-6 space-y-4 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[11px] font-bold">
              <CheckCircle2 className="h-3.5 w-3.5" /> {statusLabel}
            </span>
            <h3 className="font-display text-2xl font-extrabold mt-2">{headline}</h3>
            <p className="text-xs text-carbon-300 mt-1">
              {statusKey === 'trialing'
                ? 'Tienes acceso completo a todas las funciones de PuntualPOS durante tu periodo de evaluación.'
                : endDateRaw
                  ? `Próxima fecha de corte: ${new Date(endDateRaw).toLocaleDateString('es-MX')}.`
                  : 'Tu cuenta se encuentra activa y sincronizada con Supabase.'}
            </p>
          </div>
          <Link
            to="/precios"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-carbon-950 text-xs font-extrabold shrink-0 transition"
          >
            <Rocket className="h-4 w-4" /> {statusKey === 'trialing' ? 'Elegir mi Plan' : 'Cambiar Plan'}
          </Link>
        </div>

        <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white border border-carbon-200/80 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-carbon-900">Complemento Marca Blanca</h4>
            <span className="text-xs font-bold text-emerald-700">$129/mes</span>
          </div>
          <p className="text-xs text-carbon-500">
            Oculta la marca de PuntualPOS en tickets, facturas y portal de clientes.
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-carbon-200/80 p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-carbon-900">Complemento de Fabricación</h4>
            <span className="text-xs font-bold text-emerald-700">$259/mes</span>
          </div>
          <p className="text-xs text-carbon-500">
            Crea recetas de insumos, órdenes de producción y control automático de inventario.
          </p>
        </div>
      </div>
    </div>
  );
}
