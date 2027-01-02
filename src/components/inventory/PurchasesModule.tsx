import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Barcode,
  Building2,
  Calendar,
  ChevronDown,
  DollarSign,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileText,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  CURRENT_USER,
  IEPS_OPTIONS,
  IVA_OPTIONS,
  computePurchaseLineTotals,
  computeTaxBreakdown,
  downloadCsv,
  formatMXN,
  formatShortDate,
  getProductPublicPrice,
  getProductTotalStock,
  openPrintableDocument,
  round2,
  useInventory,
  type BranchName,
  type IepsOptionValue,
  type InventoryProduct,
  type IvaOptionValue,
  type PaymentRecord,
  type PurchaseLineItem,
  type PurchaseOrExpense,
  type Supplier,
} from '../../data/inventoryStore';
import { useBusiness } from '../../data/businessStore';
import { usePreferences, useTenantBranches } from '../../data/preferencesStore';
import { QuickCreateProductModal } from './ProductsModule';
import {
  ConfirmModal,
  FilterDrawer,
  LabelPrintWizardModal,
  ProductAvatar,
  ProductSearchDropdown,
  QuickProductDetailModal,
  ResponsiveModal,
} from './ui';

export type PurchasesTab = 'compras' | 'proveedores';

/* ------------------------------------------------------------------ */
/* Helpers para fechas de pago y parseo de XML CFDI                    */
/* ------------------------------------------------------------------ */

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysUntil(dueDate?: string): string {
  if (!dueDate) return '';
  const diff = Math.ceil((new Date(dueDate).getTime() - Date.now()) / 86400000);
  if (diff < 0) return `Vencido hace ${Math.abs(diff)} día(s)`;
  if (diff === 0) return 'Vence hoy';
  return `Vence en ${diff} día(s)`;
}

interface ParsedXmlConcept {
  id: string;
  code: string;
  description: string;
  quantity: number;
  unitPrice: number;
  ivaRate: IvaOptionValue;
}

interface ParsedXmlInvoice {
  fileName: string;
  supplierName: string;
  supplierRfc?: string;
  receptorRfc?: string;
  tipoComprobante?: string;
  folioFiscal: string;
  date: string;
  concepts: ParsedXmlConcept[];
  parseError?: string;
}

function parseCfdiXml(xmlText: string, fileName: string): ParsedXmlInvoice {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
      return {
        fileName,
        supplierName: '',
        folioFiscal: '',
        date: new Date().toISOString().slice(0, 10),
        concepts: [],
        parseError: 'El archivo XML está mal formado o no es un CFDI válido.',
      };
    }
    const comp = doc.getElementsByTagNameNS('*', 'Comprobante')[0];
    const emisor = doc.getElementsByTagNameNS('*', 'Emisor')[0];
    const receptor = doc.getElementsByTagNameNS('*', 'Receptor')[0];
    const timbre = doc.getElementsByTagNameNS('*', 'TimbreFiscalDigital')[0];
    const conceptosNodes = Array.from(doc.getElementsByTagNameNS('*', 'Concepto'));

    const concepts: ParsedXmlConcept[] = conceptosNodes.map((n, i) => {
      const qty = Math.max(0.001, Number(n.getAttribute('Cantidad')) || 1);
      const rawUnit = Number(n.getAttribute('ValorUnitario')) || 0;
      const discount = Number(n.getAttribute('Descuento')) || 0;
      const netUnit = discount > 0 ? Math.max(0, round2((rawUnit * qty - discount) / qty)) : rawUnit;

      // Leer tasa real de IVA desde <cfdi:Traslado Impuesto="002">
      let ivaRate: '0' | '8' | '16' | 'exempt' = '0';
      const traslados = Array.from(n.getElementsByTagNameNS('*', 'Traslado'));
      const ivaNode = traslados.find((t) => t.getAttribute('Impuesto') === '002');
      if (ivaNode) {
        const tipoFactor = (ivaNode.getAttribute('TipoFactor') || '').toLowerCase();
        const tasa = Number(ivaNode.getAttribute('TasaOCuota') || '0');
        if (tipoFactor === 'exento') ivaRate = 'exempt';
        else if (Math.abs(tasa - 0.16) < 0.005) ivaRate = '16';
        else if (Math.abs(tasa - 0.08) < 0.005) ivaRate = '8';
        else ivaRate = '0';
      }

      return {
        id: `xml-${i}`,
        code: n.getAttribute('NoIdentificacion') || n.getAttribute('ClaveProdServ') || `#${i + 1}`,
        description: n.getAttribute('Descripcion') || `Concepto ${i + 1}`,
        quantity: qty,
        unitPrice: netUnit,
        ivaRate,
      };
    });

    return {
      fileName,
      supplierName: emisor?.getAttribute('Nombre') || 'Proveedor XML',
      supplierRfc: emisor?.getAttribute('Rfc') || undefined,
      receptorRfc: receptor?.getAttribute('Rfc') || undefined,
      tipoComprobante: comp?.getAttribute('TipoDeComprobante') || 'I',
      folioFiscal: timbre?.getAttribute('UUID') || '',
      date: comp?.getAttribute('Fecha')?.slice(0, 10) || new Date().toISOString().slice(0, 10),
      concepts,
      parseError: concepts.length === 0 ? 'No se encontraron nodos <cfdi:Concepto> en el archivo XML.' : undefined,
    };
  } catch {
    return {
      fileName,
      supplierName: '',
      folioFiscal: '',
      date: new Date().toISOString().slice(0, 10),
      concepts: [],
      parseError: 'Error inesperado al leer el archivo XML.',
    };
  }
}

/* ------------------------------------------------------------------ */
/* Modal: Agregar Nuevo Proveedor (Páginas 73–74)                      */
/* ------------------------------------------------------------------ */

function SupplierModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (s: Supplier) => void;
}) {
  const { addSupplier } = useInventory();
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const handleSave = () => {
    if (!name.trim()) return;
    const created = addSupplier({
      name: name.trim(),
      contactName: contactName.trim() || 'Sin contacto',
      phone: phone.trim() ? (phone.trim().startsWith('+') ? phone.trim() : `+52 ${phone.trim()}`) : '',
      email: email.trim(),
    });
    onCreated?.(created);
    setName('');
    setContactName('');
    setPhone('');
    setEmail('');
    onClose();
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Agregar Nuevo Proveedor"
      maxWidth="max-w-md"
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
            disabled={!name.trim()}
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
          >
            Agregar Proveedor
          </button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-carbon-700 mb-1">
            Nombre Proveedor <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Proveedor de Lácteos"
            className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            autoFocus
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-carbon-700 mb-1">Nombre Contacto</label>
          <input
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Escribe el nombre"
            className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
          />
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
            placeholder="Escribe el email"
            className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
          />
        </div>
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* Modal: Cargar Factura XML / PDF (Página 38)                         */
/* ------------------------------------------------------------------ */

function InvoiceUploadModal({
  open,
  title,
  xmlFileName,
  pdfFileName,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  xmlFileName?: string;
  pdfFileName?: string;
  onClose: () => void;
  onSave: (xml?: string, pdf?: string) => void;
}) {
  const [xml, setXml] = useState(xmlFileName || '');
  const [pdf, setPdf] = useState(pdfFileName || '');

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(xml || undefined, pdf || undefined);
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
          >
            Guardar Factura
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="text-xs font-bold text-carbon-800 mb-1.5">Factura XML</p>
          <label className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 bg-carbon-50/50 text-xs font-semibold text-emerald-700 cursor-pointer">
            <Upload className="h-4 w-4" />
            <span>{xml || 'Seleccionar Factura XML'}</span>
            <input
              type="file"
              accept=".xml"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setXml(f.name);
              }}
              className="hidden"
            />
          </label>
        </div>
        <div>
          <p className="text-xs font-bold text-carbon-800 mb-1.5">Factura PDF</p>
          <label className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 bg-carbon-50/50 text-xs font-semibold text-emerald-700 cursor-pointer">
            <Upload className="h-4 w-4" />
            <span>{pdf || 'Seleccionar Factura PDF'}</span>
            <input
              type="file"
              accept=".pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPdf(f.name);
              }}
              className="hidden"
            />
          </label>
        </div>
        <div className="p-3 rounded-xl bg-sky-50 border border-sky-200/60 text-xs text-sky-900">
          Carga la factura XML y PDF para facilitar la conciliación fiscal y el respaldo con tu proveedor.
        </div>
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* Modal: Registrar Pago / Posponer Pago (Páginas 38–41, 50–52, 71)    */
/* ------------------------------------------------------------------ */

interface PaymentChoiceResult {
  mode: 'paid' | 'postpone';
  paymentDate: string;
  method: PaymentRecord['method'];
  useRegisterCash: boolean;
  dueDate?: string;
}

