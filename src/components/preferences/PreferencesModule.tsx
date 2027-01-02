import { useState } from 'react';
import {
  Banknote,
  Bell,
  Building2,
  Calculator,
  ClipboardList,
  CreditCard,
  FileText,
  Landmark,
  MessageCircle,
  Package,
  Printer,
  Receipt,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Tag,
  Terminal,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  BranchesPrefsView,
  GeneralPrefsView,
  RegistersPrefsView,
  SellersPrefsView,
  UsersPrefsView,
} from './PrefsGeneralAndTeam';
import { ClipPrefsView, DevicesPrefsView, TicketsPrefsView } from './PrefsDevicesAndTickets';
import {
  CustomersPrefsView,
  PriceListsPrefsView,
  ProductsPrefsView,
  QuotesPrefsView,
  SalesPrefsView,
} from './PrefsCommercial';
import {
  BanksPrefsView,
  InvoicingPrefsView,
  NotificationsPrefsView,
  PaymentMethodsPrefsView,
  RechargesPrefsView,
  SubscriptionPrefsView,
  WalletPrefsView,
  WhatsAppPrefsView,
} from './PrefsFinanceAndChannels';
import { CashSecurityPrefsView } from './PrefsCashSecurity';

export type PreferencesTabId =
  | 'general'
  | 'usuarios'
  | 'vendedores'
  | 'dispositivos'
  | 'clip'
  | 'tickets'
  | 'sucursales'
  | 'ventas'
  | 'cotizaciones'
  | 'cajas'
  | 'seguridad_caja'
  | 'productos'
  | 'facturacion'
  | 'listas_precios'
  | 'clientes'
  | 'monedero'
  | 'recargas'
  | 'bancos'
  | 'metodos_pago'
  | 'whatsapp'
  | 'notificaciones'
  | 'suscripcion';

interface PrefNavItem {
  id: PreferencesTabId;
  label: string;
  icon: LucideIcon;
}

const PREF_NAV_ITEMS: PrefNavItem[] = [
  { id: 'general', label: 'General', icon: Settings },
  { id: 'usuarios', label: 'Usuarios', icon: Users },
  { id: 'vendedores', label: 'Vendedores', icon: UserCheck },
  { id: 'dispositivos', label: 'Impresoras y Dispositivos', icon: Printer },
  { id: 'clip', label: 'Terminales Clip', icon: Terminal },
  { id: 'tickets', label: 'Tickets', icon: Receipt },
  { id: 'sucursales', label: 'Sucursales y Almacenes', icon: Building2 },
  { id: 'ventas', label: 'Ventas', icon: TrendingUp },
  { id: 'cotizaciones', label: 'Cotizaciones', icon: ClipboardList },
  { id: 'cajas', label: 'Cajas', icon: Calculator },
  { id: 'seguridad_caja', label: 'Seguridad de Caja', icon: ShieldCheck },
  { id: 'productos', label: 'Productos', icon: Package },
  { id: 'facturacion', label: 'Facturación', icon: FileText },
  { id: 'listas_precios', label: 'Listas de Precios', icon: Tag },
  { id: 'clientes', label: 'Clientes', icon: Users },
  { id: 'monedero', label: 'Monedero Electrónico', icon: Wallet },
  { id: 'recargas', label: 'Recargas y Servicios', icon: Smartphone },
  { id: 'bancos', label: 'Bancos y Tarjetas', icon: Landmark },
  { id: 'metodos_pago', label: 'Métodos de Pago', icon: Banknote },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'notificaciones', label: 'Notificaciones', icon: Bell },
  { id: 'suscripcion', label: 'Mi Suscripción', icon: Rocket },
];

import { usePreferences } from '../../data/preferencesStore';

interface PreferencesModuleProps {
  initialTab?: PreferencesTabId;
  onNotify: (msg: string) => void;
}

