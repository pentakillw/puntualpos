import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRightLeft,
  Banknote,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  MapPin,
  MessageCircle,
  Printer,
  Shuffle,
  Store,
  Truck,
  UserCheck,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type { PosCustomer, PosTicketTab } from '../../data/posData';
import { SAT_TAX_REGIMES, useBusiness, type SaleDeliveryStatus, type SalePaymentStatus } from '../../data/businessStore';
import { openPrintableDocument, openThermalTicketDocument } from '../../data/inventoryStore';
import { buildConfiguredTicketHtml, usePreferences } from '../../data/preferencesStore';

type PaymentMethod = 'efectivo' | 'debito' | 'credito' | 'transferencia' | 'fiado' | 'mixto' | 'custom';
type OrderPaymentMode = 'contra_entrega' | 'asignar_deuda' | 'cobrar_ahora';

export interface PosCompletedSaleSummary {
  methodLabel: string;
  paid: number;
  change: number;
  folio: string;
  wantsInvoice: boolean;
  isOrder: boolean;
  paymentStatus: SalePaymentStatus;
  deliveryStatus: SaleDeliveryStatus;
  deliveryMethod?: 'envio' | 'retiro';
  deliveryAddress?: string;
  dueDate?: string;
  splitPayments?: { method: string; amount: number }[];
}

interface PosCheckoutModalProps {
  tab: PosTicketTab;
  subtotal: number;
  discountAmount: number;
  total: number;
  onClose: () => void;
  onCompleteSale: (summary: PosCompletedSaleSummary) => { saleId?: string; saleNumber?: number } | void;
  onOpenSaleDetail?: (saleId?: string) => void;
  onRequestSelectCustomer: () => void;
}

const DUE_DAY_OPTIONS = [
  { days: 7, label: 'En un plazo de 7 días' },
  { days: 15, label: 'En un plazo de 15 días' },
  { days: 30, label: 'En un plazo de 30 días' },
  { days: 60, label: 'En un plazo de 60 días' },
];

function computeDueIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString();
}