function PaymentChoiceModal({
  open,
  title,
  baseDate,
  submitLabel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  baseDate: string;
  submitLabel: string;
  onClose: () => void;
  onConfirm: (res: PaymentChoiceResult) => void;
}) {
  const [mode, setMode] = useState<'paid' | 'postpone' | null>('paid');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentRecord['method']>('Efectivo');
  const [useRegisterCash, setUseRegisterCash] = useState(false);
  const [term, setTerm] = useState<'0' | '7' | '15' | '30' | '45' | '60' | '90' | 'custom'>('7');
  const [customDue, setCustomDue] = useState(addDaysIso(baseDate, 7));

  const computedDueDate = term === 'custom' ? customDue : addDaysIso(baseDate, Number(term));

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!mode}
            onClick={() => {
              if (!mode) return;
              onConfirm({
                mode,
                paymentDate,
                method,
                useRegisterCash,
                dueDate: mode === 'postpone' ? computedDueDate : undefined,
              });
            }}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
          >
            {submitLabel}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {/* Opción 1: Marcar como Pagado */}
        <div
          className={`rounded-2xl border p-4 transition ${
            mode === 'paid' ? 'border-emerald-500 bg-emerald-50/30' : 'border-carbon-200'
          }`}
        >
          <label className="flex items-center gap-2.5 text-sm font-bold text-carbon-950 cursor-pointer">
            <input
              type="radio"
              name="payChoice"
              checked={mode === 'paid'}
              onChange={() => setMode('paid')}
              className="accent-emerald-600"
            />
            Marcar como Pagada
          </label>

          {mode === 'paid' && (
            <div className="mt-3 pl-6 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Fecha de Pago</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Método de pago</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentRecord['method'])}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="Efectivo">Efectivo</option>
                  <option value="Transferencia">Transferencia</option>
                  <option value="Tarjeta">Tarjeta</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-carbon-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useRegisterCash}
                  onChange={(e) => setUseRegisterCash(e.target.checked)}
                  className="accent-emerald-600"
                />
                Usar efectivo de la caja
              </label>
            </div>
          )}
        </div>

        {/* Opción 2: Posponer Pago */}
        <div
          className={`rounded-2xl border p-4 transition ${
            mode === 'postpone' ? 'border-emerald-500 bg-emerald-50/30' : 'border-carbon-200'
          }`}
        >
          <label className="flex items-center gap-2.5 text-sm font-bold text-carbon-950 cursor-pointer">
            <input
              type="radio"
              name="payChoice"
              checked={mode === 'postpone'}
              onChange={() => setMode('postpone')}
              className="accent-emerald-600"
            />
            Posponer Pago
          </label>

          {mode === 'postpone' && (
            <div className="mt-3 pl-6 space-y-2.5">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">Fecha Límite de Pago</label>
                <select
                  value={term}
                  onChange={(e) => setTerm(e.target.value as typeof term)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
                >
                  <option value="0">Hoy</option>
                  <option value="7">En un plazo de 7 días</option>
                  <option value="15">En un plazo de 15 días</option>
                  <option value="30">En un plazo de 30 días</option>
                  <option value="45">En un plazo de 45 días</option>
                  <option value="60">En un plazo de 60 días</option>
                  <option value="90">En un plazo de 90 días</option>
                  <option value="custom">Elegir Fecha</option>
                </select>
              </div>
              {term === 'custom' && (
                <input
                  type="date"
                  value={customDue}
                  onChange={(e) => setCustomDue(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                />
              )}
              <p className="text-[11px] text-carbon-500">Vencimiento estimado: {computedDueDate}</p>
            </div>
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* Modal: Añadir / Editar Producto en Compra (Páginas 45–46, 65)       */
/* ------------------------------------------------------------------ */

function PurchaseItemModal({
  open,
  product,
  initialLine,
  onClose,
  onSave,
}: {
  open: boolean;
  product: InventoryProduct | null;
  initialLine?: PurchaseLineItem | null;
  onClose: () => void;
  onSave: (line: PurchaseLineItem) => void;
}) {
  const { allUnits, addCustomUnit } = useInventory();
  const [quantity, setQuantity] = useState(initialLine?.quantity ?? 1);
  const [unit, setUnit] = useState(initialLine?.unit ?? product?.unit ?? 'Unidad');
  const [addingUnit, setAddingUnit] = useState(false);
  const [newUnit, setNewUnit] = useState('');
  const [unitCost, setUnitCost] = useState(initialLine?.unitCost ?? product?.cost ?? 0);
  const [costIncludesTax, setCostIncludesTax] = useState(initialLine?.costIncludesTax ?? true);
  const [discountType, setDiscountType] = useState<'percent' | 'amount'>(initialLine?.discountType ?? 'percent');
  const [discountValue, setDiscountValue] = useState(initialLine?.discountValue ?? 0);
  const [applyTaxes, setApplyTaxes] = useState(initialLine?.applyTaxes ?? true);
  const [iva, setIva] = useState<IvaOptionValue>(initialLine?.iva ?? product?.iva ?? '16');
  const [ieps, setIeps] = useState<IepsOptionValue>(initialLine?.ieps ?? product?.ieps ?? 'none');

  if (!product) return null;

  const previewLine: PurchaseLineItem = {
    id: initialLine?.id || `li-${Date.now()}`,
    productId: product.id,
    productName: product.name,
    quantity: Math.max(1, quantity),
    unit,
    unitCost: Math.max(0, unitCost),
    costIncludesTax,
    discountType,
    discountValue: Math.max(0, discountValue),
    applyTaxes,
    iva,
    ieps,
  };
  const totals = computePurchaseLineTotals(previewLine);

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={initialLine ? 'Editar Producto' : 'Añadir Productos a tu Compra'}
      maxWidth="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={quantity <= 0}
            onClick={() => {
              onSave(previewLine);
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 disabled:opacity-40 cursor-pointer"
          >
            {initialLine ? 'Guardar' : 'Añadir a la Compra'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-carbon-50 border border-carbon-200/70">
          <ProductAvatar product={product} />
          <div>
            <p className="text-sm font-bold text-carbon-950">{product.name}</p>
            <div className="flex items-center gap-2 text-xs text-carbon-500">
              <span>{formatMXN(getProductPublicPrice(product))}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                {getProductTotalStock(product)} unidades
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Cantidad</label>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Unidad</label>
            <select
              value={unit}
              onChange={(e) => {
                if (e.target.value === '__add__') setAddingUnit(true);
                else setUnit(e.target.value);
              }}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm"
            >
              {allUnits.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
              <option value="__add__">+ Añadir otra…</option>
            </select>
            {addingUnit && (
              <div className="flex gap-1.5 mt-1.5">
                <input
                  type="text"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="Nueva unidad"
                  className="flex-1 rounded-lg border border-carbon-200 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newUnit.trim()) {
                      addCustomUnit(newUnit.trim());
                      setUnit(newUnit.trim());
                      setNewUnit('');
                    }
                    setAddingUnit(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                >
                  OK
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-carbon-50/70 border border-carbon-200/60">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-carbon-700">Costo</label>
              <button
                type="button"
                onClick={() => setCostIncludesTax((v) => !v)}
                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                {costIncludesTax ? 'con impuestos ▾' : 'sin impuestos ▾'}
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-carbon-400">$</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={unitCost}
                onChange={(e) => setUnitCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-carbon-200 bg-white pl-7 pr-16 py-2 text-sm font-bold tabular-nums"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-carbon-400">por {unit}</span>
            </div>
            <p className="text-[10px] text-carbon-500 mt-1 tabular-nums">{formatMXN(totals.unitBase)} sin impuestos</p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-carbon-700">Descuento</label>
              <button
                type="button"
                onClick={() => setDiscountType((t) => (t === 'percent' ? 'amount' : 'percent'))}
                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                {discountType === 'percent' ? 'porcentual ▾' : 'absoluto ▾'}
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-carbon-400">
                {discountType === 'percent' ? '%' : '$'}
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-carbon-200 bg-white pl-7 pr-3 py-2 text-sm font-bold tabular-nums"
              />
            </div>
            <p className="text-[10px] text-carbon-500 mt-1">
              {totals.discount > 0 ? `-${formatMXN(totals.discount)}` : 'sin descuento'}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl border border-carbon-200/80 space-y-3">
          <label className="flex items-center gap-2 text-xs font-bold text-carbon-900 cursor-pointer">
            <input
              type="checkbox"
              checked={applyTaxes}
              onChange={(e) => setApplyTaxes(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            Aplicar impuestos
          </label>
          {applyTaxes && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">IVA</label>
                <select
                  value={iva}
                  onChange={(e) => setIva(e.target.value as IvaOptionValue)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                >
                  {IVA_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1">IEPS</label>
                <select
                  value={ieps}
                  onChange={(e) => setIeps(e.target.value as IepsOptionValue)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs"
                >
                  {IEPS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-carbon-950 text-white text-xs">
          <span>Total de la línea</span>
          <span className="font-extrabold text-sm tabular-nums text-emerald-400">{formatMXN(totals.total)}</span>
        </div>
      </div>
    </ResponsiveModal>
  );
}

/* ------------------------------------------------------------------ */
/* Hub Principal: Compras, Gastos, XML y Proveedores                   */
/* ------------------------------------------------------------------ */

export function PurchasesModule({
  initialTab = 'compras',
  initialTypeFilter = '',
  initialAction,
  onNotify,
  onGoToProduct,
}: {
  initialTab?: PurchasesTab;
  initialTypeFilter?: '' | 'compra' | 'gasto';
  initialAction?: 'new_purchase' | 'new_expense' | 'import_xml';
  onNotify: (msg: string) => void;
  onGoToProduct?: (productId: string) => void;
}) {
  const {
    products,
    suppliers,
    purchases,
    addProduct,
    createPurchaseOrExpense,
    updatePurchaseOrExpense,
    addPaymentToPurchase,
    deletePurchaseOrExpense,
  } = useInventory();
  const { addCashMovement } = useBusiness();
  const { activeUser, registers } = usePreferences();
  const { branchList, defaultBranch } = useTenantBranches();
  const currentUserName = activeUser
    ? `${activeUser.firstName} ${activeUser.lastName}`.trim()
    : CURRENT_USER;
  const getBranchRegister = (branchName: string) =>
    registers.find((r) => r.branchName === branchName && r.isDefault)?.name ||
    registers.find((r) => r.branchName === branchName)?.name ||
    'Caja Principal';

  const [tab, setTab] = useState<PurchasesTab>(initialTab);
  const [subView, setSubView] = useState<
    'list' | 'new_expense' | 'purchase_editor' | 'detail' | 'xml_associate'
  >(
    initialAction === 'new_expense'
      ? 'new_expense'
      : initialAction === 'new_purchase'
        ? 'purchase_editor'
        : 'list'
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // List filters
  const [query, setQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<'all' | BranchName>('all');
  const [sort, setSort] = useState<'recent' | 'oldest' | 'total_desc'>('recent');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState({
    supplierId: '',
    productId: '',
    kind: initialTypeFilter as '' | 'compra' | 'gasto',
    status: '' as '' | PurchaseOrExpense['status'],
  });
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [supplierQuery, setSupplierQuery] = useState('');

  // ---- Nuevo Gasto state ----
  const [expConcept, setExpConcept] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expIncludesTax, setExpIncludesTax] = useState(true);
  const [expIva, setExpIva] = useState<IvaOptionValue>('16');
  const [expIeps, setExpIeps] = useState<IepsOptionValue>('none');
  const [expSupplierId, setExpSupplierId] = useState('');
  const [expBranch, setExpBranch] = useState<BranchName>(defaultBranch);
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expFolio, setExpFolio] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expXml, setExpXml] = useState<string | undefined>(undefined);
  const [expPdf, setExpPdf] = useState<string | undefined>(undefined);
  const [expPayModalOpen, setExpPayModalOpen] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  // ---- Nueva Compra / Borrador Editor state ----
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [purItems, setPurItems] = useState<PurchaseLineItem[]>([]);
  const [purSupplierId, setPurSupplierId] = useState('');
  const [purBranch, setPurBranch] = useState<BranchName>(defaultBranch);
  const [purDate, setPurDate] = useState(new Date().toISOString().slice(0, 10));
  const [purFolio, setPurFolio] = useState('');
  const [purNotes, setPurNotes] = useState('');
  const [purXml, setPurXml] = useState<string | undefined>(undefined);
  const [purPdf, setPurPdf] = useState<string | undefined>(undefined);
  const [purProdQuery, setPurProdQuery] = useState('');
  const [purDirty, setPurDirty] = useState(false);
  const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);

  const [itemModalProduct, setItemModalProduct] = useState<InventoryProduct | null>(null);
  const [itemModalEditingLine, setItemModalEditingLine] = useState<PurchaseLineItem | null>(null);
  const [quickCreateProductOpen, setQuickCreateProductOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<InventoryProduct | null>(null);
  const [purPayModalOpen, setPurPayModalOpen] = useState(false);
  const [pendingPayChoice, setPendingPayChoice] = useState<PaymentChoiceResult | null>(null);
  const [confirmCreatePurchaseOpen, setConfirmCreatePurchaseOpen] = useState(false);
  const [lineMenuId, setLineMenuId] = useState<string | null>(null);

  // ---- XML Import state (Páginas 59–64) ----
  const [xmlModalOpen, setXmlModalOpen] = useState(initialAction === 'import_xml');
  const [parsedXml, setParsedXml] = useState<ParsedXmlInvoice | null>(null);
  const [xmlMappings, setXmlMappings] = useState<Record<string, string>>({}); // concept.id -> productId | '__create__' | '__skip__'

  // ---- Detail modals ----
  const [detailMoreOpen, setDetailMoreOpen] = useState(false);
  const [paymentHistoryOpen, setPaymentHistoryOpen] = useState(false);
  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
  const [newPayAmount, setNewPayAmount] = useState('');
  const [newPayMethod, setNewPayMethod] = useState<PaymentRecord['method']>('Efectivo');
  const [editSupplierOpen, setEditSupplierOpen] = useState(false);
  const [editSupplierVal, setEditSupplierVal] = useState('');
  const [deleteDetailConfirm, setDeleteDetailConfirm] = useState(false);
  const [labelsFromPurchaseOpen, setLabelsFromPurchaseOpen] = useState(false);

  const selectedRecord = purchases.find((p) => p.id === selectedId) ?? null;

  /* ---------------- Helpers para abrir editores ---------------- */
  const startNewPurchase = (preSupplierId = '') => {
    setEditingDraftId(null);
    setPurItems([]);
    setPurSupplierId(preSupplierId);
    setPurBranch(defaultBranch);
    setPurDate(new Date().toISOString().slice(0, 10));
    setPurFolio('');
    setPurNotes('');
    setPurXml(undefined);
    setPurPdf(undefined);
    setPurDirty(false);
    setTab('compras');
    setSubView('purchase_editor');
  };

  const openDraftInEditor = (rec: PurchaseOrExpense) => {
    setEditingDraftId(rec.id);
    setPurItems(rec.items);
    setPurSupplierId(rec.supplierId || '');
    setPurBranch(rec.branch);
    setPurDate(rec.date.slice(0, 10));
    setPurFolio(rec.folioFiscal || '');
    setPurNotes(rec.notes || '');
    setPurXml(rec.xmlFileName);
    setPurPdf(rec.pdfFileName);
    setPurDirty(false);
    setSubView('purchase_editor');
  };

  const startNewExpense = () => {
    setExpConcept('');
    setExpAmount('');
    setExpIncludesTax(true);
    setExpIva('16');
    setExpIeps('none');
    setExpSupplierId('');
    setExpBranch(defaultBranch);
    setExpDate(new Date().toISOString().slice(0, 10));
    setExpFolio('');
    setExpNotes('');
    setExpXml(undefined);
    setExpPdf(undefined);
    setTab('compras');
    setSubView('new_expense');
  };

  const computePurSummary = (items: PurchaseLineItem[]) => {
    let subtotal = 0;
    let discountTotal = 0;
    let ivaTotal = 0;
    let iepsTotal = 0;
    let total = 0;
    for (const it of items) {
      const t = computePurchaseLineTotals(it);
      subtotal += t.subtotal;
      discountTotal += t.discount;
      ivaTotal += t.ivaAmount;
      iepsTotal += t.iepsAmount;
      total += t.total;
    }
    return {
      subtotal: round2(subtotal),
      discountTotal: round2(discountTotal),
      ivaTotal: round2(ivaTotal),
      iepsTotal: round2(iepsTotal),
      total: round2(total),
    };
  };

  const handleLoadXml = (parsed: ParsedXmlInvoice) => {
    const initialMap: Record<string, string> = {};
    for (const c of parsed.concepts) {
      const match = products.find(
        (p) =>
          (c.code && (p.sku.toLowerCase() === c.code.toLowerCase() || p.barcode === c.code)) ||
          p.name.toLowerCase() === c.description.toLowerCase()
      );
      initialMap[c.id] = match ? match.id : '__create__';
    }
    setParsedXml(parsed);
    setXmlMappings(initialMap);
    setXmlModalOpen(false);
    setSubView('xml_associate');
  };

  const handleSampleXml = () => {
    handleLoadXml({
      fileName: 'CFDI_PROVEEDOR_DEMO.xml',
      supplierName: suppliers[0]?.name || 'Lácteos Lala',
      folioFiscal: 'E634FC66-6772-43A1-B8D2-C79F01AA',
      date: new Date(Date.now() - 86400 * 1000).toISOString().slice(0, 10),
      concepts: [
        {
          id: 'xml-demo-1',
          code: '#8',
          description: 'Mayonesa Clásica Caja 12pzas',
          quantity: 1,
          unitPrice: 130.52,
          ivaRate: '16',
        },
        {
          id: 'xml-demo-2',
          code: 'PAN-680',
          description: 'Pan Blanco Bimbo Grande 680g',
          quantity: 4,
          unitPrice: 34.0,
          ivaRate: '0',
        },
      ],
    });
  };

  const activeFiltersCount = Object.values(filters).filter(Boolean).length;

  const filteredPurchases = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = purchases.filter((r) => {
      if (branchFilter !== 'all' && r.branch !== branchFilter) return false;
      if (filters.supplierId && r.supplierId !== filters.supplierId) return false;
      if (filters.kind && r.kind !== filters.kind) return false;
      if (filters.status && r.status !== filters.status) return false;
      if (filters.productId && !r.items.some((i) => i.productId === filters.productId)) return false;
      if (
        q &&
        !r.code.toLowerCase().includes(q) &&
        !r.supplierName.toLowerCase().includes(q) &&
        !(r.concept || '').toLowerCase().includes(q) &&
        !r.items.some((i) => i.productName.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sort === 'total_desc') return b.total - a.total;
      return sort === 'recent'
        ? new Date(b.date).getTime() - new Date(a.date).getTime()
        : new Date(a.date).getTime() - new Date(b.date).getTime();
    });
  }, [purchases, query, branchFilter, filters, sort]);

  /* ================================================================== */
  /* SUB-VISTA 1: ASOCIAR PRODUCTOS DESDE XML (Páginas 60–61)           */
  /* ================================================================== */
  if (subView === 'xml_associate' && parsedXml) {
    const unmatchedCount = parsedXml.concepts.filter((c) => xmlMappings[c.id] === '__create__').length;

    const finishAssociate = () => {
      const lines: PurchaseLineItem[] = [];
      for (const c of parsedXml.concepts) {
        const mapped = xmlMappings[c.id];
        if (mapped === '__skip__') continue;
        let prod = products.find((p) => p.id === mapped);
        if (!prod || mapped === '__create__') {
          prod = addProduct({
            type: 'producto',
            name: c.description,
            sku: c.code,
            barcode: '',
            category: 'Importados XML',
            brand: parsedXml.supplierName,
            unit: 'Unidad',
            accent: 'bg-sky-600',
            sellInPos: true,
            showInCatalog: true,
            requiresPrescription: false,
            trackStock: true,
            trackLots: false,
            allowManufacturing: false,
            chargeTaxes: true,
            iva: c.ivaRate,
            ieps: 'none',
            cost: round2(c.unitPrice * (c.ivaRate === '16' ? 1.16 : 1)),
            costIncludesTax: true,
            priceLists: [{ id: 'pl-pub', name: 'Público', price: round2(c.unitPrice * 1.45) }],
            stockByBranch: branchList.map((b) => ({ branch: b, quantity: 0, reserved: 0, minStock: 5 })),
          });
        }
        lines.push({
          id: `li-xml-${c.id}-${Date.now()}`,
          productId: prod.id,
          productName: prod.name,
          quantity: c.quantity,
          unit: prod.unit,
          unitCost: c.unitPrice,
          costIncludesTax: false,
          discountType: 'percent',
          discountValue: 0,
          applyTaxes: c.ivaRate !== 'none',
          iva: c.ivaRate,
          ieps: 'none',
        });
      }

      const totals = computePurSummary(lines);
      const matchedSup = suppliers.find((s) => s.name.toLowerCase() === parsedXml.supplierName.toLowerCase());
      const draft = createPurchaseOrExpense(
        {
          kind: 'compra',
          date: new Date(parsedXml.date).toISOString(),
          registeredBy: CURRENT_USER,
          supplierId: matchedSup?.id,
          supplierName: matchedSup?.name || parsedXml.supplierName,
          branch: defaultBranch,
          status: 'borrador',
          folioFiscal: parsedXml.folioFiscal,
          xmlFileName: parsedXml.fileName,
          items: lines,
          ...totals,
          paidAmount: 0,
          payments: [],
        },
        false
      );

      openDraftInEditor(draft);
      onNotify(`Factura XML importada como borrador ${draft.code}. Revisa y confirma para sumar stock.`);
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="font-display text-xl font-bold text-carbon-950">Asociar Productos</h2>
            <p className="text-xs text-carbon-500">
              Asocia los productos de tu inventario a los de tu factura ({parsedXml.fileName}) para actualizar existencias.
            </p>
          </div>
        </div>

        {unmatchedCount > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-3 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {unmatchedCount} producto(s) de la factura no han sido encontrados en tu inventario
              </p>
              <p className="text-amber-800/80 mt-0.5">Asócialos a tus productos a continuación o créalos con tu compra.</p>
            </div>
          </div>
        )}

        <div className="premium-card rounded-2xl divide-y divide-carbon-100">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 px-5 py-3 bg-carbon-50 text-xs font-bold text-carbon-600">
            <span>Producto en la Factura</span>
            <span className="hidden md:block" />
            <span>Producto en tu Inventario</span>
          </div>
          {parsedXml.concepts.map((c) => (
            <div key={c.id} className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-4">
              <div>
                <p className="text-xs font-bold text-carbon-950">{c.description}</p>
                <p className="text-[11px] text-carbon-500 font-mono">
                  {c.code} · {c.quantity} ud(s) · {formatMXN(c.unitPrice)}
                </p>
              </div>
              <ArrowRight className="h-4 w-4 text-carbon-400 hidden md:block" />
              <select
                value={xmlMappings[c.id] || '__create__'}
                onChange={(e) => setXmlMappings((m) => ({ ...m, [c.id]: e.target.value }))}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="__create__">+ Crear Producto Nuevo</option>
                <option value="__skip__">⊘ No importar este producto</option>
                <optgroup label="Productos en tu inventario">
                  {products
                    .filter((p) => p.type === 'producto')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                </optgroup>
              </select>
            </div>
          ))}
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={finishAssociate}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 cursor-pointer"
          >
            Continuar
          </button>
        </div>
      </div>
    );
  }

  /* ================================================================== */
  /* SUB-VISTA 2: NUEVO GASTO (Páginas 36–41)                           */
  /* ================================================================== */
  if (subView === 'new_expense') {
    const breakdown = computeTaxBreakdown(Number(expAmount) || 0, expIncludesTax, expIva, expIeps);
    const sup = suppliers.find((s) => s.id === expSupplierId);

    const finalizeExpense = (choice: PaymentChoiceResult) => {
      const created = createPurchaseOrExpense(
        {
          kind: 'gasto',
          date: new Date(expDate).toISOString(),
          registeredBy: CURRENT_USER,
          supplierId: sup?.id,
          supplierName: sup?.name || 'Sin proveedor',
          branch: expBranch,
          status: choice.mode === 'paid' ? 'pagada' : 'deuda_pendiente',
          dueDate: choice.dueDate,
          folioFiscal: expFolio.trim() || undefined,
          xmlFileName: expXml,
          pdfFileName: expPdf,
          notes: expNotes.trim() || undefined,
          concept: expConcept.trim(),
          expenseAmount: Number(expAmount) || 0,
          expenseIncludesTax: expIncludesTax,
          expenseIva: expIva,
          expenseIeps: expIeps,
          items: [],
          subtotal: breakdown.subtotal,
          discountTotal: 0,
          ivaTotal: breakdown.ivaAmount,
          iepsTotal: breakdown.iepsAmount,
          total: breakdown.total,
          paidAmount: choice.mode === 'paid' ? breakdown.total : 0,
          payments:
            choice.mode === 'paid'
              ? [
                  {
                    id: `pay-${Date.now()}`,
                    date: new Date(choice.paymentDate).toISOString(),
                    amount: breakdown.total,
                    method: choice.method,
                    useRegisterCash: choice.useRegisterCash,
                  },
                ]
              : [],
        },
        false
      );
      if (choice.mode === 'paid' && choice.useRegisterCash) {
        addCashMovement(
          'retiro',
          breakdown.total,
          `Gasto ${created.code}: ${expConcept.trim()}`,
          expBranch,
          {
            category: 'gasto',
            method: choice.method,
            register: getBranchRegister(expBranch),
            user: currentUserName,
          }
        );
      }
      setExpPayModalOpen(false);
      setSelectedId(created.id);
      setSubView('detail');
      onNotify(
        `Gasto ${created.code} registrado por ${formatMXN(created.total)}${choice.mode === 'paid' && choice.useRegisterCash ? ' (descontado de caja)' : ''}.`
      );
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Nuevo Gasto</h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 premium-card rounded-2xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Concepto *</label>
              <input
                type="text"
                value={expConcept}
                onChange={(e) => setExpConcept(e.target.value)}
                placeholder="Ej: Pago de renta, Luz, Internet…"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-carbon-800">Importe</label>
                <button
                  type="button"
                  onClick={() => setExpIncludesTax((v) => !v)}
                  className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  {expIncludesTax ? 'con impuestos ▾' : 'sin impuestos ▾'}
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-carbon-400 font-bold">$</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-carbon-200 pl-8 pr-4 py-2.5 text-base font-bold tabular-nums"
                />
              </div>
              <p className="text-[11px] text-carbon-500 mt-1 tabular-nums">{formatMXN(breakdown.subtotal)} sin impuestos</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-carbon-800 mb-1">IVA</label>
                <select
                  value={expIva}
                  onChange={(e) => setExpIva(e.target.value as IvaOptionValue)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
                >
                  {IVA_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-carbon-800 mb-1">IEPS</label>
                <select
                  value={expIeps}
                  onChange={(e) => setExpIeps(e.target.value as IepsOptionValue)}
                  className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
                >
                  {IEPS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border-t border-carbon-100 pt-4 space-y-2 text-xs">
              <div className="flex justify-between text-carbon-600">
                <span>Subtotal</span>
                <span className="tabular-nums font-semibold">{formatMXN(breakdown.subtotal)}</span>
              </div>
              {breakdown.ivaAmount > 0 && (
                <div className="flex justify-between text-carbon-600">
                  <span>IVA {expIva}%</span>
                  <span className="tabular-nums font-semibold">{formatMXN(breakdown.ivaAmount)}</span>
                </div>
              )}
              {breakdown.iepsAmount > 0 && (
                <div className="flex justify-between text-carbon-600">
                  <span>IEPS {expIeps}%</span>
                  <span className="tabular-nums font-semibold">{formatMXN(breakdown.iepsAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold text-carbon-950 pt-2 border-t border-carbon-100">
                <span>Total a pagar</span>
                <span className="tabular-nums">{formatMXN(breakdown.total)}</span>
              </div>
            </div>
          </div>

          <div className="premium-card rounded-2xl p-5 space-y-4 h-fit">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-carbon-800">Proveedor</label>
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(true)}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  + Nuevo
                </button>
              </div>
              <select
                value={expSupplierId}
                onChange={(e) => setExpSupplierId(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="">Elegir Proveedor</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Sucursal</label>
              <select
                value={expBranch}
                onChange={(e) => setExpBranch(e.target.value as BranchName)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Fecha del Gasto</label>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="border-t border-carbon-100 pt-3">
              <p className="text-xs font-bold text-carbon-800">Factura de Gasto</p>
              <p className="text-[11px] text-carbon-500 mt-0.5">
                {expXml || expPdf ? `${expXml ? 'XML adjunto' : 'XML pendiente'} · ${expPdf ? 'PDF adjunto' : 'PDF pendiente'}` : 'XML y PDF Pendientes'}
              </p>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="mt-1.5 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                Cargar Factura
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Folio</label>
              <input
                type="text"
                value={expFolio}
                onChange={(e) => setExpFolio(e.target.value)}
                placeholder="Ingresar Folio Fiscal"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Notas</label>
              <textarea
                rows={2}
                value={expNotes}
                onChange={(e) => setExpNotes(e.target.value)}
                placeholder="No hay ninguna nota"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!expConcept.trim() || breakdown.total <= 0}
            onClick={() => setExpPayModalOpen(true)}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Registrar Gasto
          </button>
        </div>

        <PaymentChoiceModal
          open={expPayModalOpen}
          title={`Registrar Gasto por ${formatMXN(breakdown.total)}`}
          baseDate={expDate}
          submitLabel="Registrar Gasto"
          onClose={() => setExpPayModalOpen(false)}
          onConfirm={finalizeExpense}
        />

        <InvoiceUploadModal
          open={invoiceModalOpen}
          title="Factura del Gasto"
          xmlFileName={expXml}
          pdfFileName={expPdf}
          onClose={() => setInvoiceModalOpen(false)}
          onSave={(x, p) => {
            setExpXml(x);
            setExpPdf(p);
          }}
        />

        <SupplierModal
          open={supplierModalOpen}
          onClose={() => setSupplierModalOpen(false)}
          onCreated={(s) => {
            setExpSupplierId(s.id);
            onNotify(`Proveedor "${s.name}" agregado.`);
          }}
        />
      </div>
    );
  }

  /* ================================================================== */
  /* SUB-VISTA 3: NUEVA COMPRA / BORRADOR (Páginas 43–53, 62–71)        */
  /* ================================================================== */
  if (subView === 'purchase_editor') {
    const totals = computePurSummary(purItems);
    const sup = suppliers.find((s) => s.id === purSupplierId);
    const physicalProducts = products.filter((p) => p.type === 'producto');
    const searchHits = physicalProducts.filter(
      (p) =>
        !purProdQuery.trim() ||
        p.name.toLowerCase().includes(purProdQuery.toLowerCase()) ||
        p.sku.toLowerCase().includes(purProdQuery.toLowerCase()) ||
        p.barcode.includes(purProdQuery)
    );

    const saveAsDraft = () => {
      if (purItems.length === 0) return;
      const basePayload = {
        kind: 'compra' as const,
        date: new Date(purDate).toISOString(),
        registeredBy: CURRENT_USER,
        supplierId: sup?.id,
        supplierName: sup?.name || 'Sin proveedor',
        branch: purBranch,
        status: 'borrador' as const,
        folioFiscal: purFolio.trim() || undefined,
        xmlFileName: purXml,
        pdfFileName: purPdf,
        notes: purNotes.trim() || undefined,
        items: purItems,
        ...totals,
        paidAmount: 0,
        payments: [],
      };
      if (editingDraftId) {
        updatePurchaseOrExpense(editingDraftId, basePayload, false);
        setPurDirty(false);
        onNotify('Cambios del borrador guardados. Ahora puedes presionar "Crear Compra".');
      } else {
        const created = createPurchaseOrExpense(basePayload, false);
        setEditingDraftId(created.id);
        setPurDirty(false);
        onNotify(`Compra ${created.code} guardada como borrador.`);
      }
    };

    const finalizePurchase = () => {
      if (!pendingPayChoice) return;
      const isPaid = pendingPayChoice.mode === 'paid';
      const payload = {
        kind: 'compra' as const,
        date: new Date(purDate).toISOString(),
        registeredBy: CURRENT_USER,
        supplierId: sup?.id,
        supplierName: sup?.name || 'Sin proveedor',
        branch: purBranch,
        status: isPaid ? ('pagada' as const) : ('deuda_pendiente' as const),
        dueDate: pendingPayChoice.dueDate,
        folioFiscal: purFolio.trim() || undefined,
        xmlFileName: purXml,
        pdfFileName: purPdf,
        notes: purNotes.trim() || undefined,
        items: purItems,
        ...totals,
        paidAmount: isPaid ? totals.total : 0,
        payments: isPaid
          ? [
              {
                id: `pay-${Date.now()}`,
                date: new Date(pendingPayChoice.paymentDate).toISOString(),
                amount: totals.total,
                method: pendingPayChoice.method,
                useRegisterCash: pendingPayChoice.useRegisterCash,
              },
            ]
          : [],
      };

      let finalId = editingDraftId;
      let createdCode = editingDraftId
        ? purchases.find((p) => p.id === editingDraftId)?.code ?? 'Compra'
        : 'Compra';
      if (editingDraftId) {
        updatePurchaseOrExpense(editingDraftId, payload, true);
      } else {
        const created = createPurchaseOrExpense(payload, true);
        finalId = created.id;
        createdCode = created.code;
      }

      if (isPaid && pendingPayChoice.useRegisterCash) {
        addCashMovement(
          'retiro',
          totals.total,
          `Compra ${createdCode} (${payload.supplierName})`,
          purBranch,
          {
            category: 'compra',
            method: pendingPayChoice.method,
            register: getBranchRegister(purBranch),
            user: currentUserName,
          }
        );
      }

      setConfirmCreatePurchaseOpen(false);
      setPendingPayChoice(null);
      setSelectedId(finalId);
      setSubView('detail');
      onNotify(
        `¡Compra confirmada! Se sumó el stock comprado a ${purBranch}${isPaid && pendingPayChoice.useRegisterCash ? ' y se registró el retiro en caja' : ''}.`
      );
    };

    const handleBack = () => {
      if (purDirty) setUnsavedConfirmOpen(true);
      else setSubView('list');
    };

    return (
      <div className="space-y-4 pb-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">
              {editingDraftId ? `Compra ${purchases.find((p) => p.id === editingDraftId)?.code ?? ''}` : 'Nueva Compra a Proveedor'}
            </h2>
            {editingDraftId && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">Borrador</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            <div className="premium-card rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-carbon-950">Productos</h3>
                <button
                  type="button"
                  onClick={() => setQuickCreateProductOpen(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Crear Producto
                </button>
              </div>

              <ProductSearchDropdown
                value={purProdQuery}
                onChange={setPurProdQuery}
                items={searchHits}
                maxItems={6}
                onSelect={(p) => {
                  setItemModalEditingLine(null);
                  setItemModalProduct(p);
                }}
                renderRight={(p) => (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold tabular-nums shrink-0">
                    {getProductTotalStock(p)} unidades
                  </span>
                )}
              />

              {/* Lista de ítems agregados */}
              {purItems.length > 0 && (
                <div className="border border-carbon-200/80 rounded-xl divide-y divide-carbon-100">
                  {purItems.map((it) => {
                    const prod = products.find((p) => p.id === it.productId);
                    const lt = computePurchaseLineTotals(it);
                    return (
                      <div key={it.id} className="px-3.5 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {prod && <ProductAvatar product={prod} size="sm" />}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-carbon-950 truncate">{it.productName}</p>
                            <p className="text-[11px] text-carbon-500 tabular-nums">
                              {formatMXN(lt.unitBase)} / {it.unit}
                            </p>
                          </div>
                        </div>

                        <input
                          type="number"
                          min={1}
                          value={it.quantity}
                          onChange={(e) => {
                            const q = Math.max(1, Number(e.target.value) || 1);
                            setPurItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, quantity: q } : x)));
                            setPurDirty(true);
                          }}
                          className="w-16 rounded-lg border border-carbon-200 px-2 py-1 text-xs font-bold text-center tabular-nums"
                        />

                        <span className="text-xs font-extrabold text-carbon-950 tabular-nums w-20 text-right">
                          {formatMXN(lt.subtotal)}
                        </span>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setLineMenuId(lineMenuId === it.id ? null : it.id)}
                            className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-950 hover:bg-carbon-100 cursor-pointer"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                          {lineMenuId === it.id && (
                            <>
                              <div className="fixed inset-0 z-20" onClick={() => setLineMenuId(null)} />
                              <div className="absolute right-0 mt-1 w-40 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 space-y-0.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLineMenuId(null);
                                    if (prod) {
                                      setItemModalEditingLine(it);
                                      setItemModalProduct(prod);
                                    }
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-carbon-50 font-semibold text-carbon-800 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" /> Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLineMenuId(null);
                                    if (prod) setQuickViewProduct(prod);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-carbon-50 font-semibold text-carbon-800 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" /> Ver Detalles
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLineMenuId(null);
                                    setPurItems((prev) => prev.filter((x) => x.id !== it.id));
                                    setPurDirty(true);
                                  }}
                                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-50 font-semibold text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Remover
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Totales */}
              <div className="border-t border-carbon-100 pt-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-carbon-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums font-semibold">{formatMXN(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-carbon-600">
                  <span>Descuento</span>
                  <span className="tabular-nums font-semibold">-{formatMXN(totals.discountTotal)}</span>
                </div>
                {totals.ivaTotal > 0 && (
                  <div className="flex justify-between text-carbon-600">
                    <span>IVA</span>
                    <span className="tabular-nums font-semibold">{formatMXN(totals.ivaTotal)}</span>
                  </div>
                )}
                {totals.iepsTotal > 0 && (
                  <div className="flex justify-between text-carbon-600">
                    <span>IEPS</span>
                    <span className="tabular-nums font-semibold">{formatMXN(totals.iepsTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-extrabold text-carbon-950 pt-2 border-t border-carbon-100">
                  <span>Total a pagar</span>
                  <span className="tabular-nums">{formatMXN(totals.total)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Panel lateral derecho */}
          <div className="premium-card rounded-2xl p-5 space-y-4 h-fit">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-carbon-800">Proveedor</label>
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(true)}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  + Crear nuevo proveedor
                </button>
              </div>
              <select
                value={purSupplierId}
                onChange={(e) => {
                  setPurSupplierId(e.target.value);
                  setPurDirty(true);
                }}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="">Elegir Proveedor</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Destino</label>
              <select
                value={purBranch}
                onChange={(e) => {
                  setPurBranch(e.target.value as BranchName);
                  setPurDirty(true);
                }}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                {branchList.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Fecha de Compra</label>
              <input
                type="date"
                value={purDate}
                onChange={(e) => {
                  setPurDate(e.target.value);
                  setPurDirty(true);
                }}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="border-t border-carbon-100 pt-3">
              <p className="text-xs font-bold text-carbon-800">Factura de Compra</p>
              <p className="text-[11px] text-carbon-500 mt-0.5">
                {purXml ? `XML Adjunto (${purXml})` : 'XML Pendiente'} · {purPdf ? 'PDF Adjunto' : 'PDF Pendiente'}
              </p>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className="mt-1 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                Cargar Factura
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Folio</label>
              <input
                type="text"
                value={purFolio}
                onChange={(e) => {
                  setPurFolio(e.target.value);
                  setPurDirty(true);
                }}
                placeholder="Ingresar Folio Fiscal"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-carbon-800 mb-1">Notas</label>
              <textarea
                rows={2}
                value={purNotes}
                onChange={(e) => {
                  setPurNotes(e.target.value);
                  setPurDirty(true);
                }}
                placeholder="No hay ninguna nota"
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Barra inferior */}
        <div className="sticky bottom-3 z-20 rounded-2xl carbon-surface ring-1 ring-white/10 px-4 py-3 flex flex-wrap items-center justify-end gap-2 shadow-xl">
          <button
            type="button"
            onClick={handleBack}
            className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={purItems.length === 0}
            onClick={saveAsDraft}
            className="px-4 py-2 rounded-xl bg-white/15 text-white text-xs font-semibold hover:bg-white/20 disabled:opacity-40 cursor-pointer"
          >
            {editingDraftId && purDirty ? 'Guardar Cambios' : 'Guardar como borrador'}
          </button>
          <button
            type="button"
            disabled={purItems.length === 0}
            onClick={() => setPurPayModalOpen(true)}
            className="px-5 py-2 rounded-xl bg-emerald-500 text-carbon-950 text-xs font-bold hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
          >
            Crear Compra
          </button>
        </div>

        <PurchaseItemModal
          key={`${itemModalProduct?.id}-${itemModalEditingLine?.id ?? 'new'}`}
          open={Boolean(itemModalProduct)}
          product={itemModalProduct}
          initialLine={itemModalEditingLine}
          onClose={() => {
            setItemModalProduct(null);
            setItemModalEditingLine(null);
          }}
          onSave={(line) => {
            setPurItems((prev) => {
              const exists = prev.some((x) => x.id === line.id);
              return exists ? prev.map((x) => (x.id === line.id ? line : x)) : [...prev, line];
            });
            setPurDirty(true);
          }}
        />

        <PaymentChoiceModal
          open={purPayModalOpen}
          title={`Registrar Compra por ${formatMXN(totals.total)}`}
          baseDate={purDate}
          submitLabel="Registrar Compra"
          onClose={() => setPurPayModalOpen(false)}
          onConfirm={(choice) => {
            setPendingPayChoice(choice);
            setPurPayModalOpen(false);
            setConfirmCreatePurchaseOpen(true);
          }}
        />

        <ConfirmModal
          open={confirmCreatePurchaseOpen}
          onClose={() => setConfirmCreatePurchaseOpen(false)}
          title="¿Deseas Crear esta Compra?"
          message={`Al confirmar se sumará el stock comprado a tu inventario en ${purBranch}.`}
          confirmLabel="Confirmar"
          tone="emerald"
          onConfirm={finalizePurchase}
        />

        <ConfirmModal
          open={unsavedConfirmOpen}
          onClose={() => setUnsavedConfirmOpen(false)}
          title="Tienes cambios sin guardar"
          message="Al salir de esta sección se perderán todos los cambios no guardados."
          confirmLabel="Salir sin Guardar"
          cancelLabel="Continuar Editando"
          tone="danger"
          onConfirm={() => {
            setPurDirty(false);
            setSubView('list');
          }}
        />

        <InvoiceUploadModal
          open={invoiceModalOpen}
          title="Factura de Compra"
          xmlFileName={purXml}
          pdfFileName={purPdf}
          onClose={() => setInvoiceModalOpen(false)}
          onSave={(x, p) => {
            setPurXml(x);
            setPurPdf(p);
            setPurDirty(true);
          }}
        />

        <QuickCreateProductModal
          open={quickCreateProductOpen}
          onClose={() => setQuickCreateProductOpen(false)}
          onCreated={(p) => {
            setItemModalEditingLine(null);
            setItemModalProduct(p);
          }}
        />

        <QuickProductDetailModal
          product={quickViewProduct}
          onClose={() => setQuickViewProduct(null)}
          onGoToProduct={onGoToProduct}
        />

        <SupplierModal
          open={supplierModalOpen}
          onClose={() => setSupplierModalOpen(false)}
          onCreated={(s) => {
            setPurSupplierId(s.id);
            setPurDirty(true);
          }}
        />
      </div>
    );
  }

  /* ================================================================== */
  /* SUB-VISTA 4: DETALLE DE COMPRA / GASTO (Páginas 42, 54–57, 72)     */
  /* ================================================================== */
  if (subView === 'detail' && selectedRecord) {
    const debt = round2(Math.max(0, selectedRecord.total - selectedRecord.paidAmount));
    const isCompra = selectedRecord.kind === 'compra';

    const handleWhatsApp = () => {
      const text = encodeURIComponent(
        `PuntualPOS · ${isCompra ? 'Compra' : 'Gasto'} ${selectedRecord.code}\nProveedor: ${selectedRecord.supplierName}\nSucursal: ${selectedRecord.branch}\nTotal: ${formatMXN(selectedRecord.total)}\nEstado: ${selectedRecord.status.replace('_', ' ')}`
      );
      window.open(`https://wa.me/?text=${text}`, '_blank');
    };

    const handlePrintPdf = () => {
      const rows = isCompra
        ? selectedRecord.items
            .map((it) => {
              const lt = computePurchaseLineTotals(it);
              return `<tr><td>${it.productName}</td><td class="num">${it.quantity} ${it.unit}</td><td class="num">${formatMXN(lt.subtotal)}</td></tr>`;
            })
            .join('')
        : `<tr><td>${selectedRecord.concept || 'Gasto'}</td><td class="num">1</td><td class="num">${formatMXN(selectedRecord.subtotal)}</td></tr>`;

      openPrintableDocument(
        `${isCompra ? 'Compra' : 'Gasto'} ${selectedRecord.code}`,
        `<p><strong>Proveedor:</strong> ${selectedRecord.supplierName} · <strong>Sucursal:</strong> ${selectedRecord.branch}</p>
         <p class="muted">Fecha: ${formatShortDate(selectedRecord.date)} · Folio: ${selectedRecord.folioFiscal || 'N/A'}</p>
         <table><thead><tr><th>Concepto / Producto</th><th class="num">Cantidad</th><th class="num">Subtotal</th></tr></thead><tbody>${rows}</tbody></table>
         <div class="totals">
           <div><span>Subtotal</span><span>${formatMXN(selectedRecord.subtotal)}</span></div>
           ${selectedRecord.ivaTotal > 0 ? `<div><span>IVA</span><span>${formatMXN(selectedRecord.ivaTotal)}</span></div>` : ''}
           ${selectedRecord.iepsTotal > 0 ? `<div><span>IEPS</span><span>${formatMXN(selectedRecord.iepsTotal)}</span></div>` : ''}
           <div class="grand"><span>Total</span><span>${formatMXN(selectedRecord.total)}</span></div>
         </div>`
      );
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="h-9 w-9 rounded-xl bg-white border border-carbon-200 flex items-center justify-center text-carbon-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">
              {isCompra ? 'Compra' : 'Gasto'} {selectedRecord.code}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setDetailMoreOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Más Acciones <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {detailMoreOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setDetailMoreOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-48 z-30 rounded-xl bg-white shadow-xl ring-1 ring-carbon-950/10 p-1 space-y-0.5 text-xs">
                    {isCompra && selectedRecord.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setDetailMoreOpen(false);
                          setLabelsFromPurchaseOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-carbon-50 font-semibold text-carbon-800 cursor-pointer"
                      >
                        <Barcode className="h-3.5 w-3.5" /> Crear Etiquetas
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDetailMoreOpen(false);
                        setDeleteDetailConfirm(true);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-rose-50 font-semibold text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar {isCompra ? 'Compra' : 'Gasto'}
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleWhatsApp}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-emerald-700 hover:bg-emerald-50 cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Enviar por WhatsApp
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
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
                    <th className="text-left px-5 py-3 font-semibold">{isCompra ? 'Producto' : 'Concepto'}</th>
                    {isCompra && <th className="text-right px-4 py-3 font-semibold">Cantidad</th>}
                    <th className="text-right px-5 py-3 font-semibold">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {isCompra ? (
                    selectedRecord.items.map((it) => {
                      const prod = products.find((p) => p.id === it.productId);
                      const lt = computePurchaseLineTotals(it);
                      return (
                        <tr key={it.id}>
                          <td className="px-5 py-3 flex items-center gap-3">
                            {prod && <ProductAvatar product={prod} size="sm" />}
                            <div>
                              <p className="font-bold text-carbon-950">{it.productName}</p>
                              <p className="text-[11px] text-carbon-500 tabular-nums">{formatMXN(lt.unitBase)}</p>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">{it.quantity}</td>
                          <td className="px-5 py-3 text-right font-bold tabular-nums">{formatMXN(lt.subtotal)}</td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td className="px-5 py-3.5 flex items-center gap-3 font-bold text-carbon-950">
                        <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
                          <DollarSign className="h-4 w-4" />
                        </span>
                        {selectedRecord.concept}
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold tabular-nums">
                        {formatMXN(selectedRecord.subtotal)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="p-5 bg-carbon-50/70 border-t border-carbon-100 space-y-1.5 text-xs">
                <div className="flex justify-between text-carbon-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums font-semibold">{formatMXN(selectedRecord.subtotal)}</span>
                </div>
                {selectedRecord.discountTotal > 0 && (
                  <div className="flex justify-between text-carbon-600">
                    <span>Descuento</span>
                    <span className="tabular-nums font-semibold">-{formatMXN(selectedRecord.discountTotal)}</span>
                  </div>
                )}
                {selectedRecord.ivaTotal > 0 && (
                  <div className="flex justify-between text-carbon-600">
                    <span>IVA</span>
                    <span className="tabular-nums font-semibold">{formatMXN(selectedRecord.ivaTotal)}</span>
                  </div>
                )}
                {selectedRecord.iepsTotal > 0 && (
                  <div className="flex justify-between text-carbon-600">
                    <span>IEPS</span>
                    <span className="tabular-nums font-semibold">{formatMXN(selectedRecord.iepsTotal)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-extrabold text-carbon-950 pt-2 border-t border-carbon-200/60">
                  <span>Total a pagar</span>
                  <span className="tabular-nums">{formatMXN(selectedRecord.total)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Panel derecho de Estado y Metadatos */}
          <div className="space-y-4">
            <div className="premium-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-carbon-900">Estado</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    selectedRecord.status === 'pagada'
                      ? 'bg-emerald-50 text-emerald-700'
                      : selectedRecord.status === 'deuda_pendiente'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {selectedRecord.status === 'pagada'
                    ? isCompra
                      ? 'Pagada'
                      : 'Pagado'
                    : selectedRecord.status === 'deuda_pendiente'
                      ? 'Deuda Pendiente'
                      : 'Borrador'}
                </span>
              </div>

              <div className="space-y-1.5 text-xs pt-1">
                <div className="flex justify-between">
                  <span className="text-carbon-500">Total</span>
                  <span className="font-bold text-carbon-950 tabular-nums">{formatMXN(selectedRecord.total)}</span>
                </div>
                {debt > 0 && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-carbon-500">Abonado</span>
                      <span className="font-semibold text-emerald-700 tabular-nums">
                        {formatMXN(selectedRecord.paidAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-bold text-rose-600">Deuda</span>
                      <span className="font-extrabold text-rose-600 tabular-nums">{formatMXN(debt)}</span>
                    </div>
                    {selectedRecord.dueDate && (
                      <p className="text-[11px] text-carbon-500 pt-1 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5" /> {daysUntil(selectedRecord.dueDate)}
                      </p>
                    )}
                  </>
                )}
              </div>

              {debt > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setNewPayAmount(String(debt));
                    setAddPaymentOpen(true);
                  }}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  Registrar Pago
                </button>
              )}

              <button
                type="button"
                onClick={() => setPaymentHistoryOpen(true)}
                className="w-full py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
              >
                Historial de Pagos ({selectedRecord.payments.length})
              </button>
            </div>

            <div className="premium-card rounded-2xl p-5 divide-y divide-carbon-100 text-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-carbon-900">Proveedor</p>
                  <p className="text-carbon-600 mt-0.5">{selectedRecord.supplierName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditSupplierVal(selectedRecord.supplierName);
                    setEditSupplierOpen(true);
                  }}
                  className="p-1 text-carbon-400 hover:text-carbon-900 cursor-pointer"
                  title="Editar proveedor"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="pt-3">
                <p className="font-bold text-carbon-900">{isCompra ? 'Destino' : 'Sucursal'}</p>
                <p className="text-carbon-600 mt-0.5">{selectedRecord.branch}</p>
              </div>
              <div className="pt-3">
                <p className="font-bold text-carbon-900">Fecha</p>
                <p className="text-carbon-600 mt-0.5">{formatShortDate(selectedRecord.date)}</p>
              </div>
              <div className="pt-3">
                <p className="font-bold text-carbon-900">Factura</p>
                <p className="text-carbon-500 mt-0.5">
                  {selectedRecord.xmlFileName ? `XML: ${selectedRecord.xmlFileName}` : 'XML Pendiente'}
                  {selectedRecord.pdfFileName ? ` · PDF: ${selectedRecord.pdfFileName}` : ''}
                </p>
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(true)}
                  className="mt-1 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Cargar Factura
                </button>
              </div>
              {selectedRecord.folioFiscal && (
                <div className="pt-3">
                  <p className="font-bold text-carbon-900">Folio</p>
                  <p className="text-carbon-600 font-mono text-[11px] break-all mt-0.5">{selectedRecord.folioFiscal}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modals de Detalle */}
        <ResponsiveModal
          open={paymentHistoryOpen}
          onClose={() => setPaymentHistoryOpen(false)}
          title="Detalle de Pagos"
          maxWidth="max-w-md"
        >
          {selectedRecord.payments.length === 0 ? (
            <p className="text-xs text-carbon-500 text-center py-6">Aún no se han registrado pagos.</p>
          ) : (
            <div className="divide-y divide-carbon-100">
              {selectedRecord.payments.map((pay) => (
                <div key={pay.id} className="py-3 flex items-center gap-3">
                  <span className="h-9 w-9 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <Wallet className="h-4 w-4" />
                  </span>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-carbon-950">Pago de {formatMXN(pay.amount)}</p>
                    <p className="text-[11px] text-carbon-500">
                      {formatShortDate(pay.date)} · {pay.method}
                      {pay.useRegisterCash ? ' (Caja)' : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ResponsiveModal>

        <ResponsiveModal
          open={addPaymentOpen}
          onClose={() => setAddPaymentOpen(false)}
          title="Registrar Pago / Abono"
          subtitle={`Deuda pendiente: ${formatMXN(debt)}`}
          maxWidth="max-w-sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setAddPaymentOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const amt = Math.min(debt, Math.max(0.01, Number(newPayAmount) || 0));
                  const usesCash = newPayMethod === 'Efectivo';
                  addPaymentToPurchase(selectedRecord.id, {
                    date: new Date().toISOString(),
                    amount: amt,
                    method: newPayMethod,
                    useRegisterCash: usesCash,
                  });
                  if (usesCash) {
                    addCashMovement(
                      'retiro',
                      amt,
                      `Pago ${selectedRecord.kind === 'gasto' ? 'Gasto' : 'Compra'} ${selectedRecord.code}`,
                      selectedRecord.branch,
                      {
                        category: selectedRecord.kind,
                        method: newPayMethod,
                        register: getBranchRegister(selectedRecord.branch),
                        user: currentUserName,
                      }
                    );
                  }
                  setAddPaymentOpen(false);
                  onNotify(`Pago de ${formatMXN(amt)} registrado en ${selectedRecord.code}.`);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                Confirmar Pago
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Monto a abonar</label>
              <input
                type="number"
                min={0.01}
                max={debt}
                step="0.01"
                value={newPayAmount}
                onChange={(e) => setNewPayAmount(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1">Método de pago</label>
              <select
                value={newPayMethod}
                onChange={(e) => setNewPayMethod(e.target.value as PaymentRecord['method'])}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Tarjeta">Tarjeta</option>
                <option value="Otro">Otro</option>
              </select>
            </div>
          </div>
        </ResponsiveModal>

        <ResponsiveModal
          open={editSupplierOpen}
          onClose={() => setEditSupplierOpen(false)}
          title="Editar Proveedor"
          maxWidth="max-w-sm"
          footer={
            <>
              <button
                type="button"
                onClick={() => setEditSupplierOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const supMatch = suppliers.find((s) => s.name === editSupplierVal);
                  updatePurchaseOrExpense(selectedRecord.id, {
                    supplierName: editSupplierVal.trim() || selectedRecord.supplierName,
                    supplierId: supMatch?.id,
                  });
                  setEditSupplierOpen(false);
                  onNotify('Proveedor actualizado.');
                }}
                className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
              >
                Guardar
              </button>
            </>
          }
        >
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-carbon-700">Proveedor</label>
              <button
                type="button"
                onClick={() => {
                  setEditSupplierOpen(false);
                  setSupplierModalOpen(true);
                }}
                className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
              >
                + Crear nuevo proveedor
              </button>
            </div>
            <select
              value={editSupplierVal}
              onChange={(e) => setEditSupplierVal(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3 py-2 text-sm"
            >
              {!suppliers.some((s) => s.name === editSupplierVal) && editSupplierVal && (
                <option value={editSupplierVal}>{editSupplierVal}</option>
              )}
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </ResponsiveModal>

        <SupplierModal
          open={supplierModalOpen}
          onClose={() => setSupplierModalOpen(false)}
          onCreated={(s) => {
            updatePurchaseOrExpense(selectedRecord.id, {
              supplierName: s.name,
              supplierId: s.id,
            });
            onNotify(`Proveedor "${s.name}" creado y asignado a ${selectedRecord.code}.`);
          }}
        />

        <InvoiceUploadModal
          open={invoiceModalOpen}
          title={isCompra ? 'Factura de Compra' : 'Factura del Gasto'}
          xmlFileName={selectedRecord.xmlFileName}
          pdfFileName={selectedRecord.pdfFileName}
          onClose={() => setInvoiceModalOpen(false)}
          onSave={(x, p) => {
            updatePurchaseOrExpense(selectedRecord.id, { xmlFileName: x, pdfFileName: p });
            onNotify('Archivos de factura actualizados.');
          }}
        />

        <ConfirmModal
          open={deleteDetailConfirm}
          onClose={() => setDeleteDetailConfirm(false)}
          title={`¿Eliminar ${isCompra ? 'Compra' : 'Gasto'} ${selectedRecord.code}?`}
          message={
            isCompra && selectedRecord.status !== 'borrador'
              ? 'Al eliminar esta compra se descontará del inventario el stock que había ingresado.'
              : 'Esta acción eliminará el registro permanentemente.'
          }
          confirmLabel="Eliminar"
          tone="danger"
          onConfirm={() => {
            deletePurchaseOrExpense(selectedRecord.id);
            setSelectedId(null);
            setSubView('list');
            onNotify(`${selectedRecord.code} eliminado.`);
          }}
        />

        <LabelPrintWizardModal
          open={labelsFromPurchaseOpen}
          onClose={() => setLabelsFromPurchaseOpen(false)}
          allProducts={products}
          selectedIds={selectedRecord.items.map((i) => i.productId)}
          filteredProducts={products}
          preselectedOnly
        />
      </div>
    );
  }

  /* ================================================================== */
  /* VISTA PRINCIPAL: COMPRAS Y GASTOS + PROVEEDORES                    */
  /* ================================================================== */
  const filteredSuppliers = suppliers.filter(
    (s) =>
      !supplierQuery.trim() ||
      s.name.toLowerCase().includes(supplierQuery.toLowerCase()) ||
      s.contactName.toLowerCase().includes(supplierQuery.toLowerCase()) ||
      s.phone.includes(supplierQuery)
  );

  return (
    <div className="space-y-5">
      {/* Header + Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">
            {tab === 'compras' ? 'Compras y Gastos' : 'Proveedores'}
          </h1>
          <p className="text-xs text-carbon-500">
            {tab === 'compras'
              ? 'Registra compras para actualizar stock, importa facturas XML y controla tus egresos.'
              : 'Registra tus proveedores y mantén tus compras organizadas.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('compras')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === 'compras'
                ? 'bg-carbon-950 text-white'
                : 'bg-white border border-carbon-200 text-carbon-600 hover:text-carbon-950'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" /> Compras y Gastos
          </button>
          <button
            type="button"
            onClick={() => setTab('proveedores')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              tab === 'proveedores'
                ? 'bg-carbon-950 text-white'
                : 'bg-white border border-carbon-200 text-carbon-600 hover:text-carbon-950'
            }`}
          >
            <Truck className="h-3.5 w-3.5" /> Proveedores ({suppliers.length})
          </button>
        </div>
      </div>

      {/* ---- TAB: COMPRAS Y GASTOS ---- */}
      {tab === 'compras' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  `puntualpos-compras-gastos-${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Código', 'Fecha', 'Tipo', 'Registrado Por', 'Proveedor', 'Sucursal', 'Estado', 'Total', 'Deuda'],
                  filteredPurchases.map((r) => [
                    r.code,
                    formatShortDate(r.date),
                    r.kind,
                    r.registeredBy,
                    r.supplierName,
                    r.branch,
                    r.status,
                    r.total,
                    round2(Math.max(0, r.total - r.paidAmount)),
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-carbon-200 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Exportar
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNewMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Nueva Compra o Gasto
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {newMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setNewMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 z-30 rounded-2xl bg-white shadow-2xl ring-1 ring-carbon-950/10 p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        startNewExpense();
                      }}
                      className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                        <DollarSign className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-xs font-bold text-carbon-950">Nuevo Gasto</span>
                        <span className="block text-[11px] text-carbon-500">Registra gastos que no modifican tu stock</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        startNewPurchase();
                      }}
                      className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                        <ShoppingBag className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-xs font-bold text-carbon-950">Nueva Compra</span>
                        <span className="block text-[11px] text-carbon-500">
                          Registra tus compras para actualizar el stock de tus productos
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setXmlModalOpen(true);
                      }}
                      className="w-full flex items-start gap-3 p-3 rounded-xl hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <span className="h-8 w-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                        <FileCode2 className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-xs font-bold text-carbon-950">Nueva Compra desde Factura XML</span>
                        <span className="block text-[11px] text-carbon-500">
                          Importa la factura de tu proveedor para cargar tu compra automáticamente
                        </span>
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Barra de búsqueda y filtros */}
          <div className="premium-card rounded-2xl p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar por número de compra, proveedor, concepto o productos…"
                className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  activeFiltersCount > 0
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                    : 'border-carbon-200 bg-white text-carbon-700'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filtrar {activeFiltersCount > 0 && `(${activeFiltersCount})`}
              </button>
              <div className="relative flex items-center">
                <Building2 className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value as 'all' | BranchName)}
                  className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold text-carbon-700"
                >
                  <option value="all">Todas las Sucursales</option>
                  {branchList.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div className="relative flex items-center">
                <ArrowUpDown className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as typeof sort)}
                  className="rounded-xl border border-carbon-200 bg-white pl-8 pr-6 py-2 text-xs font-semibold text-carbon-700"
                >
                  <option value="recent">Más recientes</option>
                  <option value="oldest">Más antiguas</option>
                  <option value="total_desc">Mayor importe</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tabla + Mobile Cards */}
          <div className="premium-card rounded-2xl overflow-hidden">
            {filteredPurchases.length === 0 ? (
              <div className="py-14 text-center space-y-2">
                <FileText className="h-8 w-8 text-carbon-300 mx-auto" />
                <p className="text-sm font-bold text-carbon-800">Carga tu primer compra o gasto</p>
                <p className="text-xs text-carbon-500">
                  Registra tus compras para actualizar stock o tus gastos para llevar control de egresos.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                      <tr>
                        <th className="text-left px-4 py-3 font-semibold">Compra</th>
                        <th className="text-left px-4 py-3 font-semibold">Fecha</th>
                        <th className="text-left px-4 py-3 font-semibold">Tipo</th>
                        <th className="text-left px-4 py-3 font-semibold">Registrado Por</th>
                        <th className="text-left px-4 py-3 font-semibold">Proveedor</th>
                        <th className="text-left px-4 py-3 font-semibold">Estado</th>
                        <th className="text-right px-4 py-3 font-semibold">Total</th>
                        <th className="text-right px-5 py-3 font-semibold">Deuda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-carbon-100">
                      {filteredPurchases.map((r) => {
                        const debt = round2(Math.max(0, r.total - r.paidAmount));
                        return (
                          <tr
                            key={r.id}
                            onClick={() => {
                              if (r.status === 'borrador' && r.kind === 'compra') {
                                openDraftInEditor(r);
                              } else {
                                setSelectedId(r.id);
                                setSubView('detail');
                              }
                            }}
                            className="hover:bg-carbon-50 cursor-pointer"
                          >
                            <td className="px-4 py-3 font-bold text-emerald-700">{r.code}</td>
                            <td className="px-4 py-3 text-carbon-600">{formatShortDate(r.date)}</td>
                            <td className="px-4 py-3 capitalize font-medium text-carbon-800">{r.kind}</td>
                            <td className="px-4 py-3 text-carbon-600">{r.registeredBy}</td>
                            <td className="px-4 py-3 font-semibold text-sky-700">{r.supplierName}</td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                  r.status === 'pagada'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : r.status === 'deuda_pendiente'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {r.status === 'pagada'
                                  ? r.kind === 'compra'
                                    ? 'Pagada'
                                    : 'Pagado'
                                  : r.status === 'deuda_pendiente'
                                    ? 'Deuda Pendiente'
                                    : 'Borrador'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-extrabold tabular-nums text-carbon-950">
                              {formatMXN(r.total)}
                            </td>
                            <td className="px-5 py-3 text-right font-bold tabular-nums text-rose-600">
                              {debt > 0 ? formatMXN(debt) : ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-carbon-100">
                  {filteredPurchases.map((r) => {
                    const debt = round2(Math.max(0, r.total - r.paidAmount));
                    return (
                      <div
                        key={r.id}
                        onClick={() => {
                          if (r.status === 'borrador' && r.kind === 'compra') openDraftInEditor(r);
                          else {
                            setSelectedId(r.id);
                            setSubView('detail');
                          }
                        }}
                        className="p-4 flex items-center justify-between gap-3 active:bg-carbon-50 cursor-pointer"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-emerald-700">{r.code}</span>
                            <span className="text-xs font-bold text-carbon-950">{r.supplierName}</span>
                          </div>
                          <p className="text-[11px] text-carbon-500 mt-0.5">
                            {r.kind === 'gasto' ? r.concept : `${r.items.length} producto(s)`} · {formatShortDate(r.date)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-extrabold text-carbon-950 tabular-nums">{formatMXN(r.total)}</p>
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status === 'pagada'
                                ? 'bg-emerald-50 text-emerald-700'
                                : r.status === 'deuda_pendiente'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {debt > 0 ? `Deuda ${formatMXN(debt)}` : r.status === 'borrador' ? 'Borrador' : 'Pagado'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---- TAB: PROVEEDORES (Páginas 73–75) ---- */}
      {tab === 'proveedores' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={supplierQuery}
                onChange={(e) => setSupplierQuery(e.target.value)}
                placeholder="Filtrar proveedores…"
                className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setSupplierModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer self-start sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar Proveedor
            </button>
          </div>

          <div className="premium-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-carbon-50 text-carbon-500 border-b border-carbon-100">
                  <tr>
                    <th className="text-left px-4 py-3 font-semibold">Nombre</th>
                    <th className="text-left px-4 py-3 font-semibold">Nombre representante</th>
                    <th className="text-left px-4 py-3 font-semibold">Teléfono</th>
                    <th className="text-right px-4 py-3 font-semibold">Compras</th>
                    <th className="text-right px-4 py-3 font-semibold">Por Pagar</th>
                    <th className="text-left px-4 py-3 font-semibold">Última compra</th>
                    <th className="text-right px-5 py-3 font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-carbon-100">
                  {filteredSuppliers.map((s) => {
                    const supPurchases = purchases.filter((p) => p.supplierId === s.id || p.supplierName === s.name);
                    const supDebt = round2(
                      supPurchases.reduce((acc, p) => acc + Math.max(0, p.total - p.paidAmount), 0)
                    );
                    const last = supPurchases[0];
                    return (
                      <tr key={s.id} className="hover:bg-carbon-50/70">
                        <td className="px-4 py-3 font-bold text-emerald-700">{s.name}</td>
                        <td className="px-4 py-3 text-carbon-700">{s.contactName}</td>
                        <td className="px-4 py-3 font-mono text-carbon-600">{s.phone || '—'}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-carbon-950">
                          {supPurchases.length}
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {supDebt > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">{formatMXN(supDebt)}</span>
                          ) : (
                            <span className="text-emerald-700">Al corriente</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-carbon-500">{last ? formatShortDate(last.date) : 'Nunca'}</td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => startNewPurchase(s.id)}
                            className="text-xs font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                          >
                            Realizar compra
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Filter Drawer Compras (Página 58) */}
      <FilterDrawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        activeCount={activeFiltersCount}
        onClear={() => setFilters({ supplierId: '', productId: '', kind: '', status: '' })}
      >
        <div className="bg-white rounded-2xl p-4 space-y-3 border border-carbon-950/[0.06]">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1">Proveedor</label>
            <select
              value={filters.supplierId}
              onChange={(e) => setFilters((f) => ({ ...f, supplierId: e.target.value }))}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-xs"
            >
              <option value="">Todos los Proveedores</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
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
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <p className="text-xs font-bold text-carbon-900">Tipo</p>
          <div className="flex gap-2">
            {(['compra', 'gasto'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, kind: f.kind === k ? '' : k }))}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border capitalize cursor-pointer ${
                  filters.kind === k ? 'bg-carbon-950 text-white border-carbon-950' : 'bg-white text-carbon-700 border-carbon-200'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 space-y-2 border border-carbon-950/[0.06]">
          <p className="text-xs font-bold text-carbon-900">Estado</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { v: 'borrador', l: 'Borrador' },
                { v: 'pagada', l: 'Pagadas' },
                { v: 'deuda_pendiente', l: 'Deuda Pendiente' },
              ] as const
            ).map((st) => (
              <button
                key={st.v}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, status: f.status === st.v ? '' : st.v }))}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                  filters.status === st.v
                    ? 'bg-carbon-950 text-white border-carbon-950'
                    : 'bg-white text-carbon-700 border-carbon-200'
                }`}
              >
                {st.l}
              </button>
            ))}
          </div>
        </div>
      </FilterDrawer>

      {/* Modal Importar Factura XML (Página 59) */}
      <ResponsiveModal
        open={xmlModalOpen}
        onClose={() => setXmlModalOpen(false)}
        title="Importar Factura de Compra en XML"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 p-8 rounded-2xl border-2 border-dashed border-carbon-200 hover:border-emerald-400 bg-carbon-50/50 cursor-pointer transition">
            <FileCode2 className="h-8 w-8 text-emerald-600" />
            <span className="text-sm font-bold text-emerald-700">Seleccionar Archivo XML</span>
            <span className="text-xs text-carbon-500">CFDI 3.3 o 4.0 de tu proveedor</span>
            <input
              type="file"
              accept=".xml"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => handleLoadXml(parseCfdiXml(String(reader.result || ''), f.name));
                reader.readAsText(f);
              }}
              className="hidden"
            />
          </label>

          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200/70 text-xs text-sky-900">
            Para identificar los productos automáticamente te recomendamos que el identificador de cada producto en la
            factura coincida con el <strong>SKU</strong> o el <strong>código de barras</strong> que tienes cargado.
            Igualmente, podrás identificarlos manualmente en el paso siguiente.
          </div>

          <button
            type="button"
            onClick={handleSampleXml}
            className="w-full py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            Probar con Factura CFDI XML de ejemplo →
          </button>
        </div>
      </ResponsiveModal>

      <SupplierModal
        open={supplierModalOpen}
        onClose={() => setSupplierModalOpen(false)}
        onCreated={(s) => onNotify(`Proveedor "${s.name}" agregado correctamente.`)}
      />
    </div>
  );
}
