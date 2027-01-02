import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Palette,
  Settings,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../data/authStore';
import { formatMXN, getProductPublicPrice, useInventory } from '../../data/inventoryStore';
import { useBusiness } from '../../data/businessStore';
import { usePreferences } from '../../data/preferencesStore';
import { ProductAvatar, ResponsiveModal } from '../inventory/ui';

export function OnlineCatalogModule({ onNotify }: { onNotify: (msg: string) => void }) {
  const { organization } = useAuth();
  const { products } = useInventory();
  const { catalogConfig, updateCatalogConfig } = useBusiness();
  const { general, productPrefs, hasPermission } = usePreferences();
  const canToggleCatalog = hasPermission('catalogo.activar');
  const canEditPayments = hasPermission('catalogo.pagos_entregas');

  const effectiveTitle =
    catalogConfig.title && catalogConfig.title !== 'Mi Tienda Principal'
      ? catalogConfig.title
      : general.businessName;

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [titleDraft, setTitleDraft] = useState(effectiveTitle);
  const [subtitleDraft, setSubtitleDraft] = useState(catalogConfig.subtitle);
  const [waDraft, setWaDraft] = useState(catalogConfig.whatsappPhone);
  const [bannerDraft, setBannerDraft] = useState(catalogConfig.bannerColor);

  useEffect(() => {
    setTitleDraft(effectiveTitle);
    setSubtitleDraft(catalogConfig.subtitle);
    setWaDraft(catalogConfig.whatsappPhone);
    setBannerDraft(catalogConfig.bannerColor);
  }, [effectiveTitle, catalogConfig.subtitle, catalogConfig.whatsappPhone, catalogConfig.bannerColor]);

  const visibleCount = products.filter(
    (p) => p.showInCatalog && productPrefs.categoryMeta[p.category]?.showInCatalog !== false
  ).length;
  const hiddenCount = products.length - visibleCount;
  const storePath = organization?.slug ? `/tienda/${organization.slug}` : '/tienda';
  const storeUrl = `${window.location.origin}${storePath}`;

  const togglePayment = (key: keyof typeof catalogConfig.paymentMethods) => {
    if (!canEditPayments) {
      onNotify('No tienes permiso para modificar los medios de pago del catálogo.');
      return;
    }
    updateCatalogConfig({
      paymentMethods: {
        ...catalogConfig.paymentMethods,
        [key]: !catalogConfig.paymentMethods[key],
      },
    });
  };

  const toggleDelivery = (key: keyof typeof catalogConfig.deliveryMethods) => {
    updateCatalogConfig({
      deliveryMethods: {
        ...catalogConfig.deliveryMethods,
        [key]: !catalogConfig.deliveryMethods[key],
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-carbon-950">Catálogo en Línea</h1>
          <p className="text-xs text-carbon-500">
            Tu tienda compartible lista para recibir pedidos por WhatsApp y conectar directo con tus ventas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.open(storePath, '_blank')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Abrir Catálogo
        </button>
      </div>

      {/* Mi Catálogo */}
      <div className="premium-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-sm font-bold text-carbon-950">Mi Catálogo</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-carbon-200/80 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <Globe className="h-5 w-5" />
              </span>
              <div>
                <p className="text-xs font-bold text-carbon-950">Catálogo Público</p>
                <div className="flex items-center gap-3 mt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => window.open(storePath, '_blank')}
                    className="font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Ver
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(storeUrl);
                      onNotify(`Enlace copiado: ${storeUrl}`);
                    }}
                    className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> Copiar Link
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!canToggleCatalog}
              onClick={() => {
                if (!canToggleCatalog) return;
                updateCatalogConfig({ enabled: !catalogConfig.enabled });
              }}
              className={`h-6 w-11 rounded-full transition-colors p-0.5 cursor-pointer disabled:opacity-40 ${
                catalogConfig.enabled ? 'bg-emerald-500' : 'bg-carbon-200'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  catalogConfig.enabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="rounded-xl border border-carbon-200/80 p-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700">
                <Eye className="h-4 w-4" /> {visibleCount} Visible(s)
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-carbon-500">
                <EyeOff className="h-4 w-4" /> {hiddenCount} Oculto(s)
              </span>
            </div>
            <span className="text-[11px] text-carbon-400">Desde Productos</span>
          </div>
        </div>
      </div>

      {/* Pagos y Entregas */}
      <div className="premium-card rounded-2xl p-5 space-y-5">
        <h2 className="font-display text-sm font-bold text-carbon-950">Pagos y Entregas</h2>

        <div className="space-y-2">
          <p className="text-xs font-bold text-carbon-800 flex items-center gap-1.5">
            <CreditCard className="h-3.5 w-3.5 text-emerald-600" /> Medios de Pago
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { k: 'coordinate', l: 'A Coordinar con el Cliente' },
                { k: 'cashOnDelivery', l: 'Contra Entrega' },
                { k: 'cards', l: 'Tarjetas de Débito y Crédito' },
                { k: 'transfer', l: 'Transferencia o Depósito' },
                { k: 'credit', l: 'A Crédito' },
              ] as const
            ).map((opt) => {
              const active = catalogConfig.paymentMethods[opt.k];
              return (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => togglePayment(opt.k)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    active
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                      : 'border-carbon-200 bg-white text-carbon-500'
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                  {opt.l}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-carbon-100">
          <p className="text-xs font-bold text-carbon-800 flex items-center gap-1.5">
            <Truck className="h-3.5 w-3.5 text-emerald-600" /> Formas de Entrega
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { k: 'coordinate', l: 'A Coordinar con el Cliente' },
                { k: 'pickup', l: 'Retiro en Tienda' },
                { k: 'delivery', l: 'Envío a Domicilio' },
              ] as const
            ).map((opt) => {
              const active = catalogConfig.deliveryMethods[opt.k];
              return (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => toggleDelivery(opt.k)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                    active
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                      : 'border-carbon-200 bg-white text-carbon-500'
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                  {opt.l}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-carbon-100 text-xs">
          <p className="font-bold text-carbon-800 flex items-center gap-1.5">
            <Settings className="h-3.5 w-3.5 text-carbon-500" /> Preferencias de Precios y Stock
          </p>
          <label className="flex items-center gap-2 cursor-pointer text-carbon-700">
            <input
              type="checkbox"
              checked={catalogConfig.showStock}
              onChange={(e) => updateCatalogConfig({ showStock: e.target.checked })}
              className="accent-emerald-600"
            />
            Mostrar disponibilidad de stock a los clientes
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-carbon-700">
            <input
              type="checkbox"
              checked={catalogConfig.allowOutOfStockOrders}
              onChange={(e) => updateCatalogConfig({ allowOutOfStockOrders: e.target.checked })}
              className="accent-emerald-600"
            />
            Permitir pedidos de productos agotados (sin stock)
          </label>
        </div>
      </div>

      {/* Personaliza tu Catálogo (Página 62) */}
      <div className="premium-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-carbon-950">Personaliza tu Catálogo</h2>
            <p className="text-xs text-carbon-500">Ajusta textos, portada y WhatsApp de pedidos.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setTitleDraft(catalogConfig.title);
              setSubtitleDraft(catalogConfig.subtitle);
              setWaDraft(catalogConfig.whatsappPhone);
              setBannerDraft(catalogConfig.bannerColor);
              setCustomizeOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
          >
            <Palette className="h-3.5 w-3.5" /> Personalizar
          </button>
        </div>

        {/* Vista previa rápida */}
        <div className="space-y-4">
          <div className={`rounded-2xl bg-gradient-to-br ${catalogConfig.bannerColor} text-white p-6 text-center space-y-2`}>
            {general.logoUrl && (
              <img
                src={general.logoUrl}
                alt={effectiveTitle}
                className="h-12 w-12 mx-auto rounded-xl object-cover ring-2 ring-white/25 bg-white"
              />
            )}
            <p className="font-display text-xl font-extrabold">{effectiveTitle}</p>
            <p className="text-xs text-white/75 max-w-md mx-auto">{catalogConfig.subtitle}</p>
            <span className="inline-flex items-center gap-1.5 mt-2 px-4 py-1.5 rounded-full bg-white text-carbon-950 text-xs font-bold">
              <ShoppingCart className="h-3.5 w-3.5" /> Ver {visibleCount} productos disponibles
            </span>
          </div>

          {/* Productos reales publicados en el catálogo */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {products
              .filter((p) => p.showInCatalog && productPrefs.categoryMeta[p.category]?.showInCatalog !== false)
              .slice(0, 4)
              .map((prod) => (
                <div
                  key={prod.id}
                  className="rounded-xl border border-carbon-200/80 bg-white overflow-hidden flex flex-col"
                >
                  {prod.imageUrl ? (
                    <div className="aspect-[4/3] w-full bg-carbon-100 overflow-hidden">
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="aspect-[4/3] w-full bg-carbon-50 flex items-center justify-center">
                      <ProductAvatar product={prod} size="lg" />
                    </div>
                  )}
                  <div className="p-2.5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 truncate">
                        {prod.category}
                      </p>
                      <p className="text-xs font-bold text-carbon-950 line-clamp-1 mt-0.5">{prod.name}</p>
                    </div>
                    <p className="text-sm font-display font-extrabold text-carbon-950 tabular-nums mt-1.5">
                      {formatMXN(getProductPublicPrice(prod))}
                    </p>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>

      <ResponsiveModal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Personalizar Catálogo Público"
        maxWidth="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => {
              updateCatalogConfig({
                title: titleDraft.trim() || 'Descubre nuestra colección',
                subtitle: subtitleDraft.trim(),
                whatsappPhone: waDraft.replace(/\D/g, ''),
                bannerColor: bannerDraft,
              });
              setCustomizeOpen(false);
              onNotify('Personalización del Catálogo Público guardada.');
            }}
            className="px-4 py-2 rounded-xl bg-carbon-950 text-white text-xs font-bold hover:bg-emerald-600 cursor-pointer"
          >
            Guardar Cambios
          </button>
        }
      >
        <div className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Título de portada</label>
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">Subtítulo</label>
            <input
              type="text"
              value={subtitleDraft}
              onChange={(e) => setSubtitleDraft(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1">WhatsApp para pedidos (con lada, ej. 5255...)</label>
            <input
              type="text"
              value={waDraft}
              onChange={(e) => setWaDraft(e.target.value)}
              className="w-full rounded-xl border border-carbon-200 px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-carbon-700 mb-1.5">Tema visual</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Carbón Esmeralda', val: 'from-carbon-950 via-emerald-950 to-carbon-900' },
                { label: 'Bosque Profundo', val: 'from-emerald-950 via-teal-900 to-carbon-950' },
                { label: 'Obsidiana', val: 'from-zinc-950 via-zinc-900 to-zinc-800' },
              ].map((t) => (
                <button
                  key={t.val}
                  type="button"
                  onClick={() => setBannerDraft(t.val)}
                  className={`p-2.5 rounded-xl border text-[11px] font-bold cursor-pointer ${
                    bannerDraft === t.val ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-carbon-200'
                  }`}
                >
                  <span className={`block h-6 rounded-lg bg-gradient-to-r ${t.val} mb-1.5`} />
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