export function PosCheckoutModal({
  tab,
  subtotal,
  discountAmount,
  total,
  onClose,
  onCompleteSale,
  onOpenSaleDetail,
  onRequestSelectCustomer,
}: PosCheckoutModalProps) {
  const {
    general,
    tickets,
    devices,
    clip,
    customerPrefs,
    activeBranchName,
    registers,
    resolvedActiveRegisterName,
    consumeNextSaleFolio,
    hasPermission,
  } = usePreferences();
  const { paymentMethods, walletConfig, customers, sales, updateCustomer } = useBusiness();
  const activeRegister =
    resolvedActiveRegisterName ||
    registers.find((r) => r.branchName === activeBranchName && r.isDefault)?.name ||
    registers.find((r) => r.branchName === activeBranchName)?.name ||
    'Caja Principal';
  const canSellOnCredit = hasPermission('ventas.pos.credito');
  const isMethodEnabled = (nameKeyword: string) => {
    const match = paymentMethods.find((pm) => pm.name.toLowerCase().includes(nameKeyword.toLowerCase()));
    return match ? match.enabled : true;
  };
  const isOrder = tab.mode === 'pedido';

  // Venta states
  const [method, setMethod] = useState<PaymentMethod>('efectivo');
  const [selectedCustomMethod, setSelectedCustomMethod] = useState<string>('');
  const customPaymentMethods = paymentMethods.filter((pm) => {
    if (!pm.enabled) return false;
    const lower = pm.name.toLowerCase();
    return (
      !lower.includes('efectivo') &&
      !lower.includes('débito') &&
      !lower.includes('debito') &&
      !lower.includes('crédito') &&
      !lower.includes('credito') &&
      !lower.includes('transferencia') &&
      !lower.includes('monedero')
    );
  });
  const [cashTendered, setCashTendered] = useState<string>(total.toFixed(2));
  const [useWalletBalance, setUseWalletBalance] = useState(false);
  const [wantsInvoice, setWantsInvoice] = useState(false);
  const [dueDays, setDueDays] = useState<number>(customerPrefs.defaultCreditDays ?? 15);

  // Mixed payment amounts
  const [mixCash, setMixCash] = useState<string>('0');
  const [mixDebit, setMixDebit] = useState<string>('0');
  const [mixCredit, setMixCredit] = useState<string>('0');
  const [mixTransfer, setMixTransfer] = useState<string>('0');

  // Pedido states
  const [deliveryMethod, setDeliveryMethod] = useState<'envio' | 'retiro'>('envio');
  const [deliveryAddress, setDeliveryAddress] = useState<string>(tab.customer?.address ?? '');
  const [orderPaymentMode, setOrderPaymentMode] = useState<OrderPaymentMode>('contra_entrega');
  const [orderImmediateMethod, setOrderImmediateMethod] = useState<string>('Efectivo');

  const [completed, setCompleted] = useState<(PosCompletedSaleSummary & { saleId?: string; saleNumber?: number }) | null>(null);
  const submittedRef = useRef(false);

  // Datos fiscales inline para facturar desde POS sin salir del cobro
  const fullCustomer = tab.customer ? customers.find((c) => c.id === tab.customer?.id) : undefined;
  const [editingFiscalInline, setEditingFiscalInline] = useState(false);
  const [fRazonSocial, setFRazonSocial] = useState('');
  const [fRfc, setFRfc] = useState('');
  const [fPostalCode, setFPostalCode] = useState('');
  const [fTaxRegime, setFTaxRegime] = useState(SAT_TAX_REGIMES[0]);

  useEffect(() => {
    if (fullCustomer) {
      setFRazonSocial(fullCustomer.billing?.razonSocial || `${fullCustomer.firstName} ${fullCustomer.lastName}`.trim().toUpperCase());
      setFRfc(fullCustomer.billing?.rfc || '');
      setFPostalCode(fullCustomer.billing?.postalCode || '');
      setFTaxRegime(fullCustomer.billing?.taxRegime || SAT_TAX_REGIMES[0]);
    }
  }, [fullCustomer?.id]);

  const missingFiscalFields: string[] = [];
  if (fullCustomer) {
    if (!fullCustomer.billing?.razonSocial?.trim()) missingFiscalFields.push('Razón Social');
    const cleanRfc = (fullCustomer.billing?.rfc || '').trim();
    if (!cleanRfc || cleanRfc.length < 12 || cleanRfc.length > 13) missingFiscalFields.push('RFC válido (12-13 caracteres)');
    const cleanCp = (fullCustomer.billing?.postalCode || '').trim();
    if (!/^\d{5}$/.test(cleanCp)) missingFiscalFields.push('Código Postal (5 dígitos)');
    if (!fullCustomer.billing?.taxRegime?.trim()) missingFiscalFields.push('Régimen Fiscal');
  }

  const handleSaveInlineFiscal = () => {
    if (!fullCustomer) return;
    updateCustomer(fullCustomer.id, {
      billing: {
        ...(fullCustomer.billing ?? { razonSocial: '', rfc: '', postalCode: '', taxRegime: SAT_TAX_REGIMES[0] }),
        razonSocial: fRazonSocial.trim().toUpperCase(),
        rfc: fRfc.trim().toUpperCase(),
        postalCode: fPostalCode.trim(),
        taxRegime: fTaxRegime,
      },
    });
    setEditingFiscalInline(false);
  };

  useEffect(() => {
    setCashTendered(total.toFixed(2));
  }, [total]);

  useEffect(() => {
    if (tab.customer?.address && !deliveryAddress) {
      setDeliveryAddress(tab.customer.address);
    }
  }, [tab.customer, deliveryAddress]);

  const parseVal = (v: string) => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const customer: PosCustomer | null = tab.customer;
  const liveCustomerRecord = customer ? customers.find((c) => c.id === customer.id) : undefined;
  const availableWallet =
    liveCustomerRecord && liveCustomerRecord.walletEnabled !== false
      ? Math.max(0, liveCustomerRecord.walletBalance || 0)
      : 0;
  const walletAppliedAmount =
    !isOrder && useWalletBalance && availableWallet > 0 && method !== 'fiado'
      ? Math.min(total, availableWallet)
      : 0;
  const netPayableTotal = Math.max(0, Number((total - walletAppliedAmount).toFixed(2)));
  const customerHasOverdueDebt = Boolean(
    customer &&
      sales.some(
        (s) =>
          s.customerId === customer.id &&
          s.total - s.paidAmount > 0.009 &&
          s.dueDate &&
          new Date(s.dueDate).getTime() < Date.now()
      )
  );

  // Calculate payment validity & change for Venta
  const cashNum = parseVal(cashTendered);
  const mCash = parseVal(mixCash);
  const mDebit = parseVal(mixDebit);
  const mCredit = parseVal(mixCredit);
  const mTransfer = parseVal(mixTransfer);

  const nonCashSum = mDebit + mCredit + mTransfer;
  const mixTotal = mCash + nonCashSum;

  let paidAmount = total;
  let changeAmount = 0;
  let remainingAmount = 0;
  let validationError: string | null = null;

  if (isOrder) {
    if (deliveryMethod === 'envio' && !deliveryAddress.trim() && !customer?.address) {
      validationError = 'Ingresa una dirección de entrega para pedidos con envío a domicilio.';
    } else if (orderPaymentMode === 'asignar_deuda') {
      if (!canSellOnCredit) {
        validationError = 'Tu usuario no tiene permiso para asignar ventas o pedidos a crédito.';
      } else if (!customer) {
        validationError = 'Selecciona un cliente para asignar la deuda de este pedido.';
      } else if (customerPrefs.restrictOverdueCredit && customerHasOverdueDebt) {
        validationError = `Bloqueado por Preferencias: ${customer.name} tiene saldo vencido.`;
      } else if (customerPrefs.creditMode === 'fixed') {
        const effectiveLimit = customer.creditLimit > 0 ? customer.creditLimit : customerPrefs.defaultCreditLimit;
        if (effectiveLimit > 0) {
          const available = effectiveLimit - customer.balance;
          if (total > available + 0.009) {
            validationError = `Crédito disponible insuficiente ($${Math.max(0, available).toFixed(2)} MXN).`;
          }
        }
      }
    }
  } else {
    if (method === 'efectivo') {
      paidAmount = cashNum + walletAppliedAmount;
      if (cashNum < netPayableTotal - 0.009) {
        remainingAmount = netPayableTotal - cashNum;
        validationError = `Faltan $${remainingAmount.toFixed(2)} MXN por cubrir.`;
      } else {
        changeAmount = Math.max(0, cashNum - netPayableTotal);
      }
    } else if (method === 'fiado') {
      paidAmount = 0;
      if (!canSellOnCredit) {
        validationError = 'Tu usuario no tiene permiso para registrar ventas a crédito.';
      } else if (!customer) {
        validationError = 'Asigna un cliente para registrar esta venta a crédito.';
      } else if (customerPrefs.restrictOverdueCredit && customerHasOverdueDebt) {
        validationError = `Bloqueado por Preferencias: ${customer.name} tiene deuda vencida y la venta a crédito está restringida.`;
      } else if (customerPrefs.creditMode === 'fixed') {
        const effectiveLimit = customer.creditLimit > 0 ? customer.creditLimit : customerPrefs.defaultCreditLimit;
        if (effectiveLimit > 0) {
          const available = effectiveLimit - customer.balance;
          if (total > available + 0.009) {
            validationError = `Crédito disponible insuficiente ($${Math.max(0, available).toFixed(2)} MXN).`;
          }
        }
      }
    } else if (method === 'mixto') {
      paidAmount = mixTotal + walletAppliedAmount;
      if (nonCashSum > netPayableTotal + 0.009) {
        validationError = 'Los pagos con tarjeta/transferencia no pueden exceder el total por cubrir.';
      } else if (mixTotal < netPayableTotal - 0.009) {
        remainingAmount = netPayableTotal - mixTotal;
        validationError = `Faltan $${remainingAmount.toFixed(2)} MXN para completar el cobro.`;
      } else {
        changeAmount = Math.max(0, mixTotal - netPayableTotal);
      }
    }
  }

  // Validación obligatoria de Cliente + Datos Fiscales si se solicita Factura CFDI 4.0
  if (!validationError && wantsInvoice) {
    if (!customer) {
      validationError = 'Para facturar esta venta debes seleccionar o registrar un cliente.';
    } else if (missingFiscalFields.length > 0) {
      validationError = `Faltan datos fiscales del cliente para facturar: ${missingFiscalFields.join(', ')}.`;
    }
  }

  const fillRemaining = (target: 'cash' | 'debit' | 'credit' | 'transfer') => {
    const others =
      (target === 'cash' ? 0 : mCash) +
      (target === 'debit' ? 0 : mDebit) +
      (target === 'credit' ? 0 : mCredit) +
      (target === 'transfer' ? 0 : mTransfer);
    const needed = Math.max(0, total - others).toFixed(2);
    if (target === 'cash') setMixCash(needed);
    if (target === 'debit') setMixDebit(needed);
    if (target === 'credit') setMixCredit(needed);
    if (target === 'transfer') setMixTransfer(needed);
  };

  const quickBills = Array.from(
    new Set([
      Number(total.toFixed(2)),
      Math.ceil(total / 50) * 50,
      Math.ceil(total / 100) * 100,
      500,
      1000,
    ])
  )
    .filter((v) => v >= total)
    .sort((a, b) => a - b)
    .slice(0, 4);

  const methodLabels: Record<PaymentMethod, string> = {
    efectivo: 'Efectivo',
    debito: 'Tarjeta de Débito',
    credito: 'Tarjeta de Crédito',
    transferencia: 'Transferencia SPEI',
    fiado: 'A Crédito',
    mixto: 'Pago Mixto',
    custom: selectedCustomMethod || 'Método personalizado',
  };

  const handlePrintTicket = (info: PosCompletedSaleSummary & { saleNumber?: number; saleId?: string }, asPdf = false) => {
    const liveSale = info.saleId ? sales.find((s) => s.id === info.saleId) : undefined;
    const printItems = liveSale
      ? liveSale.items.map((it) => ({ name: it.productName, quantity: it.quantity, unitPrice: it.unitPrice }))
      : tab.items.map((it) => ({ name: it.name, quantity: it.quantity, unitPrice: it.unitPrice }));
    const printSubtotal = liveSale ? liveSale.subtotal : subtotal;
    const printDiscount = liveSale ? liveSale.discount : discountAmount;
    const printTotal = liveSale ? liveSale.total : total;
    const printCustomerId = liveSale?.customerId ?? customer?.id;
    const printCustomerName = liveSale?.customerName || (customer ? customer.name : 'Público en General');

    const html = buildConfiguredTicketHtml({
      general,
      tickets,
      folio: liveSale?.folio || info.folio,
      saleId: liveSale?.id ?? info.saleId,
      isOrder: info.isOrder,
      branchName: activeBranchName,
      registerName: activeRegister,
      sellerName: liveSale?.seller || tab.seller,
      customerName: printCustomerName,
      customerId: printCustomerId,
      methodLabel: liveSale?.paymentMethod || info.methodLabel,
      deliveryText: info.isOrder
        ? info.deliveryMethod === 'retiro'
          ? 'Retiro en Tienda'
          : `Envío a Domicilio${info.deliveryAddress ? ` — ${info.deliveryAddress}` : ''}`
        : undefined,
      items: printItems,
      subtotal: printSubtotal,
      discount: printDiscount,
      total: printTotal,
      paidAmount: liveSale ? liveSale.paidAmount : info.paid,
      change: info.change,
    });
    if (asPdf) {
      openPrintableDocument(
        `${info.isOrder ? 'Comprobante de Pedido' : 'Comprobante de Venta'} ${liveSale?.folio || info.folio}`,
        html,
        general.businessName
      );
    } else {
      const finalTicketHtml = tickets.printDuplicate
        ? `${html}<div style="page-break-before:always;border-top:1px dashed #666;margin-top:14px;padding-top:10px;"><div style="text-align:center;font-weight:bold;font-size:10px;margin-bottom:6px;">--- COPIA DUPLICADO ---</div>${html}</div>`
        : html;
      openThermalTicketDocument(
        `${info.isOrder ? 'Pedido' : 'Ticket'} ${liveSale?.folio || info.folio}`,
        finalTicketHtml,
        { paperWidthMm: tickets.paperWidthMm ?? 80, autoPrint: true }
      );
    }
  };

  const handleConfirm = () => {
    if (validationError || submittedRef.current || completed) return;
    submittedRef.current = true;

    if (isOrder) {
      const paymentStatus: SalePaymentStatus =
        orderPaymentMode === 'cobrar_ahora'
          ? 'pagada'
          : orderPaymentMode === 'asignar_deuda'
            ? 'deuda_pendiente'
            : 'impaga';
      const methodLabel =
        orderPaymentMode === 'cobrar_ahora'
          ? orderImmediateMethod
          : orderPaymentMode === 'asignar_deuda'
            ? 'A Crédito'
            : 'Contra Entrega';
      const paid = orderPaymentMode === 'cobrar_ahora' ? total : 0;
      const folio = consumeNextSaleFolio(activeBranchName);
      const summary: PosCompletedSaleSummary = {
        methodLabel,
        paid,
        change: 0,
        folio,
        wantsInvoice,
        isOrder: true,
        paymentStatus,
        deliveryStatus: 'no_entregada',
        deliveryMethod,
        deliveryAddress: deliveryMethod === 'envio' ? deliveryAddress.trim() || customer?.address : undefined,
        dueDate: orderPaymentMode === 'asignar_deuda' ? computeDueIso(dueDays) : undefined,
      };
      const res = onCompleteSale(summary);
      const completedSummary = { ...summary, saleId: res?.saleId, saleNumber: res?.saleNumber };
      setCompleted(completedSummary);
      if (tickets.autoPrintOnOrder) {
        setTimeout(() => handlePrintTicket(completedSummary), 180);
      }
      return;
    }

    const folio = consumeNextSaleFolio(activeBranchName);
    const baseSplit =
      method === 'mixto'
        ? [
            { method: 'Efectivo', amount: Math.max(0, mCash - changeAmount) },
            { method: 'Tarjeta de Débito', amount: mDebit },
            { method: 'Tarjeta de Crédito', amount: mCredit },
            { method: 'Transferencia', amount: mTransfer },
          ].filter((p) => p.amount > 0.009)
        : walletAppliedAmount > 0 && method !== 'fiado'
          ? [
              { method: 'Monedero Electrónico', amount: walletAppliedAmount },
              ...(netPayableTotal > 0.009 ? [{ method: methodLabels[method], amount: netPayableTotal }] : []),
            ]
          : undefined;
    const splitPayments =
      method === 'mixto' && walletAppliedAmount > 0 && baseSplit
        ? [{ method: 'Monedero Electrónico', amount: walletAppliedAmount }, ...baseSplit]
        : baseSplit;
    const summary: PosCompletedSaleSummary = {
      methodLabel:
        walletAppliedAmount > 0 && method !== 'fiado'
          ? netPayableTotal <= 0.009
            ? 'Monedero Electrónico'
            : `${methodLabels[method]} + Monedero`
          : methodLabels[method],
      paid: method === 'fiado' ? 0 : paidAmount,
      change: method === 'fiado' ? 0 : changeAmount,
      folio,
      wantsInvoice,
      isOrder: false,
      paymentStatus: method === 'fiado' ? 'deuda_pendiente' : 'pagada',
      deliveryStatus: 'entregada',
      dueDate: method === 'fiado' ? computeDueIso(dueDays) : undefined,
      splitPayments,
    };
    const res = onCompleteSale(summary);
    const completedSummary = { ...summary, saleId: res?.saleId, saleNumber: res?.saleNumber };
    setCompleted(completedSummary);
    if (tickets.autoPrintOnSale) {
      setTimeout(() => handlePrintTicket(completedSummary), 180);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-carbon-950/60 backdrop-blur-xs"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className={`relative z-10 w-full ${completed ? 'max-w-lg' : isOrder ? 'max-w-xl' : 'max-w-4xl'} bg-white rounded-3xl border border-carbon-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col`}
      >
        {completed ? (
          /* Instant Completed Receipt / Order View */
          <div className="flex flex-col">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-carbon-950">¡Listo!</h2>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-7 sm:p-8 text-center">
              <div className="h-14 w-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-8 w-8" />
              </div>

              <p className="mt-4 text-xs font-medium text-carbon-500">
                {completed.isOrder ? 'Total a Pagar' : 'Total de la Venta'} · {completed.folio}
              </p>

              <p className="mt-1 font-display text-4xl font-extrabold text-carbon-950 tabular-nums">
                ${total.toFixed(2)}
              </p>

              {/* Resumen del Ticket configurado en Preferencias */}
              <div className="mt-4 rounded-2xl border border-dashed border-carbon-200 bg-carbon-50/70 p-3.5 text-left text-[11px] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-carbon-900">{general.businessName}</span>
                  <span className="font-mono text-carbon-500">{activeBranchName} · {activeRegister}</span>
                </div>
                {tickets.headerText && <p className="text-carbon-600 italic">{tickets.headerText}</p>}
                {tickets.footerText && <p className="text-carbon-500">Pie: {tickets.footerText}</p>}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {((completed.isOrder && tickets.autoPrintOnOrder) || (!completed.isOrder && tickets.autoPrintOnSale)) && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                      Impresión automática {tickets.printDuplicate ? '(x2 duplicado)' : 'activa'}
                    </span>
                  )}
                  {devices.printerConnected && devices.cashDrawerAutoOpen && completed.methodLabel === 'Efectivo' && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-semibold">
                      Cajón de dinero abierto
                    </span>
                  )}
                  {tickets.showPortalQr && (
                    <span className="px-2 py-0.5 rounded-full bg-carbon-100 text-carbon-700 font-semibold">
                      QR Portal incluido
                    </span>
                  )}
                  {walletConfig.enabled && customer && completed.paid > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">
                      +${((completed.paid * walletConfig.cashbackPercent) / 100).toFixed(2)} Monedero
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {completed.isOrder ? (
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                      completed.paymentStatus === 'pagada'
                        ? 'bg-emerald-50 text-emerald-800'
                        : completed.paymentStatus === 'deuda_pendiente'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {completed.paymentStatus === 'pagada'
                      ? 'Pagado · Entrega pendiente'
                      : completed.paymentStatus === 'deuda_pendiente'
                        ? 'Deuda asignada · Entrega pendiente'
                        : 'Pago y Entrega pendientes'}
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${
                      completed.paymentStatus === 'deuda_pendiente'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {completed.paymentStatus === 'deuda_pendiente'
                      ? 'Deuda asignada al cliente'
                      : `Cobrado (${completed.methodLabel})${completed.change > 0 ? ` · Cambio $${completed.change.toFixed(2)}` : ''}`}
                  </span>
                )}
              </div>

              {customer ? (
                <div className="mt-3 flex flex-col items-center gap-1.5">
                  <p className="text-xs text-carbon-500">
                    Vinculado al perfil y portal de <strong className="text-carbon-900">{customer.name}</strong>
                  </p>
                  <a
                    href={`/portal/${customer.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Abrir Portal de {customer.name}
                  </a>
                </div>
              ) : completed.saleId ? (
                <div className="mt-3 rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-center space-y-1">
                  <p className="text-[11px] text-sky-900 font-medium">
                    Venta a Público en General — ¿el cliente desea facturar o crear su portal?
                  </p>
                  <a
                    href={`/portal/venta/${completed.saleId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Abrir enlace de Autofactura y Registro de Portal
                  </a>
                </div>
              ) : null}

              <div className="mt-6 pt-6 border-t border-carbon-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handlePrintTicket(completed)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir Ticket
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintTicket(completed, true)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl border border-carbon-200 hover:bg-carbon-50 text-carbon-800 text-xs font-semibold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar PDF
                </button>
                {onOpenSaleDetail ? (
                  <button
                    type="button"
                    onClick={() => onOpenSaleDetail(completed.saleId)}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl bg-carbon-950 hover:bg-carbon-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
                    Ver Ficha
                  </button>
                ) : customer ? (
                  <a
                    href={`/portal/${customer.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl border border-carbon-200 hover:bg-carbon-50 text-carbon-800 text-xs font-semibold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Portal Cliente
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const text = encodeURIComponent(
                        `Hola, gracias por tu compra en ${general.businessName}.\n` +
                          `Folio: ${completed.folio}\n` +
                          `Total: $${total.toFixed(2)} MXN (${completed.methodLabel})` +
                          (completed.saleId
                            ? `\nConsulta tu ticket o factura aquí: ${window.location.origin}/portal/venta/${completed.saleId}`
                            : '')
                      );
                      window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                    Enviar WhatsApp
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full py-2.5 rounded-xl bg-carbon-950 hover:bg-carbon-800 text-white text-xs font-bold cursor-pointer"
              >
                {completed.isOrder ? 'Continuar en Punto de Venta' : 'Nueva venta'}
              </button>
            </div>
          </div>
        ) : isOrder ? (
          /* ======================== CREAR PEDIDO VIEW ======================== */
          <div className="flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display text-lg font-extrabold text-carbon-950">Crear Pedido</h2>
                <p className="text-xs text-carbon-500">
                  Total del pedido: <strong className="text-carbon-950 tabular-nums">${total.toFixed(2)} MXN</strong> ({tab.items.reduce((s, i) => s + i.quantity, 0)} pzas)
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {/* Forma de Entrega */}
              <div className="rounded-2xl border border-carbon-200/80 p-4 space-y-3.5">
                <p className="text-xs font-bold text-carbon-900">Forma de Entrega</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setDeliveryMethod('envio')}
                    className={`p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer ${
                      deliveryMethod === 'envio'
                        ? 'border-sky-500 bg-sky-50/40 text-carbon-950'
                        : 'border-carbon-200 hover:border-carbon-300 text-carbon-600'
                    }`}
                  >
                    <span
                      className={`h-10 w-10 rounded-full flex items-center justify-center ${
                        deliveryMethod === 'envio' ? 'bg-sky-100 text-sky-600' : 'bg-carbon-100 text-carbon-500'
                      }`}
                    >
                      <Truck className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold">Envío a Domicilio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeliveryMethod('retiro')}
                    className={`p-4 rounded-xl border-2 flex flex-col items-center justify-center gap-2 transition-all cursor-pointer ${
                      deliveryMethod === 'retiro'
                        ? 'border-sky-500 bg-sky-50/40 text-carbon-950'
                        : 'border-carbon-200 hover:border-carbon-300 text-carbon-600'
                    }`}
                  >
                    <span
                      className={`h-10 w-10 rounded-full flex items-center justify-center ${
                        deliveryMethod === 'retiro' ? 'bg-sky-100 text-sky-600' : 'bg-carbon-100 text-carbon-500'
                      }`}
                    >
                      <Store className="h-5 w-5" />
                    </span>
                    <span className="text-xs font-bold">Retiro en Tienda</span>
                  </button>
                </div>

                {/* Cliente y Dirección */}
                <div className="rounded-xl bg-carbon-50 border border-carbon-200/80 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-9 w-9 rounded-full bg-white border border-carbon-200 flex items-center justify-center text-carbon-500 shrink-0">
                      {customer ? <UserCheck className="h-4 w-4 text-emerald-600" /> : <UserPlus className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      {customer ? (
                        <>
                          <p className="text-xs font-bold text-carbon-950 truncate">{customer.name}</p>
                          <p className="text-[11px] text-carbon-500 truncate">
                            {customer.phone}
                            {customer.address ? ` · ${customer.address}` : ''}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-xs font-bold text-carbon-800">Añade un cliente</p>
                          <button
                            type="button"
                            onClick={onRequestSelectCustomer}
                            className="text-xs font-bold text-sky-600 hover:underline cursor-pointer"
                          >
                            Añadir Cliente y Dirección
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {customer && (
                    <button
                      type="button"
                      onClick={onRequestSelectCustomer}
                      className="text-xs font-bold text-sky-600 hover:underline shrink-0 cursor-pointer"
                    >
                      Cambiar
                    </button>
                  )}
                </div>

                {deliveryMethod === 'envio' && (
                  <div className="relative">
                    <MapPin className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Dirección de entrega (calle, número, colonia, referencias)…"
                      className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2.5 text-xs focus:outline-none focus:border-sky-500"
                    />
                  </div>
                )}
              </div>

              {/* Forma de Pago del Pedido */}
              <div className="rounded-2xl border border-carbon-200/80 p-4 space-y-2.5">
                <p className="text-xs font-bold text-carbon-900 mb-1">Forma de Pago</p>

                {(
                  [
                    {
                      id: 'contra_entrega' as const,
                      label: 'Contra Entrega',
                      desc: 'El pedido queda pendiente de pago y entrega hasta entregarse.',
                    },
                    {
                      id: 'asignar_deuda' as const,
                      label: 'Asignar Deuda',
                      desc: 'Carga el monto a la cuenta por cobrar del cliente con fecha límite.',
                    },
                    {
                      id: 'cobrar_ahora' as const,
                      label: 'Cobrar Ahora',
                      desc: 'Registra el cobro inmediato y deja el pedido pendiente de entrega.',
                    },
                  ] as const
                ).map((opt) => {
                  const selected = orderPaymentMode === opt.id;
                  return (
                    <div
                      key={opt.id}
                      onClick={() => setOrderPaymentMode(opt.id)}
                      className={`rounded-xl border p-3.5 transition-all cursor-pointer ${
                        selected
                          ? 'border-sky-500 bg-sky-50/40 ring-1 ring-sky-500/20'
                          : 'border-carbon-200 hover:border-carbon-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            selected ? 'border-sky-600' : 'border-carbon-300'
                          }`}
                        >
                          {selected && <span className="h-2 w-2 rounded-full bg-sky-600" />}
                        </span>
                        <div>
                          <p className="text-xs font-bold text-carbon-950">{opt.label}</p>
                          <p className="text-[11px] text-carbon-500">{opt.desc}</p>
                        </div>
                      </div>

                      {selected && opt.id === 'asignar_deuda' && (
                        <div className="mt-3 pt-3 border-t border-sky-200/70 space-y-2.5" onClick={(e) => e.stopPropagation()}>
                          <label className="block text-[11px] font-bold text-carbon-700">
                            Fecha Límite de Cobro
                          </label>
                          <div className="relative">
                            <Calendar className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <select
                              value={dueDays}
                              onChange={(e) => setDueDays(Number(e.target.value))}
                              className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold text-carbon-800"
                            >
                              {DUE_DAY_OPTIONS.map((d) => (
                                <option key={d.days} value={d.days}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {selected && opt.id === 'cobrar_ahora' && (
                        <div className="mt-3 pt-3 border-t border-sky-200/70 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
                          {(
                            paymentMethods
                              .filter((pm) => pm.enabled && pm.allowedUsage !== 'pagar' && pm.name.toLowerCase() !== 'a crédito')
                              .map((pm) => pm.name)
                              .filter(Boolean)
                          ).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setOrderImmediateMethod(m)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                orderImmediateMethod === m
                                  ? 'bg-carbon-950 text-white border-carbon-950'
                                  : 'bg-white text-carbon-700 border-carbon-200 hover:border-carbon-400'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {validationError && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  <span className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {validationError}
                  </span>
                  <button
                    type="button"
                    onClick={onRequestSelectCustomer}
                    className="font-bold underline shrink-0 cursor-pointer"
                  >
                    Seleccionar
                  </button>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-carbon-100 flex items-center justify-end gap-2.5 shrink-0 bg-white">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-carbon-200 hover:bg-carbon-50 text-carbon-700 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={Boolean(validationError)}
                onClick={handleConfirm}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-carbon-200 disabled:text-carbon-400 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                {orderPaymentMode === 'asignar_deuda'
                  ? `Asignar Deuda de $${total.toFixed(2)}`
                  : 'Confirmar Pedido'}
              </button>
            </div>
          </div>
        ) : (
          /* ======================== COBRO DE VENTA VIEW ======================== */
          <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto">
            {/* Left Summary Panel */}
            <div className="lg:col-span-5 bg-carbon-950 text-white p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-widest text-emerald-400 font-bold">
                    {tab.label} · Cobro en Caja
                  </span>
                  <span className="text-xs text-carbon-400">
                    {tab.items.reduce((s, i) => s + i.quantity, 0)} artículos
                  </span>
                </div>

                <div className="mt-6">
                  <p className="text-xs text-carbon-400">Total a cobrar (IVA incluido)</p>
                  <p className="mt-1 font-display text-4xl sm:text-5xl font-extrabold tracking-tight tabular-nums">
                    ${total.toFixed(2)}
                  </p>
                </div>

                <div className="mt-6 pt-5 border-t border-carbon-800 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between text-carbon-400">
                    <span>Subtotal</span>
                    <span className="text-carbon-200">${subtotal.toFixed(2)}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-400">
                      <span>Descuento ({tab.discountPercent}%)</span>
                      <span>-${discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-carbon-400">
                    <span>Vendedor</span>
                    <span className="text-carbon-200">{tab.seller}</span>
                  </div>
                  <div className="flex justify-between text-carbon-400 items-center">
                    <span>Cliente</span>
                    <button
                      type="button"
                      onClick={onRequestSelectCustomer}
                      className="text-emerald-400 hover:underline font-semibold cursor-pointer"
                    >
                      {customer ? customer.name : '+ Asignar cliente'}
                    </button>
                  </div>
                  {availableWallet > 0 && method !== 'fiado' && (
                    <label className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3 py-2 cursor-pointer">
                      <span className="text-[11px] font-semibold text-emerald-200">
                        Usar Monedero (${availableWallet.toFixed(2)} disp.)
                      </span>
                      <input
                        type="checkbox"
                        checked={useWalletBalance}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setUseWalletBalance(checked);
                          const nextNet = checked ? Math.max(0, total - Math.min(total, availableWallet)) : total;
                          setCashTendered(nextNet.toFixed(2));
                        }}
                        className="h-4 w-4 accent-emerald-400 rounded cursor-pointer"
                      />
                    </label>
                  )}
                  {walletAppliedAmount > 0 && (
                    <div className="flex justify-between text-emerald-300 font-semibold">
                      <span>Abono con Monedero</span>
                      <span>-${walletAppliedAmount.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* CFDI toggle + validación de cliente y datos fiscales */}
              <div className="mt-6 pt-5 border-t border-carbon-800 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-medium text-carbon-200">
                    <FileText className="h-4 w-4 text-emerald-400" />
                    Timbrar factura CFDI 4.0 al cerrar
                  </span>
                  <input
                    type="checkbox"
                    checked={wantsInvoice}
                    onChange={(e) => setWantsInvoice(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500 rounded cursor-pointer"
                  />
                </label>

                {wantsInvoice && !customer && (
                  <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 p-3 space-y-2 text-[11px] text-amber-100">
                    <p className="font-semibold">
                      Selecciona o registra un cliente para poder emitir su factura CFDI 4.0.
                    </p>
                    <button
                      type="button"
                      onClick={onRequestSelectCustomer}
                      className="w-full py-1.5 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-carbon-950 font-bold text-xs cursor-pointer"
                    >
                      Seleccionar / Crear Cliente
                    </button>
                  </div>
                )}

                {wantsInvoice && customer && missingFiscalFields.length > 0 && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 p-3 space-y-2 text-[11px] text-rose-100">
                    <p className="font-semibold">
                      Datos fiscales incompletos para {customer.name}: falta {missingFiscalFields.join(', ')}.
                    </p>
                    {!editingFiscalInline ? (
                      <button
                        type="button"
                        onClick={() => setEditingFiscalInline(true)}
                        className="w-full py-1.5 px-3 rounded-lg bg-white text-carbon-950 hover:bg-emerald-50 font-bold text-xs cursor-pointer"
                      >
                        Completar datos fiscales ahora
                      </button>
                    ) : (
                      <div className="space-y-2 pt-1 text-carbon-950">
                        <input
                          type="text"
                          value={fRazonSocial}
                          onChange={(e) => setFRazonSocial(e.target.value)}
                          placeholder="Razón Social (sin régimen societario)"
                          className="w-full rounded-lg bg-white px-2.5 py-1.5 text-xs uppercase"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={fRfc}
                            onChange={(e) => setFRfc(e.target.value.toUpperCase().slice(0, 13))}
                            placeholder="RFC (12-13 chars)"
                            className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-mono uppercase"
                          />
                          <input
                            type="text"
                            value={fPostalCode}
                            onChange={(e) => setFPostalCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                            placeholder="C.P. (5 dígitos)"
                            className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <select
                          value={fTaxRegime}
                          onChange={(e) => setFTaxRegime(e.target.value)}
                          className="w-full rounded-lg bg-white px-2.5 py-1.5 text-xs"
                        >
                          {SAT_TAX_REGIMES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingFiscalInline(false)}
                            className="flex-1 py-1.5 rounded-lg bg-white/15 text-white text-xs font-semibold cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveInlineFiscal}
                            className="flex-1 py-1.5 rounded-lg bg-emerald-400 text-carbon-950 text-xs font-bold cursor-pointer"
                          >
                            Guardar y Validar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {wantsInvoice && customer && missingFiscalFields.length === 0 && (
                  <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>RFC listo: <strong className="font-mono">{fullCustomer?.billing?.rfc}</strong></span>
                    <button
                      type="button"
                      onClick={() => setEditingFiscalInline((v) => !v)}
                      className="underline text-emerald-300 font-semibold cursor-pointer"
                    >
                      Editar
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right Payment Methods Panel */}
            <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <h3 className="font-display text-lg font-bold text-carbon-950">Método de pago</h3>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 rounded-lg text-carbon-400 hover:bg-carbon-100 hover:text-carbon-900 cursor-pointer"
                    aria-label="Cerrar cobro"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Method grid (conectado a Preferencias > Métodos de Pago) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'efectivo', label: 'Efectivo', icon: Banknote, key: 'efectivo' },
                      { id: 'debito', label: 'Débito', icon: CreditCard, key: 'débito' },
                      { id: 'credito', label: 'Crédito', icon: CreditCard, key: 'tarjeta de crédito' },
                      { id: 'transferencia', label: 'Transferencia', icon: ArrowRightLeft, key: 'transferencia' },
                      { id: 'fiado', label: 'A Crédito', icon: Landmark, key: 'a crédito' },
                      { id: 'mixto', label: 'Pago Mixto', icon: Shuffle, key: 'mixto' },
                    ] as const
                  )
                    .filter((m) => m.id === 'mixto' || isMethodEnabled(m.key))
                    .map((m) => {
                      const Icon = m.icon;
                      const active = method === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setMethod(m.id);
                            setSelectedCustomMethod('');
                          }}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-carbon-950 text-white border-carbon-950 shadow-xs'
                              : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-400'
                          }`}
                        >
                          <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-carbon-400'}`} />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  {customPaymentMethods.map((pm) => {
                    const active = method === 'custom' && selectedCustomMethod === pm.name;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setMethod('custom');
                          setSelectedCustomMethod(pm.name);
                        }}
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'bg-carbon-950 text-white border-carbon-950 shadow-xs'
                            : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-400'
                        }`}
                      >
                        <Wallet className={`h-4 w-4 shrink-0 ${active ? 'text-emerald-400' : 'text-carbon-400'}`} />
                        <span className="truncate">{pm.name}</span>
                      </button>
                    );
                  })}
                </div>
                {clip.connected && (method === 'debito' || method === 'credito') && (
                  <div className="mt-3 rounded-xl bg-orange-50 border border-orange-200 px-3.5 py-2 text-xs text-orange-900 flex items-center justify-between">
                    <span className="font-semibold">Terminal Clip conectada ({clip.terminalSerial || clip.accountEmail})</span>
                    <span className="text-[11px] font-bold text-orange-700">Lista para cobrar</span>
                  </div>
                )}

                {/* Dynamic Method Content */}
                <div className="mt-5">
                  {method === 'efectivo' && (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                          Efectivo recibido (MXN)
                        </label>
                        <div className="relative">
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-carbon-400 font-bold">$</span>
                          <input
                            type="number"
                            step="0.50"
                            min={0}
                            autoFocus
                            value={cashTendered}
                            onChange={(e) => setCashTendered(e.target.value)}
                            className="w-full pl-8 pr-4 py-3 rounded-xl border border-carbon-300 text-xl font-display font-extrabold text-carbon-950 tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
                          />
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {quickBills.map((bill) => (
                            <button
                              key={bill}
                              type="button"
                              onClick={() => setCashTendered(bill.toFixed(2))}
                              className="px-3 py-1.5 rounded-lg bg-carbon-100 hover:bg-emerald-50 hover:text-emerald-800 text-carbon-700 text-xs font-bold tabular-nums cursor-pointer"
                            >
                              ${bill.toFixed(bill % 1 === 0 ? 0 : 2)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-4 flex items-center justify-between">
                        <span className="text-xs font-semibold text-emerald-900">Cambio a devolver</span>
                        <span className="font-display text-2xl font-extrabold text-emerald-700 tabular-nums">
                          ${changeAmount.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}

                  {(method === 'debito' || method === 'credito' || method === 'transferencia' || method === 'custom') && (
                    <div className="rounded-xl bg-carbon-50 border border-carbon-200 p-5 space-y-2">
                      <p className="text-sm font-bold text-carbon-950">
                        {method === 'transferencia'
                          ? 'Transferencia bancaria SPEI'
                          : method === 'custom'
                            ? `Método personalizado · ${selectedCustomMethod}`
                            : `Terminal bancaria · ${methodLabels[method]}`}
                      </p>
                      <p className="text-xs text-carbon-600 leading-relaxed">
                        {method === 'transferencia'
                          ? 'Verifica el comprobante de depósito antes de confirmar. El pago se concilia automáticamente en tu corte de caja.'
                          : method === 'custom'
                            ? `Se registrará el cobro exacto de $${netPayableTotal.toFixed(2)} MXN bajo «${selectedCustomMethod}» y se incluirá automáticamente en tu Corte de Caja.`
                            : `Monto exacto de $${netPayableTotal.toFixed(2)} MXN listo para enviar a tu terminal vinculada sin captura manual.`}
                      </p>
                    </div>
                  )}

                  {method === 'fiado' && (
                    <div className="rounded-xl bg-carbon-50 border border-carbon-200 p-5 space-y-3">
                      {customer ? (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2 text-sm font-bold text-carbon-950">
                              <UserCheck className="h-4 w-4 text-emerald-600" />
                              {customer.name}
                            </span>
                            <button
                              type="button"
                              onClick={onRequestSelectCustomer}
                              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Cambiar
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
                            <div className="p-3 rounded-xl bg-white border border-carbon-200">
                              <p className="text-carbon-500">Límite autorizado</p>
                              <p className="font-bold text-carbon-950 mt-0.5">${customer.creditLimit.toFixed(2)}</p>
                            </div>
                            <div className="p-3 rounded-xl bg-white border border-carbon-200">
                              <p className="text-carbon-500">Disponible</p>
                              <p className="font-bold text-emerald-700 mt-0.5">
                                ${(customer.creditLimit - customer.balance).toFixed(2)}
                              </p>
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-carbon-700 mb-1">
                              Fecha Límite de Cobro
                            </label>
                            <div className="relative">
                              <Calendar className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <select
                                value={dueDays}
                                onChange={(e) => setDueDays(Number(e.target.value))}
                                className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2 text-xs font-semibold text-carbon-800"
                              >
                                {DUE_DAY_OPTIONS.map((d) => (
                                  <option key={d.days} value={d.days}>
                                    {d.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="text-center py-3">
                          <p className="text-xs text-carbon-600 mb-3">
                            Selecciona un cliente registrado para cargar esta venta a su cuenta de crédito.
                          </p>
                          <button
                            type="button"
                            onClick={onRequestSelectCustomer}
                            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-semibold cursor-pointer"
                          >
                            Seleccionar cliente
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {method === 'mixto' && (
                    <div className="space-y-2.5">
                      {[
                        { key: 'cash' as const, label: 'Efectivo', val: mixCash, set: setMixCash },
                        { key: 'debit' as const, label: 'Tarjeta Débito', val: mixDebit, set: setMixDebit },
                        { key: 'credit' as const, label: 'Tarjeta Crédito', val: mixCredit, set: setMixCredit },
                        { key: 'transfer' as const, label: 'Transferencia', val: mixTransfer, set: setMixTransfer },
                      ].map((row) => (
                        <div
                          key={row.key}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-carbon-50 border border-carbon-200/80"
                        >
                          <span className="text-xs font-semibold text-carbon-800 w-32">{row.label}</span>
                          <div className="flex items-center gap-2 flex-1 justify-end">
                            <button
                              type="button"
                              onClick={() => fillRemaining(row.key)}
                              className="px-2 py-1 rounded-md bg-white border border-carbon-200 text-[10px] font-semibold text-emerald-700 hover:border-emerald-400 cursor-pointer"
                            >
                              Restante
                            </button>
                            <div className="relative w-32">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-carbon-400">
                                $
                              </span>
                              <input
                                type="number"
                                step="0.50"
                                min={0}
                                value={row.val}
                                onChange={(e) => row.set(e.target.value)}
                                className="w-full pl-6 pr-2.5 py-1.5 rounded-lg bg-white border border-carbon-200 text-xs font-bold text-carbon-950 tabular-nums focus:outline-none focus:border-emerald-600"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {validationError && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{validationError}</span>
                  </div>
                )}
              </div>

              {/* Footer Confirm Button */}
              <div className="mt-6 pt-4 border-t border-carbon-100 flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-3 rounded-xl border border-carbon-200 hover:bg-carbon-50 text-carbon-700 text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={Boolean(validationError)}
                  onClick={handleConfirm}
                  className="flex-1 py-3 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-carbon-200 disabled:text-carbon-400 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
                >
                  {method === 'fiado'
                    ? `Asignar Deuda de $${total.toFixed(2)}`
                    : `Confirmar cobro · $${total.toFixed(2)}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
