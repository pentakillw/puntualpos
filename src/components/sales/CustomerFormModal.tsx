import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Lock, Mail, MapPin, Plus } from 'lucide-react';
import {
  MEXICAN_STATES,
  SAT_TAX_REGIMES,
  useBusiness,
  type Customer,
} from '../../data/businessStore';
import { usePreferences } from '../../data/preferencesStore';
import {
  buildPortalInviteMailto,
  buildPortalSetupUrl,
  generatePortalSetupToken,
  saveLocalPortalCreds,
} from '../../lib/portalAuth';
import { ResponsiveModal } from '../inventory/ui';

export function CustomerFormModal({
  open,
  customer,
  initialTab = 'basic',
  onClose,
  onSaved,
}: {
  open: boolean;
  customer?: Customer | null;
  initialTab?: 'basic' | 'billing';
  onClose: () => void;
  onSaved?: (saved: Customer) => void;
}) {
  const { addCustomer, updateCustomer } = useBusiness();
  const { general, priceListsPrefs, customerPrefs } = usePreferences();
  const [sendPortalInvite, setSendPortalInvite] = useState(true);
  const isEdit = Boolean(customer);

  const [tab, setTab] = useState<'basic' | 'billing'>(initialTab);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [assignPriceList, setAssignPriceList] = useState(false);
  const [priceList, setPriceList] = useState('Público');
  const [showAddress, setShowAddress] = useState(false);
  const [address, setAddress] = useState('');
  const [comments, setComments] = useState('');
  const [creditLimit, setCreditLimit] = useState('');

  // Datos de Facturación
  const [razonSocial, setRazonSocial] = useState('');
  const [rfc, setRfc] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [taxRegime, setTaxRegime] = useState('');
  const [showOptionalBilling, setShowOptionalBilling] = useState(false);
  const [street, setStreet] = useState('');
  const [extNumber, setExtNumber] = useState('');
  const [intNumber, setIntNumber] = useState('');
  const [colony, setColony] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    if (customer) {
      setFirstName(customer.firstName);
      setLastName(customer.lastName);
      setPhone(customer.phone.replace(/^\+52\s*/, ''));
      setEmail(customer.email);
      setAssignPriceList(Boolean(customer.priceList));
      setPriceList(customer.priceList || 'Público');
      setShowAddress(Boolean(customer.address));
      setAddress(customer.address || '');
      setComments(customer.comments || '');
      setCreditLimit(customer.creditLimit !== undefined ? String(customer.creditLimit) : '');
      setRazonSocial(customer.billing?.razonSocial || '');
      setRfc(customer.billing?.rfc || '');
      setPostalCode(customer.billing?.postalCode || '');
      setTaxRegime(customer.billing?.taxRegime || '');
      setStreet(customer.billing?.street || '');
      setExtNumber(customer.billing?.extNumber || '');
      setIntNumber(customer.billing?.intNumber || '');
      setColony(customer.billing?.colony || '');
      setMunicipality(customer.billing?.municipality || '');
      setCity(customer.billing?.city || '');
      setStateName(customer.billing?.state || '');
      setShowOptionalBilling(Boolean(customer.billing?.street || customer.billing?.colony || customer.billing?.city));
    } else {
      setFirstName('');
      setLastName('');
      setPhone('');
      setEmail('');
      setAssignPriceList(false);
      setPriceList('Público');
      setShowAddress(false);
      setAddress('');
      setComments('');
      setCreditLimit(customerPrefs.creditMode === 'fixed' ? String(customerPrefs.defaultCreditLimit) : '');
      setRazonSocial('');
      setRfc('');
      setPostalCode('');
      setTaxRegime('');
      setStreet('');
      setExtNumber('');
      setIntNumber('');
      setColony('');
      setMunicipality('');
      setCity('');
      setStateName('');
      setShowOptionalBilling(false);
    }
  }, [open, customer, initialTab]);

  const handleSubmit = () => {
    if (!firstName.trim()) return;
    const cleanRfc = rfc.trim().toUpperCase();
    const cleanCp = postalCode.trim();
    if (cleanRfc && !/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(cleanRfc)) {
      window.alert('El RFC ingresado no tiene un formato válido del SAT (12 caracteres moral o 13 física).');
      return;
    }
    if (cleanCp && !/^\d{5}$/.test(cleanCp)) {
      window.alert('El Código Postal fiscal debe contener exactamente 5 dígitos.');
      return;
    }
    const hasBilling = Boolean(razonSocial.trim() || cleanRfc || cleanCp || taxRegime.trim());
    const formattedPhone = phone.trim()
      ? phone.trim().startsWith('+')
        ? phone.trim()
        : `+52 ${phone.trim()}`
      : '';

    const payload = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: formattedPhone,
      email: email.trim(),
      priceList: assignPriceList ? priceList : undefined,
      address: showAddress && address.trim() ? address.trim() : undefined,
      comments: comments.trim() || undefined,
      creditLimit: creditLimit.trim() !== '' ? Math.max(0, Number(creditLimit) || 0) : undefined,
      billing: hasBilling
        ? {
            razonSocial: razonSocial.trim(),
            rfc: rfc.trim().toUpperCase(),
            postalCode: postalCode.trim(),
            taxRegime: taxRegime || SAT_TAX_REGIMES[5],
            street: street.trim() || undefined,
            extNumber: extNumber.trim() || undefined,
            intNumber: intNumber.trim() || undefined,
            colony: colony.trim() || undefined,
            municipality: municipality.trim() || undefined,
            city: city.trim() || undefined,
            state: stateName || undefined,
          }
        : undefined,
    };

    if (isEdit && customer) {
      updateCustomer(customer.id, payload);
      onSaved?.({ ...customer, ...payload });
    } else {
      const setupToken = email.trim() ? generatePortalSetupToken() : undefined;
      const created = addCustomer({
        ...payload,
        portalSetupToken: setupToken,
        portalInviteSentAt: sendPortalInvite && email.trim() ? new Date().toISOString() : undefined,
      });
      if (setupToken && email.trim()) {
        saveLocalPortalCreds({
          customerId: created.id,
          email: email.trim().toLowerCase(),
          setupToken,
          inviteSentAt: sendPortalInvite ? new Date().toISOString() : undefined,
          updatedAt: new Date().toISOString(),
        });
        if (sendPortalInvite) {
          const setupUrl = buildPortalSetupUrl(created.id, setupToken);
          const mailto = buildPortalInviteMailto({
            email: email.trim(),
            customerName: `${created.firstName} ${created.lastName}`.trim(),
            businessName: general.businessName || 'Mi Negocio',
            setupUrl,
          });
          window.open(mailto, '_blank');
        }
      }
      onSaved?.(created);
    }
    onClose();
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar Cliente' : 'Nuevo Cliente'}
      subtitle="Formulario único de cliente: datos básicos, lista de precios y facturación CFDI."
      maxWidth="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!firstName.trim()}
            onClick={handleSubmit}
            className="px-5 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 transition-colors cursor-pointer"
          >
            {isEdit ? 'Guardar' : 'Crear Cliente'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Tabs Datos Básicos / Datos de Facturación */}
        <div className="grid grid-cols-2 rounded-xl bg-carbon-100 p-1">
          {(
            [
              { id: 'basic', label: 'Datos Básicos' },
              { id: 'billing', label: 'Datos de Facturación' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                tab === t.id ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-500 hover:text-carbon-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'basic' ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-carbon-200/80 p-4 space-y-3">
              <p className="text-xs font-bold text-carbon-950">Información del Cliente</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">
                    Nombre <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Ingresar nombre"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Apellido</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Ingresar apellido"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Teléfono</label>
                <div className="flex rounded-xl border border-carbon-200 overflow-hidden">
                  <span className="px-3 py-2 bg-carbon-50 text-xs font-semibold text-carbon-600 border-r border-carbon-200">
                    🇲🇽 +52
                  </span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Ingresar teléfono"
                    className="flex-1 px-3 py-2 text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ingresar email"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-carbon-200/80 p-4 space-y-3">
              <p className="text-xs font-bold text-carbon-950">Precios y Crédito</p>
              <label className="flex items-center gap-2 text-xs font-medium text-carbon-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignPriceList}
                  onChange={(e) => setAssignPriceList(e.target.checked)}
                  className="accent-emerald-600"
                />
                Asignar una lista de precios al cliente
              </label>
              {assignPriceList && (
                <select
                  value={priceList}
                  onChange={(e) => setPriceList(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {priceListsPrefs.lists.map((l) => (
                    <option key={l.id} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">
                  Límite de Crédito (opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder="Sin limitar"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-carbon-200/80 p-4 space-y-3">
              <p className="text-xs font-bold text-carbon-950">Dirección y Más</p>
              {showAddress ? (
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-carbon-400 shrink-0" />
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Calle, número, colonia y referencias"
                    className="flex-1 rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAddress(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Añadir Dirección
                </button>
              )}
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Comentarios</label>
                <textarea
                  rows={2}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Agrega información adicional de tu cliente"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Acceso privado al Portal de Cliente */}
            {!isEdit && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Portal Privado del Cliente</span>
                </div>
                <label className="flex items-start gap-2.5 text-xs text-carbon-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendPortalInvite}
                    onChange={(e) => setSendPortalInvite(e.target.checked)}
                    disabled={!email.trim()}
                    className="mt-0.5 h-4 w-4 accent-emerald-600 rounded"
                  />
                  <span>
                    <strong className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3 text-emerald-600" /> Enviar correo para configurar contraseña
                    </strong>
                    <span className="block text-[11px] text-carbon-500 mt-0.5">
                      {email.trim()
                        ? `Se generará un enlace seguro para que configure su contraseña y solo él pueda entrar a su portal.`
                        : 'Ingresa un correo electrónico arriba para enviar la invitación de acceso al portal.'}
                    </span>
                  </span>
                </label>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-carbon-200/80 p-4 space-y-3">
              <p className="text-xs font-bold text-carbon-950">Datos de Facturación (CFDI 4.0)</p>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Razón Social</label>
                <input
                  type="text"
                  value={razonSocial}
                  onChange={(e) => setRazonSocial(e.target.value)}
                  placeholder="Ingresarla sin el régimen societario (ej: sin S.A. de C.V.)"
                  className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">Código postal</label>
                  <input
                    type="text"
                    maxLength={5}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="Ej: 06700"
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-carbon-700 mb-1">R.F.C.</label>
                  <input
                    type="text"
                    maxLength={13}
                    value={rfc}
                    onChange={(e) => setRfc(e.target.value.toUpperCase())}
                    placeholder="Ingresar R.F.C."
                    className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Régimen Fiscal</label>
                <select
                  value={taxRegime}
                  onChange={(e) => setTaxRegime(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Seleccionar</option>
                  {SAT_TAX_REGIMES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowOptionalBilling((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline pt-1 cursor-pointer"
              >
                {showOptionalBilling ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" /> Ocultar campos opcionales
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" /> + Mostrar campos opcionales
                  </>
                )}
              </button>

              {showOptionalBilling && (
                <div className="space-y-3 pt-2 border-t border-carbon-100">
                  <div>
                    <label className="block text-xs font-semibold text-carbon-700 mb-1">Calle</label>
                    <input
                      type="text"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Opcional"
                      className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">Número Exterior</label>
                      <input
                        type="text"
                        value={extNumber}
                        onChange={(e) => setExtNumber(e.target.value)}
                        placeholder="Opcional"
                        className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">Número Interior</label>
                      <input
                        type="text"
                        value={intNumber}
                        onChange={(e) => setIntNumber(e.target.value)}
                        placeholder="Opcional"
                        className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">Colonia</label>
                      <input
                        type="text"
                        value={colony}
                        onChange={(e) => setColony(e.target.value)}
                        placeholder="Opcional"
                        className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">Municipio</label>
                      <input
                        type="text"
                        value={municipality}
                        onChange={(e) => setMunicipality(e.target.value)}
                        placeholder="Opcional"
                        className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">Ciudad</label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Opcional"
                        className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-carbon-700 mb-1">Estado</label>
                      <select
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Seleccionar</option>
                        {MEXICAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}
