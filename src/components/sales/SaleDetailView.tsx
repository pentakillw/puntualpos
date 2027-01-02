import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  HelpCircle,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Plus,
  PlusCircle,
  Printer,
  Send,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  CURRENT_USER,
  formatMXN,
  formatShortDate,
  getProductPublicPrice,
  openPrintableDocument,
  openThermalTicketDocument,
  round2,
  useInventory,
} from '../../data/inventoryStore';
import { useAuth } from '../../data/authStore';
import {
  getCustomerFullName,
  useBusiness,
  type SaleHistoryEntry,
  type SaleItem,
  type SaleRecord,
} from '../../data/businessStore';
import { buildConfiguredTicketHtml, usePreferences } from '../../data/preferencesStore';
import { posSellers } from '../../data/posData';
import { ConfirmModal, ProductAvatar, ProductSearchDropdown, ResponsiveModal } from '../inventory/ui';
import { SupervisorPinModal } from '../pos/PosSecurityModals';

interface SaleDetailViewProps {
  sale: SaleRecord;
  onBack: () => void;
  onNotify: (msg: string) => void;
  onOpenInvoiceForSale: (saleId: string) => void;
  onDuplicatedSale?: (newSaleId: string) => void;
}

export function SaleDetailView({
  sale,
  onBack,
  onNotify,
  onOpenInvoiceForSale,
  onDuplicatedSale,
}: SaleDetailViewProps) {
  const { organizationId } = useAuth();
  const { products, applySaleStockMovement } = useInventory();
  const {
    customers,
    paymentMethods,
    updateSale,
    addSaleComment,
    addSale,
    deleteSale,
    returnSale,
    markSaleDelivered,
    registerSalePayment,
    logSecurityEvent,
  } = useBusiness();
  const { general, tickets, branches, registers, allSellers, priceListsPrefs, productPrefs, hasPermission, cashSecurity, activeUser, consumeNextSaleFolio, resolvedActiveRegisterName } =
    usePreferences();
  const canEditSale = hasPermission('ventas.pasadas.editar');
  const canCollectOrDeliver = hasPermission('ventas.pasadas.cobros_entregas');
  const canCancelSale = hasPermission('ventas.pasadas.cancelar');
  const canReturnSale = hasPermission('ventas.pasadas.devolver');
  const [confirmReturnOpen, setConfirmReturnOpen] = useState(false);
  const [pinAction, setPinAction] = useState<'cancel' | 'return' | null>(null);
  const actorLabel = activeUser ? `${activeUser.firstName} ${activeUser.lastName}`.trim() : 'Cajero';

  const sellerOptions = allSellers.length > 0 ? allSellers.map((s) => s.name) : posSellers;
  const branchRegisters = registers.filter((r) => r.branchName === sale.branch);
  const enabledPaymentMethods = paymentMethods.filter((pm) => pm.enabled && pm.allowedUsage !== 'pagar');

  // Menus & Modals
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);

  // Payment modal state
  const debt = round2(Math.max(0, sale.total - sale.paidAmount));
  const [payAmount, setPayAmount] = useState(debt.toFixed(2));
  const [payMethod, setPayMethod] = useState(enabledPaymentMethods[0]?.name || 'Efectivo');
  const [payRegister, setPayRegister] = useState(
    branchRegisters.find((r) => r.isDefault)?.name || branchRegisters[0]?.name || 'Caja Principal'
  );

  // Inline frictionless editing: Products & Discount
  const [editingItems, setEditingItems] = useState(false);
  const [draftItems, setDraftItems] = useState<SaleItem[]>(sale.items);
  const [draftDiscount, setDraftDiscount] = useState<string>(String(sale.discount || 0));
  const [addProdQuery, setAddProdQuery] = useState('');

  // Inline frictionless editing: Sidebar fields
  const [editingSeller, setEditingSeller] = useState(false);
  const [editingDelivery, setEditingDelivery] = useState(false);
  const [deliveryMethodDraft, setDeliveryMethodDraft] = useState<'retiro' | 'envio'>(
    sale.deliveryMethod ?? 'retiro'
  );
  const [deliveryAddrDraft, setDeliveryAddrDraft] = useState(sale.deliveryAddress ?? '');
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(sale.notes ?? '');

  // Timeline comment
  const [commentText, setCommentText] = useState('');

  const historyList: SaleHistoryEntry[] = useMemo(() => {
    if (sale.history && sale.history.length > 0) return sale.history;
    const base: SaleHistoryEntry[] = [];
    if (sale.deliveryStatus === 'no_entregada') {
      base.push({
        id: `sh-${sale.id}-res`,
        date: sale.date,
        user: sale.cashier || CURRENT_USER,
        branch: sale.branch,
        action: 'Apartado de Productos',
        kind: 'reserve',
      });
    }
    base.push({
      id: `sh-${sale.id}-cre`,
      date: sale.date,
      user: sale.cashier || CURRENT_USER,
      branch: sale.branch,
      action: 'Venta Registrada',
      kind: 'create',
    });
    return base;
  }, [sale]);

  const startEditItems = () => {
    setDraftItems(sale.items.map((i) => ({ ...i })));
    setDraftDiscount(String(sale.discount || 0));
    setAddProdQuery('');
    setEditingItems(true);
    setMoreMenuOpen(false);
  };

  const draftSubtotal = round2(draftItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0));
  const draftDiscountNum = round2(Math.max(0, Math.min(draftSubtotal, Number(draftDiscount) || 0)));
  const draftTotal = round2(Math.max(0, draftSubtotal - draftDiscountNum));

  const saveEditedItems = () => {
    if (draftItems.length === 0) return;
    const isOrder = sale.deliveryStatus === 'no_entregada';

    // Calcular diferencias exactas para el log de auditoría y ajuste de inventario
    const prevQtyMap = new Map<string, { qty: number; price: number; name: string }>();
    for (const it of sale.items) {
      const cur = prevQtyMap.get(it.productId);
      prevQtyMap.set(it.productId, {
        qty: (cur?.qty ?? 0) + it.quantity,
        price: it.unitPrice,
        name: it.productName,
      });
    }
    const nextQtyMap = new Map<string, { qty: number; price: number; name: string }>();
    for (const it of draftItems) {
      const cur = nextQtyMap.get(it.productId);
      nextQtyMap.set(it.productId, {
        qty: (cur?.qty ?? 0) + it.quantity,
        price: it.unitPrice,
        name: it.productName,
      });
    }

    const diffParts: string[] = [];
    const toDeduct: { productId: string; quantity: number }[] = [];
    const toRestore: { productId: string; quantity: number }[] = [];
    const allIds = new Set([...prevQtyMap.keys(), ...nextQtyMap.keys()]);

    for (const pid of allIds) {
      const oldRec = prevQtyMap.get(pid);
      const newRec = nextQtyMap.get(pid);
      const oldQ = oldRec?.qty ?? 0;
      const newQ = newRec?.qty ?? 0;
      const delta = round2(newQ - oldQ);
      const label = newRec?.name ?? oldRec?.name ?? 'Producto';
      if (delta > 0) {
        toDeduct.push({ productId: pid, quantity: delta });
        diffParts.push(`+${delta}× ${label}`);
      } else if (delta < 0) {
        toRestore.push({ productId: pid, quantity: Math.abs(delta) });
        diffParts.push(`${delta}× ${label}`);
      } else if (oldRec && newRec && oldRec.price !== newRec.price) {
        diffParts.push(`Precio ${label} ${formatMXN(oldRec.price)}→${formatMXN(newRec.price)}`);
      }
    }
    if (draftDiscountNum !== (sale.discount || 0)) {
      diffParts.push(`Descuento ${formatMXN(sale.discount || 0)}→${formatMXN(draftDiscountNum)}`);
    }

    // Si la venta ya estaba entregada, aplicar los deltas de stock correspondientes
    if (sale.deliveryStatus === 'entregada') {
      if (toDeduct.length > 0) {
        applySaleStockMovement(
          toDeduct,
          sale.branch,
          `Edición Venta #${sale.number} (salida)`,
          'deduct',
          actorLabel,
          false,
          productPrefs.allowNegativeStock
        );
      }
      if (toRestore.length > 0) {
        applySaleStockMovement(
          toRestore,
          sale.branch,
          `Edición Venta #${sale.number} (devolución)`,
          'restore',
          actorLabel,
          false,
          productPrefs.allowNegativeStock
        );
      }
    }

    const diffSummary = diffParts.length > 0 ? diffParts.slice(0, 4).join(', ') : `${draftItems.length} artículo(s)`;
    updateSale(
      sale.id,
      {
        items: draftItems,
        subtotal: draftSubtotal,
        discount: draftDiscountNum,
        total: draftTotal,
      },
      `Edición de ${isOrder ? 'pedido' : 'venta'}: ${diffSummary} · Total ${formatMXN(sale.total)} → ${formatMXN(draftTotal)}`
    );
    setEditingItems(false);
    onNotify(`${isOrder ? 'Pedido' : 'Venta'} #${sale.number} actualizado${sale.deliveryStatus === 'entregada' && (toDeduct.length > 0 || toRestore.length > 0) ? ' y stock ajustado' : ''}.`);
  };

  const handlePrint = (asPdf = false) => {
    const isOrder = sale.deliveryStatus === 'no_entregada';
    const html = buildConfiguredTicketHtml({
      general,
      tickets,
      folio: sale.folio || `#${sale.number}`,
      saleId: sale.id,
      isOrder,
      isReprint: !asPdf && cashSecurity.markReprintedTicketsAsCopy,
      branchName: sale.branch,
      branchLocation: branches.find((b) => b.name === sale.branch),
      registerName: sale.payments[0]?.register || payRegister,
      sellerName: sale.seller,
      customerName: sale.customerName || 'Público en General',
      customerId: sale.customerId,
      methodLabel: sale.paymentMethod,
      deliveryText:
        sale.deliveryMethod === 'envio'
          ? `Envío a Domicilio${sale.deliveryAddress ? ` — ${sale.deliveryAddress}` : ''}`
          : 'Retiro en Tienda',
      items: sale.items.map((i) => ({ name: i.productName, quantity: i.quantity, unitPrice: i.unitPrice })),
      subtotal: sale.subtotal,
      discount: sale.discount,
      total: sale.total,
      paidAmount: sale.paidAmount,
    });
    if (asPdf) {
      openPrintableDocument(
        `Comprobante ${isOrder ? 'Pedido' : 'Venta'} #${sale.number}`,
        html,
        general.businessName
      );
    } else {
      openThermalTicketDocument(
        `Ticket ${isOrder ? 'Pedido' : 'Venta'} #${sale.number}`,
        html,
        { paperWidthMm: tickets.paperWidthMm ?? 80, autoPrint: true }
      );
    }
  };

  const handleRegisterPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = round2(Math.max(0, Math.min(debt, Number(payAmount) || 0)));
    if (amt <= 0) return;
    registerSalePayment(sale.id, amt, payMethod, payRegister);
    setPayModalOpen(false);
    onNotify(`Cobro de ${formatMXN(amt)} registrado en ${payRegister}.`);
  };

  const handleSendComment = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!commentText.trim()) return;
    addSaleComment(sale.id, commentText.trim());
    setCommentText('');
  };

  const handleDuplicate = () => {
    setMoreMenuOpen(false);
    const nextFolio = consumeNextSaleFolio(sale.branch);
    const created = addSale({
      folio: nextFolio,
      branch: sale.branch,
      date: new Date().toISOString(),
      customerId: sale.customerId,
      customerName: sale.customerName,
      paymentStatus: 'impaga',
      deliveryStatus: 'no_entregada',
      deliveryMethod: sale.deliveryMethod,
      deliveryAddress: sale.deliveryAddress,
      channel: sale.channel,
      cashier: actorLabel,
      seller: sale.seller,
      paymentMethod: sale.paymentMethod,
      items: sale.items.map((i) => ({ ...i })),
      subtotal: sale.subtotal,
      discount: sale.discount,
      total: sale.total,
      paidAmount: 0,
      payments: [],
      notes: sale.notes,
    });
    onNotify(`Venta duplicada como #${created.number}.`);
    onDuplicatedSale?.(created.id);
  };

  const filteredProductsForAdd = products.filter((p) => {
    const q = addProdQuery.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${p.sku} ${p.barcode}`.toLowerCase().includes(q);
  });

  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    return `${c.firstName} ${c.lastName} ${c.phone} ${c.email}`.toLowerCase().includes(q);
  });

  const userInitial = (actorLabel[0] || 'D').toUpperCase();
  const isOrderDoc = sale.deliveryStatus === 'no_entregada';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 w-9 rounded-xl bg-white border border-carbon-200 hover:bg-carbon-50 flex items-center justify-center text-carbon-700 cursor-pointer"
            title="Volver a Ventas y Pedidos"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">
                {isOrderDoc ? 'Pedido' : 'Venta'} #{sale.number}
              </h1>
              {isOrderDoc && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                  Pedido pendiente
                </span>
              )}
            </div>
            {sale.folio && sale.folio !== `#${sale.number}` && (
              <p className="text-[11px] font-mono text-carbon-400">Folio: {sale.folio}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Más Acciones */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Más Acciones <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {moreMenuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMoreMenuOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-52 z-30 rounded-xl bg-white border border-carbon-200 shadow-xl py-1">
                  {canEditSale && (
                    <button
                      type="button"
                      onClick={startEditItems}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-carbon-800 hover:bg-carbon-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-emerald-600" /> Editar productos y precios
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-carbon-800 hover:bg-carbon-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-sky-600" /> Duplicar venta
                  </button>
                  {(sale.deliveryStatus === 'entregada' || sale.paidAmount > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        const needsMaster =
                          !canReturnSale ||
                          (activeUser?.role === 'limitado' && cashSecurity.requireMasterPinForReturnSale);
                        if (needsMaster) {
                          setPinAction('return');
                        } else {
                          setConfirmReturnOpen(true);
                        }
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-2 border-t border-carbon-100 mt-1 pt-2 cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Registrar devolución
                      {(!canReturnSale || (activeUser?.role === 'limitado' && cashSecurity.requireMasterPinForReturnSale)) && (
                        <span className="ml-auto text-[10px] font-bold text-amber-600">PIN</span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      const needsMaster =
                        !canCancelSale ||
                        (activeUser?.role === 'limitado' && cashSecurity.requireMasterPinForCancelSale);
                      if (needsMaster) {
                        setPinAction('cancel');
                      } else {
                        setConfirmDeleteOpen(true);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 border-t border-carbon-100 mt-1 pt-2 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Cancelar / Eliminar venta
                    {(!canCancelSale || (activeUser?.role === 'limitado' && cashSecurity.requireMasterPinForCancelSale)) && (
                      <span className="ml-auto text-[10px] font-bold text-rose-500">PIN</span>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => handlePrint(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Imprimir Ticket
          </button>

          <button
            type="button"
            onClick={() => handlePrint(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> Descargar PDF
          </button>
        </div>
      </div>

      {/* Main 2-column layout matching reference screenshots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card 1: Productos y Entrega */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-visible">
            <div className="px-5 py-4 border-b border-carbon-100 flex items-center justify-between gap-3">
              {sale.deliveryStatus === 'entregada' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Entregados
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-bold">
                  <ShoppingCart className="h-3.5 w-3.5" /> No Entregados
                </span>
              )}

              {!editingItems ? (
                canEditSale && (
                  <button
                    type="button"
                    onClick={startEditItems}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-sky-700 hover:bg-sky-50 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Editar productos
                  </button>
                )
              ) : (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  Editando productos
                </span>
              )}
            </div>

            {!editingItems ? (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="border-b border-carbon-100 text-carbon-500 font-semibold">
                      <tr>
                        <th className="text-left px-5 py-3">Producto</th>
                        <th className="text-center px-3 py-3">Cantidad</th>
                        <th className="text-right px-5 py-3">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-carbon-100">
                      {sale.items.map((item, idx) => {
                        const prod = products.find((p) => p.id === item.productId || p.name === item.productName);
                        return (
                          <tr key={`${item.productId}-${idx}`} className="hover:bg-carbon-50/40">
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <ProductAvatar
                                  product={
                                    prod ?? {
                                      name: item.productName,
                                      accent: 'bg-carbon-900',
                                      type: 'producto',
                                    }
                                  }
                                  size="sm"
                                />
                                <div>
                                  <p className="font-semibold text-sky-700">{item.productName}</p>
                                  <p className="text-[11px] text-carbon-500 tabular-nums">
                                    {formatMXN(item.unitPrice)}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3.5 text-center font-semibold text-carbon-800 tabular-nums">
                              {item.quantity}
                            </td>
                            <td className="px-5 py-3.5 text-right font-semibold text-carbon-900 tabular-nums">
                              {formatMXN(item.unitPrice * item.quantity)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {canCollectOrDeliver && (
                  <div className="px-5 py-3.5 border-t border-carbon-100 flex justify-end">
                    {sale.deliveryStatus === 'no_entregada' ? (
                      <button
                        type="button"
                        onClick={() => {
                          markSaleDelivered(sale.id, true);
                          applySaleStockMovement(
                            sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
                            sale.branch,
                            `Entrega de Pedido #${sale.number}`,
                            'deduct',
                            actorLabel,
                            Boolean(organizationId),
                            productPrefs.allowNegativeStock
                          );
                          onNotify(`Productos del Pedido #${sale.number} entregados y descontados de inventario.`);
                        }}
                        className="px-4 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 text-xs font-semibold text-carbon-800 transition cursor-pointer"
                      >
                        Entregar Productos
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          markSaleDelivered(sale.id, false);
                          applySaleStockMovement(
                            sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
                            sale.branch,
                            `Reversión entrega Venta #${sale.number}`,
                            'restore',
                            actorLabel,
                            Boolean(organizationId),
                            productPrefs.allowNegativeStock
                          );
                          onNotify(`Venta #${sale.number} marcada como No Entregada y stock reintegrado.`);
                        }}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-carbon-500 hover:text-amber-800 hover:bg-amber-50 cursor-pointer"
                      >
                        Marcar como No Entregados
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              /* Frictionless inline item editor */
              <div className="p-5 space-y-4">
                <ProductSearchDropdown
                  value={addProdQuery}
                  onChange={setAddProdQuery}
                  placeholder="+ Agregar producto a esta venta por nombre, SKU o código…"
                  items={filteredProductsForAdd}
                  onSelect={(prod) => {
                    const price = getProductPublicPrice(prod);
                    setDraftItems((prev) => {
                      const ex = prev.find((i) => i.productId === prod.id);
                      if (ex) {
                        return prev.map((i) =>
                          i.productId === prod.id ? { ...i, quantity: i.quantity + 1 } : i
                        );
                      }
                      return [
                        ...prev,
                        {
                          productId: prod.id,
                          productName: prod.name,
                          quantity: 1,
                          unitPrice: price,
                          unitCost: prod.cost,
                        },
                      ];
                    });
                    setAddProdQuery('');
                  }}
                />

                <div className="divide-y divide-carbon-100 border border-carbon-200/80 rounded-xl overflow-hidden">
                  {draftItems.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-carbon-900 truncate">{item.productName}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Precio unitario */}
                        <div className="flex items-center rounded-lg border border-carbon-200 bg-carbon-50/50 overflow-hidden w-24">
                          <span className="px-2 text-[11px] text-carbon-400">$</span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            disabled={!priceListsPrefs.allowCustomPrices}
                            value={item.unitPrice}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setDraftItems((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, unitPrice: val } : x))
                              );
                            }}
                            className="w-full py-1.5 pr-2 text-xs font-mono font-semibold bg-transparent focus:outline-none disabled:opacity-60"
                          />
                        </div>

                        {/* Cantidad */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x
                                )
                              )
                            }
                            className="h-7 w-7 rounded-lg border border-carbon-200 flex items-center justify-center hover:bg-carbon-100 cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x))
                              )
                            }
                            className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center hover:bg-emerald-100 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <span className="w-20 text-right text-xs font-bold tabular-nums text-carbon-900">
                          {formatMXN(item.unitPrice * item.quantity)}
                        </span>

                        <button
                          type="button"
                          onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Quitar producto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Descuento inline */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-carbon-700">Descuento ($):</span>
                    <input
                      type="number"
                      step="0.50"
                      min={0}
                      max={draftSubtotal}
                      value={draftDiscount}
                      onChange={(e) => setDraftDiscount(e.target.value)}
                      className="w-28 rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingItems(false)}
                      className="px-3.5 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={draftItems.length === 0}
                      onClick={saveEditedItems}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                    >
                      Guardar cambios ({formatMXN(draftTotal)})
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Subtotal / Descuentos / Total */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-carbon-600">
              <span>Subtotal</span>
              <span className="font-semibold text-carbon-900 tabular-nums">
                {formatMXN(editingItems ? draftSubtotal : sale.subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-carbon-600">
              <span className="inline-flex items-center gap-1">
                Descuentos <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
              </span>
              <span className="font-semibold text-carbon-900 tabular-nums">
                {formatMXN(editingItems ? draftDiscountNum : sale.discount)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2.5 border-t border-carbon-100 text-sm font-extrabold text-carbon-950">
              <span>Total</span>
              <span className="tabular-nums">{formatMXN(editingItems ? draftTotal : sale.total)}</span>
            </div>
          </div>

          {/* Card 3: Historial */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-carbon-950">
              <Clock className="h-4 w-4 text-carbon-500" />
              Historial
            </div>

            {/* Añadir comentario */}
            <form
              onSubmit={handleSendComment}
              className="rounded-xl bg-carbon-50/70 border border-carbon-200/70 p-3 flex items-center gap-3"
            >
              <span className="h-8 w-8 rounded-full bg-sky-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
                {userInitial}
              </span>
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Añadir un Comentario"
                className="flex-1 rounded-xl border border-carbon-200 bg-white px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              {commentText.trim() && (
                <button
                  type="submit"
                  className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  title="Enviar comentario"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            {/* Timeline */}
            <div className="relative pl-6 space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-carbon-200">
              {historyList.map((ev) => {
                const Icon =
                  ev.kind === 'reserve'
                    ? ShoppingCart
                    : ev.kind === 'deliver'
                      ? Truck
                      : ev.kind === 'payment'
                        ? CreditCard
                        : ev.kind === 'comment'
                          ? MessageSquare
                          : ev.kind === 'edit'
                            ? Edit3
                            : PlusCircle;
                return (
                  <div key={ev.id} className="relative flex items-start justify-between gap-3">
                    <span className="absolute -left-6 top-0.5 h-6 w-6 rounded-full bg-white border border-carbon-200 text-sky-600 flex items-center justify-center">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="pl-2">
                      <p className="text-xs font-bold text-carbon-900">{ev.action}</p>
                      <p className="text-[11px] text-carbon-400">
                        {ev.user} en {ev.branch}
                      </p>
                    </div>
                    <span className="text-[11px] text-carbon-400 whitespace-nowrap">
                      {formatShortDate(ev.date)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          {/* Card 1: Estado y Cobro */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-carbon-100 flex items-center justify-between">
              <span className="text-xs font-bold text-carbon-900">Estado</span>
              <span
                className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                  sale.paymentStatus === 'pagada'
                    ? 'bg-emerald-50 text-emerald-700'
                    : sale.paymentStatus === 'deuda_pendiente'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-800'
                }`}
              >
                {sale.paymentStatus === 'pagada'
                  ? 'Pagada'
                  : sale.paymentStatus === 'deuda_pendiente'
                    ? 'Deuda Pendiente'
                    : 'Impaga'}
              </span>
            </div>

            <div className="p-5 space-y-2 text-xs">
              <div className="flex justify-between text-carbon-600">
                <span>Total</span>
                <span className="font-semibold text-carbon-900 tabular-nums">{formatMXN(sale.total)}</span>
              </div>
              <div className="flex justify-between text-carbon-600">
                <span>Abonado</span>
                <span className="font-semibold text-carbon-900 tabular-nums">{formatMXN(sale.paidAmount)}</span>
              </div>
              <div className="flex justify-between font-bold text-amber-700">
                <span>Adeudado</span>
                <span className="tabular-nums">{formatMXN(debt)}</span>
              </div>

              {sale.payments.length > 0 && (
                <div className="pt-3 mt-2 border-t border-carbon-100 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-carbon-400">Pagos registrados</p>
                  {sale.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-[11px] text-carbon-600">
                      <span>
                        {p.method} · {formatShortDate(p.date)}
                      </span>
                      <span className="font-bold text-emerald-700 tabular-nums">{formatMXN(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              {debt > 0 && canCollectOrDeliver && (
                <button
                  type="button"
                  onClick={() => {
                    setPayAmount(debt.toFixed(2));
                    setPayModalOpen(true);
                  }}
                  className="w-full mt-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer transition"
                >
                  Registrar Cobro
                </button>
              )}
            </div>
          </div>

          {/* Card 2: Ficha de Detalles (edición intuitiva sin fricción) */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs divide-y divide-carbon-100 text-xs">
            {/* Factura */}
            <div className="p-4 space-y-1">
              <p className="font-bold text-carbon-900">Factura</p>
              <button
                type="button"
                onClick={() => onOpenInvoiceForSale(sale.id)}
                className="font-semibold text-sky-600 hover:underline cursor-pointer"
              >
                {sale.invoiceId ? 'Ver detalles' : 'Facturar esta venta'}
              </button>
            </div>

            {/* Fecha */}
            <div className="p-4 space-y-1">
              <p className="font-bold text-carbon-900">Fecha</p>
              <p className="text-carbon-600">{formatShortDate(sale.date)}</p>
            </div>

            {/* Sucursal */}
            <div className="p-4 space-y-1">
              <p className="font-bold text-carbon-900">Sucursal</p>
              <p className="text-carbon-600">{sale.branch}</p>
            </div>

            {/* Canal */}
            <div className="p-4 space-y-1">
              <p className="font-bold text-carbon-900">Canal</p>
              <p className="text-carbon-600">{sale.channel}</p>
            </div>

            {/* Cajero */}
            <div className="p-4 space-y-1">
              <p className="font-bold text-carbon-900">Cajero</p>
              <p className="text-carbon-600">{sale.cashier}</p>
            </div>

            {/* Vendedor (edición inline 1 clic) */}
            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-bold text-carbon-900">Vendedor</p>
                {sale.seller && !editingSeller && (
                  <button
                    type="button"
                    onClick={() => setEditingSeller(true)}
                    className="text-[11px] font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Cambiar
                  </button>
                )}
              </div>
              {editingSeller ? (
                <div className="flex items-center gap-1.5">
                  <select
                    autoFocus
                    value={sale.seller || ''}
                    onChange={(e) => {
                      const val = e.target.value || undefined;
                      updateSale(
                        sale.id,
                        { seller: val },
                        val ? `Vendedor asignado: ${val}` : 'Vendedor removido'
                      );
                      setEditingSeller(false);
                      onNotify(val ? `Vendedor "${val}" asignado.` : 'Vendedor removido.');
                    }}
                    className="flex-1 rounded-lg border border-carbon-200 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Sin vendedor</option>
                    {sellerOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setEditingSeller(false)}
                    className="p-1 text-carbon-400 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : sale.seller ? (
                <p className="text-carbon-700 font-medium">{sale.seller}</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingSeller(true)}
                  className="font-semibold text-sky-600 hover:underline cursor-pointer"
                >
                  Asignar Vendedor
                </button>
              )}
            </div>

            {/* Forma de Entrega (edición inline) */}
            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-bold text-carbon-900">Forma de Entrega</p>
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryMethodDraft(sale.deliveryMethod ?? 'retiro');
                    setDeliveryAddrDraft(sale.deliveryAddress ?? '');
                    setEditingDelivery((v) => !v);
                  }}
                  className="p-1 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                  title="Editar forma de entrega"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </div>
              {editingDelivery ? (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDeliveryMethodDraft('retiro')}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        deliveryMethodDraft === 'retiro'
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                          : 'bg-white border-carbon-200 text-carbon-600'
                      }`}
                    >
                      Retiro en Tienda
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryMethodDraft('envio')}
                      className={`py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        deliveryMethodDraft === 'envio'
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                          : 'bg-white border-carbon-200 text-carbon-600'
                      }`}
                    >
                      Envío a Domicilio
                    </button>
                  </div>
                  {deliveryMethodDraft === 'envio' && (
                    <input
                      type="text"
                      value={deliveryAddrDraft}
                      onChange={(e) => setDeliveryAddrDraft(e.target.value)}
                      placeholder="Dirección de entrega..."
                      className="w-full rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs"
                    />
                  )}
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingDelivery(false)}
                      className="px-2.5 py-1 rounded-lg border border-carbon-200 text-[11px] font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSale(
                          sale.id,
                          {
                            deliveryMethod: deliveryMethodDraft,
                            deliveryAddress:
                              deliveryMethodDraft === 'envio' ? deliveryAddrDraft.trim() || undefined : undefined,
                          },
                          `Forma de entrega: ${deliveryMethodDraft === 'envio' ? 'Envío a Domicilio' : 'Retiro en Tienda'}`
                        );
                        setEditingDelivery(false);
                        onNotify('Forma de entrega actualizada.');
                      }}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Guardar
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-carbon-600">
                    {sale.deliveryMethod === 'envio' ? 'Envío a Domicilio' : 'Retiro en Tienda'}
                  </p>
                  {sale.deliveryMethod === 'envio' && sale.deliveryAddress && (
                    <p className="text-[11px] text-carbon-400 mt-0.5">{sale.deliveryAddress}</p>
                  )}
                </div>
              )}
            </div>

            {/* Cliente (edición inline 1 clic) */}
            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-bold text-carbon-900">Cliente</p>
                {sale.customerId && !editingCustomer && (
                  <button
                    type="button"
                    onClick={() => setEditingCustomer(true)}
                    className="text-[11px] font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Cambiar
                  </button>
                )}
              </div>
              {editingCustomer ? (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Buscar cliente..."
                    className="w-full rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs"
                  />
                  <div className="max-h-36 overflow-y-auto divide-y divide-carbon-100 border border-carbon-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        updateSale(
                          sale.id,
                          { customerId: undefined, customerName: 'Público en General' },
                          'Cliente cambiado a Público en General'
                        );
                        setEditingCustomer(false);
                      }}
                      className="w-full px-2.5 py-1.5 text-left text-xs text-carbon-500 hover:bg-carbon-50 cursor-pointer"
                    >
                      Público en General
                    </button>
                    {filteredCustomers.map((c) => {
                      const name = getCustomerFullName(c);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            updateSale(
                              sale.id,
                              { customerId: c.id, customerName: name },
                              `Cliente asignado: ${name}`
                            );
                            setEditingCustomer(false);
                            onNotify(`Cliente "${name}" asignado a Venta #${sale.number}.`);
                          }}
                          className="w-full px-2.5 py-1.5 text-left text-xs font-medium text-carbon-800 hover:bg-emerald-50 flex items-center justify-between cursor-pointer"
                        >
                          <span>{name}</span>
                          {sale.customerId === c.id && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingCustomer(false)}
                    className="text-[11px] text-carbon-400 hover:text-carbon-700 cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              ) : sale.customerId || (sale.customerName && sale.customerName !== 'Público en General') ? (
                <p className="text-sky-700 font-semibold">{sale.customerName}</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingCustomer(true)}
                  className="font-semibold text-sky-600 hover:underline cursor-pointer"
                >
                  Asignar Cliente
                </button>
              )}
            </div>

            {/* Nota (edición inline) */}
            <div className="p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="font-bold text-carbon-900">Nota</p>
                {sale.notes && !editingNote && (
                  <button
                    type="button"
                    onClick={() => {
                      setNoteDraft(sale.notes ?? '');
                      setEditingNote(true);
                    }}
                    className="text-[11px] font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Editar
                  </button>
                )}
              </div>
              {editingNote ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    autoFocus
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Escribe una nota interna o de entrega..."
                    className="w-full rounded-lg border border-carbon-200 px-2.5 py-1.5 text-xs"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingNote(false)}
                      className="px-2.5 py-1 rounded-lg border border-carbon-200 text-[11px] font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateSale(sale.id, { notes: noteDraft.trim() || undefined }, 'Nota actualizada');
                        setEditingNote(false);
                        onNotify('Nota guardada.');
                      }}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Guardar
                    </button>
                  </div>
                </div>
              ) : sale.notes ? (
                <p className="text-carbon-600 whitespace-pre-line">{sale.notes}</p>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNoteDraft('');
                    setEditingNote(true);
                  }}
                  className="font-semibold text-sky-600 hover:underline cursor-pointer"
                >
                  Añadir Nota
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Registrar Cobro */}
      <ResponsiveModal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={`Registrar Cobro · Venta #${sale.number}`}
        subtitle={`Saldo adeudado: ${formatMXN(debt)}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRegisterPayment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Monto a cobrar (MXN)</label>
            <input
              type="number"
              step="0.01"
              min={0.01}
              max={debt}
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm font-mono font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Método de Pago</label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2.5 text-xs font-semibold"
            >
              {enabledPaymentMethods.map((pm) => (
                <option key={pm.id} value={pm.name}>
                  {pm.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Caja Registradora</label>
            <select
              value={payRegister}
              onChange={(e) => setPayRegister(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2.5 text-xs font-semibold"
            >
              {(branchRegisters.length > 0 ? branchRegisters : [{ id: 'def', name: 'Caja Principal' }]).map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPayModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-700 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              Confirmar Cobro
            </button>
          </div>
        </form>
      </ResponsiveModal>

      {/* Modal Registrar Devolución */}
      <ConfirmModal
        open={confirmReturnOpen}
        title={`¿Registrar devolución de Venta #${sale.number}?`}
        message="Se reintegrará el stock entregado al inventario y se registrará la salida de dinero en caja abierta sin alterar cortes históricos."
        confirmLabel="Confirmar Devolución"
        tone="warning"
        onClose={() => setConfirmReturnOpen(false)}
        onConfirm={async () => {
          const res = await returnSale(sale.id, 'Devolución de cliente', resolvedActiveRegisterName);
          setConfirmReturnOpen(false);
          if (!res.ok) {
            onNotify(res.error || 'No se pudo registrar la devolución.');
            return;
          }
          if (sale.deliveryStatus === 'entregada') {
            applySaleStockMovement(
              sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
              sale.branch,
              `Devolución Venta #${sale.number}`,
              'restore',
              undefined,
              Boolean(organizationId)
            );
          }
          onNotify(`Devolución de Venta #${sale.number} registrada correctamente.`);
        }}
      />

      {/* Modal Eliminar Venta */}
      <ConfirmModal
        open={confirmDeleteOpen}
        title={`¿Eliminar Venta #${sale.number}?`}
        message="Esta acción eliminará el registro de la venta de forma permanente."
        confirmLabel="Eliminar"
        tone="danger"
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          const res = await deleteSale(sale.id);
          setConfirmDeleteOpen(false);
          if (!res.ok) {
            onNotify(res.error || 'No se pudo eliminar la venta.');
            return;
          }
          if (sale.deliveryStatus === 'entregada') {
            applySaleStockMovement(
              sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
              sale.branch,
              `Cancelación / Eliminación Venta #${sale.number}`,
              'restore',
              undefined,
              Boolean(organizationId)
            );
          }
          onNotify(`Venta #${sale.number} eliminada${sale.deliveryStatus === 'entregada' ? ' y stock reintegrado' : ''}.`);
          onBack();
        }}
      />
      {/* Autorización Rápida con PIN Master para Cancelar o Devolver Venta */}
      <SupervisorPinModal
        open={pinAction !== null}
        title={
          pinAction === 'cancel'
            ? `Autorizar Cancelación de Venta #${sale.number}`
            : `Autorizar Devolución de Venta #${sale.number}`
        }
        description={`Total: $${sale.total.toFixed(2)} MXN · Sin cerrar la sesión del cajero.`}
        requireReason
        reasonPlaceholder={
          pinAction === 'cancel'
            ? 'Ej. Error en método de pago / cliente canceló'
            : 'Ej. Producto dañado / cambio de talla'
        }
        onCancel={() => setPinAction(null)}
        onAuthorized={async ({ authorizedByName, reason }) => {
          const action = pinAction;
          setPinAction(null);
          if (action === 'return') {
            const res = await returnSale(sale.id, reason || 'Devolución autorizada por supervisor', resolvedActiveRegisterName);
            if (!res.ok) {
              onNotify(res.error || 'No se pudo registrar la devolución.');
              return;
            }
            if (sale.deliveryStatus === 'entregada') {
              applySaleStockMovement(
                sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
                sale.branch,
                `Devolución Venta #${sale.number}`,
                'restore',
                undefined,
                Boolean(organizationId)
              );
            }
            logSecurityEvent({
              branchName: sale.branch,
              registerName: sale.payments[0]?.register || 'Caja Principal',
              action: 'return_sale_master_pin',
              severity: 'warning',
              actorName: actorLabel,
              authorizedByName,
              reason,
              details: { saleNumber: sale.number, total: sale.total },
            });
            onNotify(`Devolución de Venta #${sale.number} autorizada por ${authorizedByName}.`);
          } else if (action === 'cancel') {
            const res = await deleteSale(sale.id);
            if (!res.ok) {
              onNotify(res.error || 'No se pudo cancelar la venta.');
              return;
            }
            if (sale.deliveryStatus === 'entregada') {
              applySaleStockMovement(
                sale.items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
                sale.branch,
                `Cancelación Venta #${sale.number} (Aut: ${authorizedByName})`,
                'restore',
                undefined,
                Boolean(organizationId)
              );
            }
            logSecurityEvent({
              branchName: sale.branch,
              registerName: sale.payments[0]?.register || 'Caja Principal',
              action: 'cancel_sale_master_pin',
              severity: 'critical',
              actorName: actorLabel,
              authorizedByName,
              reason,
              details: { saleNumber: sale.number, total: sale.total },
            });
            onNotify(`Venta #${sale.number} cancelada (autorizó ${authorizedByName}).`);
            onBack();
          }
        }}
      />
    </div>
  );
}