export function PreferencesModule({ initialTab = 'general', onNotify }: PreferencesModuleProps) {
  const { activeUser } = usePreferences();
  const [activeTab, setActiveTab] = useState<PreferencesTabId>(initialTab);
  const [editBranchId, setEditBranchId] = useState<string | undefined>(undefined);
  const [navSearch, setNavSearch] = useState('');

  if (activeUser?.role === 'limitado') {
    return (
      <div className="max-w-lg mx-auto my-12 rounded-3xl bg-white border border-carbon-200 p-8 text-center space-y-3 shadow-sm">
        <ShieldCheck className="h-10 w-10 text-amber-500 mx-auto" />
        <h2 className="font-display text-lg font-extrabold text-carbon-950">Acceso restringido a Preferencias</h2>
        <p className="text-xs text-carbon-600 leading-relaxed">
          Solo los usuarios con rol <strong>Propietario</strong> o <strong>Administrador</strong> pueden ver y modificar la configuración del negocio, seguridad de caja, sucursales, facturación o precios.
        </p>
      </div>
    );
  }

  const handleNavigateTab = (tabId: string, payload?: { editBranchId?: string }) => {
    setEditBranchId(payload?.editBranchId);
    setActiveTab(tabId as PreferencesTabId);
  };

  const filteredNav = PREF_NAV_ITEMS.filter((item) => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return true;
    return item.label.toLowerCase().includes(q);
  });

  const renderContent = () => {
    const commonProps = { onNotify, onNavigateTab: handleNavigateTab };
    switch (activeTab) {
      case 'general':
        return <GeneralPrefsView {...commonProps} />;
      case 'usuarios':
        return <UsersPrefsView {...commonProps} />;
      case 'vendedores':
        return <SellersPrefsView {...commonProps} />;
      case 'dispositivos':
        return <DevicesPrefsView {...commonProps} />;
      case 'clip':
        return <ClipPrefsView {...commonProps} />;
      case 'tickets':
        return <TicketsPrefsView {...commonProps} />;
      case 'sucursales':
        return (
          <BranchesPrefsView
            key={`br-${editBranchId ?? 'list'}`}
            {...commonProps}
            initialEditBranchId={editBranchId}
          />
        );
      case 'ventas':
        return <SalesPrefsView {...commonProps} />;
      case 'cotizaciones':
        return <QuotesPrefsView {...commonProps} />;
      case 'cajas':
        return <RegistersPrefsView {...commonProps} />;
      case 'seguridad_caja':
        return <CashSecurityPrefsView {...commonProps} />;
      case 'productos':
        return <ProductsPrefsView {...commonProps} />;
      case 'facturacion':
        return <InvoicingPrefsView {...commonProps} />;
      case 'listas_precios':
        return <PriceListsPrefsView {...commonProps} />;
      case 'clientes':
        return <CustomersPrefsView {...commonProps} />;
      case 'monedero':
        return <WalletPrefsView {...commonProps} />;
      case 'recargas':
        return <RechargesPrefsView {...commonProps} />;
      case 'bancos':
        return <BanksPrefsView {...commonProps} />;
      case 'metodos_pago':
        return <PaymentMethodsPrefsView {...commonProps} />;
      case 'whatsapp':
        return <WhatsAppPrefsView {...commonProps} />;
      case 'notificaciones':
        return <NotificationsPrefsView {...commonProps} />;
      case 'suscripcion':
        return <SubscriptionPrefsView />;
      default:
        return <GeneralPrefsView {...commonProps} />;
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Menú lateral de Preferencias (escritorio) */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden sticky top-20 max-h-[calc(100vh-6.5rem)]">
        <div className="px-4 pt-4 pb-3 border-b border-carbon-100 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-carbon-500">PREFERENCIAS</p>
            <CreditCard className="h-3.5 w-3.5 text-emerald-600 opacity-70" />
          </div>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-carbon-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Filtrar apartado..."
              className="w-full rounded-lg border border-carbon-200 bg-canvas/50 pl-8 pr-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
          {filteredNav.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setEditBranchId(undefined);
                  setActiveTab(item.id);
                }}
                className={`relative w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer flex items-center gap-2.5 ${
                  isActive
                    ? 'bg-emerald-50/80 text-carbon-950 font-bold'
                    : 'text-carbon-600 hover:text-carbon-950 hover:bg-carbon-50 font-medium'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-emerald-600" />
                )}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Selector móvil: píldoras táctiles deslizables + selector completo */}
      <div className="lg:hidden w-full space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {PREF_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setEditBranchId(undefined);
                  setActiveTab(item.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-carbon-950 text-white border-carbon-950 shadow-xs'
                    : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-400'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-emerald-400' : 'text-carbon-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <select
          value={activeTab}
          onChange={(e) => {
            setEditBranchId(undefined);
            setActiveTab(e.target.value as PreferencesTabId);
          }}
          aria-label="Seleccionar sección de Preferencias"
          className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2 text-xs font-semibold text-carbon-800 shadow-xs"
        >
          {PREF_NAV_ITEMS.map((item) => (
            <option key={item.id} value={item.id}>
              Ir a: {item.label}
            </option>
          ))}
        </select>
      </div>

      {/* Contenido de la preferencia activa */}
      <div className="flex-1 min-w-0 w-full max-w-4xl">{renderContent()}</div>
    </div>
  );
}
