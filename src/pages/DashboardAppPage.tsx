import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import { AppShell } from '../components/app/AppShell';
import { DashboardHome, initialTasks, type SetupTask } from '../components/app/DashboardHome';
import { ProductsModule } from '../components/inventory/ProductsModule';
import { StockModule, type StockTab } from '../components/inventory/StockModule';
import { PurchasesModule } from '../components/inventory/PurchasesModule';
import { CustomersModule, type CustomersTab } from '../components/sales/CustomersModule';
import { SalesModule, type SalesHubTab } from '../components/sales/SalesModule';
import { CashAndBankingModule, type CashHubTab } from '../components/finance/CashAndBankingModule';
import { InvoicesModule, ReportsModule, type InvoicesTab } from '../components/finance/InvoicesAndReportsModule';
import { OnlineCatalogModule } from '../components/catalog/OnlineCatalogModule';
import { PreferencesModule, type PreferencesTabId } from '../components/preferences/PreferencesModule';
import { TenantSupportModule } from '../components/support/TenantSupportModule';
import { useAuth } from '../data/authStore';
import { queueOrgConfigPatch } from '../lib/supabaseSync';

export default function DashboardAppPage() {
  const navigate = useNavigate();
  const { organizationId, organization } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSecParam = searchParams.get('section') || 'inicio';
  const initialSaleIdParam = searchParams.get('saleId') || undefined;

  const [activeSection, setActiveSection] = useState(initialSecParam);
  const [viewNonce, setViewNonce] = useState(0);
  const [deepProductId, setDeepProductId] = useState<string | undefined>(undefined);
  const [deepSaleId, setDeepSaleId] = useState<string | undefined>(initialSaleIdParam);
  const [salesQueryPreset, setSalesQueryPreset] = useState('');
  const [quoteCustomerPreset, setQuoteCustomerPreset] = useState<string | undefined>(undefined);
  const [invoiceSalePreset, setInvoiceSalePreset] = useState<string | undefined>(undefined);
  const tasksKey = organizationId ? `puntualpos_setup_tasks_${organizationId}` : 'puntualpos_setup_tasks_v1';
  const [tasks, setTasks] = useState<SetupTask[]>(initialTasks);
  const loadedTasksKeyRef = useRef<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const remoteSetupTasks = (
    (organization as Record<string, any> | null)?.general_config as Record<string, any> | undefined
  )?.setupTasks as Record<string, boolean> | undefined;

  useEffect(() => {
    loadedTasksKeyRef.current = null;
    try {
      const saved = localStorage.getItem(tasksKey);
      const localMap = saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
      // Priorizar checklist sincronizado en Supabase (BD) y mezclar con caché local
      const mergedMap: Record<string, boolean> = { ...localMap, ...(remoteSetupTasks || {}) };
      if (Object.keys(mergedMap).length > 0) {
        setTasks(initialTasks.map((t) => ({ ...t, done: Boolean(mergedMap[t.id]) })));
      } else {
        setTasks(initialTasks);
      }
    } catch {
      setTasks(initialTasks);
    }
    loadedTasksKeyRef.current = tasksKey;
  }, [tasksKey, remoteSetupTasks]);

  useEffect(() => {
    if (loadedTasksKeyRef.current !== tasksKey) return;
    try {
      const map: Record<string, boolean> = {};
      tasks.forEach((t) => {
        map[t.id] = t.done;
      });
      const serialized = JSON.stringify(map);
      const prevLocal = localStorage.getItem(tasksKey);
      localStorage.setItem(tasksKey, serialized);
      // Persistir en Supabase (organizations.general_config.setupTasks) solo cuando cambió
      if (organizationId && prevLocal !== serialized) {
        void queueOrgConfigPatch(
          organizationId,
          'general_config',
          { setupTasks: map },
          'Checklist de configuración inicial'
        );
      }
    } catch {
      // ignore
    }
  }, [tasks, tasksKey, organizationId]);

  useEffect(() => {
    const sec = searchParams.get('section');
    const saleId = searchParams.get('saleId');
    if (sec) {
      setActiveSection(sec);
      if (saleId) setDeepSaleId(saleId);
      setViewNonce((n) => n + 1);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const showNotice = (msg: string) => setToast(msg);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleToggleTask = (id: string) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const handleDismissTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const openSection = (sec: string) => {
    if (sec === 'ventas:Punto de Venta') {
      navigate('/app/pos');
      return;
    }
    setDeepProductId(undefined);
    setDeepSaleId(undefined);
    setSalesQueryPreset('');
    setQuoteCustomerPreset(undefined);
    setInvoiceSalePreset(undefined);
    setActiveSection(sec);
    setViewNonce((n) => n + 1);
  };

  const goToProduct = (productId: string) => {
    setDeepProductId(productId);
    setActiveSection('productos:Detalle');
    setViewNonce((n) => n + 1);
  };

  const pendingTasksCount = tasks.filter((t) => !t.done).length;

  const renderMainContent = () => {
    // 1. PRODUCTOS
    if (activeSection === 'productos' || activeSection.startsWith('productos:') || activeSection === 'accion:producto') {
      const sub = activeSection.split(':')[1] || '';
      const initialSubView =
        activeSection === 'accion:producto'
          ? 'create_quick'
          : sub === 'Kits y paquetes'
            ? 'kits'
            : sub === 'Etiquetas'
              ? 'labels'
              : sub === 'Entradas y salidas'
                ? 'kardex'
                : sub === 'Detalle' && deepProductId
                  ? 'detail'
                  : 'list';

      return (
        <ProductsModule
          key={`prod-${activeSection}-${viewNonce}`}
          initialSubView={initialSubView}
          initialProductId={deepProductId}
          onNotify={showNotice}
        />
      );
    }

    // 2. EXISTENCIAS
    if (activeSection === 'existencias' || activeSection.startsWith('existencias:')) {
      const sub = activeSection.split(':')[1] || '';
      const initialTab: StockTab =
        sub === 'Traspasos'
          ? 'traspasos'
          : sub === 'Ajustes y conteos'
            ? 'ajustes'
            : sub === 'Fabricación'
              ? 'fabricacion'
              : 'stock';

      return (
        <StockModule
          key={`stock-${activeSection}-${viewNonce}`}
          initialTab={initialTab}
          onNotify={showNotice}
          onGoToProduct={goToProduct}
        />
      );
    }

    // 3. COMPRAS, GASTOS, XML Y PROVEEDORES
    if (
      activeSection === 'compras' ||
      activeSection.startsWith('compras:') ||
      activeSection === 'gastos' ||
      activeSection === 'accion:compra'
    ) {
      const sub = activeSection.split(':')[1] || '';
      return (
        <PurchasesModule
          key={`pur-${activeSection}-${viewNonce}`}
          initialTab={sub === 'Proveedores' ? 'proveedores' : 'compras'}
          initialTypeFilter={activeSection === 'gastos' ? 'gasto' : ''}
          initialAction={
            activeSection === 'accion:compra'
              ? 'new_purchase'
              : sub === 'Importar factura XML'
                ? 'import_xml'
                : undefined
          }
          onNotify={showNotice}
          onGoToProduct={goToProduct}
        />
      );
    }

    // 4. CLIENTES, COBRANZA, PORTAL Y MONEDERO
    if (
      activeSection === 'clientes' ||
      activeSection.startsWith('clientes:') ||
      activeSection === 'cobranza' ||
      activeSection === 'accion:cliente'
    ) {
      const sub = activeSection.split(':')[1] || '';
      const initialTab: CustomersTab =
        activeSection === 'cobranza'
          ? 'cobranza'
          : sub === 'Portal de clientes'
            ? 'portal'
            : sub === 'Monedero y lealtad'
              ? 'monedero'
              : 'directorio';

      return (
        <CustomersModule
          key={`cust-${activeSection}-${viewNonce}`}
          initialTab={initialTab}
          onNotify={showNotice}
          onOpenPosWithCustomer={(cid) => navigate(`/app/pos?customerId=${cid}`)}
          onCreateQuoteForCustomer={(cid) => {
            setQuoteCustomerPreset(cid);
            setActiveSection('cotizaciones');
            setViewNonce((n) => n + 1);
          }}
          onOpenSalesForCustomer={(name) => {
            setSalesQueryPreset(name);
            setActiveSection('pedidos');
            setViewNonce((n) => n + 1);
          }}
          onOpenFiscalConfig={() => openSection('facturas:Sellos CSD')}
        />
      );
    }

    // 5. VENTAS, PEDIDOS, COTIZACIONES Y PROMOCIONES
    if (activeSection === 'pedidos' || activeSection === 'cotizaciones' || activeSection === 'promociones') {
      const initialTab: SalesHubTab =
        activeSection === 'cotizaciones'
          ? 'cotizaciones'
          : activeSection === 'promociones'
            ? 'promociones'
            : 'ventas';

      return (
        <SalesModule
          key={`sales-${activeSection}-${deepSaleId ?? 'list'}-${viewNonce}`}
          initialTab={initialTab}
          initialSalesQuery={salesQueryPreset}
          initialSaleId={deepSaleId}
          initialQuoteCustomerId={quoteCustomerPreset}
          onNotify={showNotice}
          onOpenPos={(mode) => navigate(`/app/pos?mode=${mode}`)}
          onOpenInvoiceForSale={(saleId) => {
            setInvoiceSalePreset(saleId);
            setActiveSection('facturas:Facturas emitidas');
            setViewNonce((n) => n + 1);
          }}
        />
      );
    }

    // 6. CATÁLOGO EN LÍNEA
    if (activeSection === 'canales' || activeSection.startsWith('canales:')) {
      return <OnlineCatalogModule onNotify={showNotice} />;
    }

    // 7. CAJA, CORTES, MOVIMIENTOS, CONCILIACIÓN Y MÉTODOS DE PAGO
    if (
      activeSection === 'cortes' ||
      activeSection.startsWith('cortes:') ||
      activeSection === 'terminal' ||
      activeSection.startsWith('terminal:') ||
      activeSection === 'accion:corte'
    ) {
      const sub = activeSection.split(':')[1] || '';
      const initialTab: CashHubTab =
        sub === 'Cortes históricos'
          ? 'cortes'
          : sub === 'Movimientos de dinero'
            ? 'movimientos'
            : activeSection === 'terminal' || sub === 'Conciliación bancaria'
              ? 'conciliacion'
              : sub === 'Métodos de pago'
                ? 'metodos'
                : 'caja';

      return (
        <CashAndBankingModule
          key={`cash-${activeSection}-${viewNonce}`}
          initialTab={initialTab}
          onNotify={showNotice}
        />
      );
    }

    // 8. FACTURACIÓN CFDI Y FACTURAS GLOBALES
    if (activeSection === 'facturas' || activeSection.startsWith('facturas:') || activeSection === 'accion:factura') {
      const sub = activeSection.split(':')[1] || '';
      const initialTab: InvoicesTab =
        sub === 'Factura global' ? 'globales' : sub === 'Sellos CSD' ? 'csd' : 'emitidas';

      return (
        <InvoicesModule
          key={`inv-${activeSection}-${viewNonce}`}
          initialTab={initialTab}
          initialSaleIdToInvoice={invoiceSalePreset}
          onNotify={showNotice}
          onOpenPosNewSale={() => navigate('/app/pos')}
        />
      );
    }

    // 9. FINANZAS Y REPORTES
    if (activeSection === 'finanzas') {
      return <ReportsModule onNotify={showNotice} />;
    }

    // 10. PREFERENCIAS Y CONFIGURACIÓN DE EMPRESA
    if (
      activeSection === 'preferencias' ||
      activeSection.startsWith('preferencias:') ||
      activeSection === 'sucursales'
    ) {
      const subTab = (
        activeSection === 'sucursales'
          ? 'sucursales'
          : activeSection.split(':')[1] || 'general'
      ) as PreferencesTabId;
      return (
        <PreferencesModule
          key={`pref-${activeSection}-${viewNonce}`}
          initialTab={subTab}
          onNotify={showNotice}
        />
      );
    }

    // 10.5 SOPORTE Y SUGERENCIAS (CRM CLIENTE AISLADO POR TENANT)
    if (activeSection === 'sugerencias') {
      return <TenantSupportModule onNotify={showNotice} />;
    }

    // 11. INICIO (Dashboard)
    return (
      <DashboardHome
        tasks={tasks}
        onToggleTask={handleToggleTask}
        onDismissTask={handleDismissTask}
        onQuickAction={(label) => {
          const low = label.toLowerCase();
          if (label === 'Nueva Venta') return navigate('/app/pos');
          if (low.includes('gestionar pedidos') || low.includes('pedido')) return openSection('pedidos');
          if (low.includes('reporte') || low.includes('finanzas')) return openSection('finanzas');
          if (low.includes('pedir') || low.includes('compra')) return openSection('accion:compra');
          if (low.includes('cupón') || low.includes('cupon')) return openSection('promociones');
          if (low.includes('ajustar')) return openSection('productos:Catálogo');
          if (low.includes('recordar') || low.includes('cobranza')) return openSection('cobranza');
          if (low.includes('timbrar') || low.includes('global')) return openSection('facturas:Factura global');
          if (low.includes('factura')) return openSection('facturas:Facturas emitidas');
          if (low.includes('producto')) return openSection('accion:producto');
          if (low.includes('gasto')) return openSection('gastos');
          if (low.includes('cliente')) return openSection('clientes:Directorio');
          if (low.includes('corte')) return openSection('cortes:Caja actual');
          showNotice(`Acción "${label}" completada.`);
        }}
      />
    );
  };

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={openSection}
      pendingTasksCount={pendingTasksCount}
      onOpenNewSale={() => navigate('/app/pos')}
    >
      {toast && (
        <div className="mb-5 rounded-xl bg-emerald-950 ring-1 ring-emerald-500/30 text-white px-4 py-3 text-xs flex items-center justify-between gap-3 shadow-lg shadow-carbon-950/20">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="font-medium">{toast}</span>
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-300/70 hover:text-white cursor-pointer"
            aria-label="Cerrar notificación"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {renderMainContent()}
    </AppShell>
  );
}
