import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { Check, Percent, Plus, Search, StickyNote, UserPlus, Users, X } from 'lucide-react';
import type { PosCustomer } from '../../data/posData';

export type QuickModalKind = 'manual' | 'product' | 'customer' | 'discount' | 'note' | null;

interface PosQuickModalsProps {
  kind: Exclude<QuickModalKind, 'product'>;
  customers: PosCustomer[];
  selectedCustomer: PosCustomer | null;
  currentDiscount: number;
  currentNote: string;
  currentSeller: string;
  sellers: string[];
  onClose: () => void;
  onAddManual: (name: string, price: number) => void;
  onSelectCustomer: (customer: PosCustomer | null) => void;
  onCreateCustomer?: (payload: { name: string; phone: string; email?: string; address?: string }) => PosCustomer;
  onApplyDiscount: (pct: number) => void;
  onSaveNoteAndSeller: (note: string, seller: string) => void;
}

export function PosQuickModals({
  kind,
  customers,
  selectedCustomer,
  currentDiscount,
  currentNote,
  currentSeller,
  sellers,
  onClose,
  onAddManual,
  onSelectCustomer,
  onCreateCustomer,
  onApplyDiscount,
  onSaveNoteAndSeller,
}: PosQuickModalsProps) {
  const [manualName, setManualName] = useState('');
  const [manualPrice, setManualPrice] = useState('');

  const [customerQuery, setCustomerQuery] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');

  const [discountVal, setDiscountVal] = useState(String(currentDiscount));
  const [noteVal, setNoteVal] = useState(currentNote);
  const [sellerVal, setSellerVal] = useState(currentSeller);

  if (!kind) return null;

  const filteredCustomers = customers.filter((c) => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.email?.toLowerCase().includes(q) ?? false) ||
      (c.rfc?.toLowerCase().includes(q) ?? false)
    );
  });

  const handleCreateCustomerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim() || !onCreateCustomer) return;
    const created = onCreateCustomer({
      name: newCustName.trim(),
      phone: newCustPhone.trim() || '55 0000 0000',
      email: newCustEmail.trim() || undefined,
      address: newCustAddress.trim() || undefined,
    });
    onSelectCustomer(created);
    onClose();
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const p = parseFloat(manualPrice);
    if (!manualName.trim() || !Number.isFinite(p) || p <= 0) return;
    onAddManual(manualName.trim(), p);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-carbon-950/55 backdrop-blur-xs"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.16 }}
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-carbon-200 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-carbon-100 flex items-center justify-between">
          <h3 className="font-display font-bold text-base text-carbon-950">
            {kind === 'manual' && 'Entrada manual a caja'}
            {kind === 'customer' && 'Seleccionar cliente'}
            {kind === 'discount' && 'Aplicar descuento / promoción'}
            {kind === 'note' && 'Nota y vendedor del ticket'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 hover:text-carbon-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {kind === 'manual' && (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                  Concepto o descripción
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Ej. Envío local o artículo sin código"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                  Importe (MXN)
                </label>
                <input
                  type="number"
                  step="0.50"
                  min={1}
                  required
                  value={manualPrice}
                  onChange={(e) => setManualPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-sm font-bold tabular-nums focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-carbon-950 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Agregar al ticket
              </button>
            </form>
          )}

          {kind === 'customer' && (
            <div className="space-y-3">
              {creatingCustomer ? (
                <form onSubmit={handleCreateCustomerSubmit} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-carbon-900">Registrar Nuevo Cliente</p>
                    <button
                      type="button"
                      onClick={() => setCreatingCustomer(false)}
                      className="text-xs font-semibold text-carbon-500 hover:text-carbon-900 cursor-pointer"
                    >
                      Volver a la lista
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={newCustName}
                    onChange={(e) => setNewCustName(e.target.value)}
                    placeholder="Nombre completo o razón social *"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-xs focus:outline-none focus:border-emerald-600"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={newCustPhone}
                      onChange={(e) => setNewCustPhone(e.target.value)}
                      placeholder="Teléfono / WhatsApp"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-xs focus:outline-none focus:border-emerald-600"
                    />
                    <input
                      type="email"
                      value={newCustEmail}
                      onChange={(e) => setNewCustEmail(e.target.value)}
                      placeholder="Correo electrónico"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-xs focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <input
                    type="text"
                    value={newCustAddress}
                    onChange={(e) => setNewCustAddress(e.target.value)}
                    placeholder="Dirección de entrega (opcional)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-xs focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Guardar y asignar cliente
                  </button>
                </form>
              ) : (
                <>
                  <div className="relative">
                    <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoFocus
                      value={customerQuery}
                      onChange={(e) => setCustomerQuery(e.target.value)}
                      placeholder="Buscar por nombre, teléfono, email o razón social"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-carbon-200 text-xs focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  {onCreateCustomer && (
                    <button
                      type="button"
                      onClick={() => setCreatingCustomer(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 hover:text-sky-800 px-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Nuevo cliente
                    </button>
                  )}

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCustomer(null);
                        onClose();
                      }}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between cursor-pointer ${
                        !selectedCustomer ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-carbon-200 hover:bg-carbon-50'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Users className="h-4 w-4 text-sky-600" />
                        Público en General
                      </span>
                      {!selectedCustomer && <Check className="h-4 w-4" />}
                    </button>

                    {filteredCustomers.map((c) => {
                      const active = selectedCustomer?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            onSelectCustomer(c);
                            onClose();
                          }}
                          className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between ${
                            active ? 'border-emerald-500 bg-emerald-50/70' : 'border-carbon-200 hover:border-emerald-400'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-carbon-950 flex items-center gap-1.5 truncate">
                              <UserPlus className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              {c.name}
                            </p>
                            <p className="text-[11px] text-carbon-500 mt-0.5 truncate">
                              {c.phone} {c.rfc ? `· ${c.rfc}` : ''}
                            </p>
                          </div>
                          <div className="text-right text-[11px] tabular-nums shrink-0 pl-2">
                            <p className="text-carbon-400">Crédito disp.</p>
                            <p className="font-bold text-emerald-700">${Math.max(0, c.creditLimit - c.balance).toFixed(0)}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {kind === 'discount' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[0, 5, 10, 15, 20].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      onApplyDiscount(pct);
                      onClose();
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                      currentDiscount === pct
                        ? 'bg-emerald-600 text-white'
                        : 'bg-carbon-100 hover:bg-carbon-200 text-carbon-800'
                    }`}
                  >
                    {pct === 0 ? 'Sin descuento' : `${pct}% OFF`}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Percent className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={discountVal}
                    onChange={(e) => setDiscountVal(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-carbon-200 text-sm font-bold tabular-nums focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onApplyDiscount(Math.min(90, Math.max(0, Number(discountVal) || 0)));
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                >
                  Aplicar
                </button>
              </div>
            </div>
          )}

          {kind === 'note' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Vendedor asignado</label>
                <select
                  value={sellerVal}
                  onChange={(e) => setSellerVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-sm focus:outline-none focus:border-emerald-600"
                >
                  {sellers.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nota del ticket</label>
                <textarea
                  rows={3}
                  value={noteVal}
                  onChange={(e) => setNoteVal(e.target.value)}
                  placeholder="Ej. Entregar con bolsa térmica o comentario de pedido..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-carbon-200 text-sm focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onSaveNoteAndSeller(noteVal.trim(), sellerVal);
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-carbon-950 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <StickyNote className="h-4 w-4" />
                Guardar en ticket
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
