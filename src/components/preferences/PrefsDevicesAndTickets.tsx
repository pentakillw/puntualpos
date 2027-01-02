import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Barcode,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crown,
  Download,
  Droplets,
  Globe,
  Printer,
  Scale,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../data/authStore';
import { uploadPublicAsset } from '../../lib/supabaseStorage';
import {
  buildConfiguredTicketHtml,
  TICKET_TEMPLATES,
  usePreferences,
  WHITE_LABEL_MONTHLY_PRICE_MXN,
  type TicketTemplateId,
} from '../../data/preferencesStore';
import {
  formatMXN,
  getProductPublicPrice,
  openThermalTicketDocument,
  useInventory,
} from '../../data/inventoryStore';
import type { PrefSectionProps } from './PrefsGeneralAndTeam';

/* ================================================================== */
/* 1. IMPRESORAS Y DISPOSITIVOS                                       */
/* ================================================================== */

type DeviceSubView = 'menu' | 'printer' | 'drawer' | 'scanner' | 'scale';

export function DevicesPrefsView({ onNotify }: PrefSectionProps) {
  const { devices, updateDevices } = usePreferences();
  const { products } = useInventory();
  const [subView, setSubView] = useState<DeviceSubView>('menu');
  const [openFaq, setOpenFaq] = useState<string | null>('not_recognized');
  const [scanInput, setScanInput] = useState(devices.lastScannedBarcode || '');

  const matchedProduct = scanInput.trim()
    ? products.find(
        (p) =>
          p.barcode.toLowerCase() === scanInput.trim().toLowerCase() ||
          p.sku.toLowerCase() === scanInput.trim().toLowerCase()
      )
    : undefined;

  const handleInstallManager = () => {
    updateDevices({ deviceManagerInstalled: true });
    onNotify('Administrador de Dispositivos de PuntualPOS instalado y detectado en red local.');
  };

  const renderDeviceManagerBanner = (forWhat: string) => (
    <div className="space-y-2.5">
      <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2.5 text-[11px] text-emerald-900 flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
        <span>
          <strong>Configuración local de esta estación (PC/Caja):</strong> los ajustes de impresora, cajón, lector,
          báscula y terminal Clip se guardan únicamente en este equipo sin sobrescribir otras cajas.
        </span>
      </div>
      <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-carbon-800">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <p>
              Para {forWhat} puedes imprimir directamente desde el navegador o usar el puente local ESC/POS{' '}
              <strong className="font-bold">Administrador de Dispositivos de PuntualPOS</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={handleInstallManager}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> {devices.deviceManagerInstalled ? 'Verificar puente' : 'Activar puente local'}
          </button>
        </div>
        <p className="text-[11px] text-carbon-600 pl-6">
          Una vez instalado, asegúrate de activar en Chrome la opción{' '}
          <strong className="font-semibold">“Acceso a la red local”</strong> en el ícono de configuración del sitio y
          refrescar la página.
        </p>
      </div>
    </div>
  );

  const renderFaqCard = () => (
    <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-carbon-100">
        <h3 className="text-xs font-bold text-carbon-900">Ayuda</h3>
      </div>
      <div className="p-5 space-y-3">
        <p className="text-xs font-bold text-carbon-800">Preguntas Frecuentes</p>

        <div className="divide-y divide-carbon-100 border border-carbon-100 rounded-xl overflow-hidden">
          <div>
            <button
              type="button"
              onClick={() => setOpenFaq(openFaq === 'install' ? null : 'install')}
              className="w-full px-4 py-3 text-left flex items-center justify-between text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
            >
              <span>¿Cómo instalo el Administrador de Dispositivos?</span>
              <ChevronDown
                className={`h-4 w-4 text-carbon-400 transition-transform ${openFaq === 'install' ? 'rotate-180' : ''}`}
              />
            </button>
            {openFaq === 'install' && (
              <div className="px-4 pb-3.5 text-xs text-carbon-600 space-y-1.5">
                <p>Pasos de instalación:</p>
                <ol className="list-decimal pl-5 space-y-1">
                  <li>Descarga el instalador desde el botón superior.</li>
                  <li>Abre el archivo “PuntualPOS - Administrador de Dispositivos”.</li>
                  <li>Sigue los pasos indicados en el instalador.</li>
                  <li>¡Listo! Ya puedes conectar tus dispositivos en PuntualPOS.</li>
                </ol>
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setOpenFaq(openFaq === 'not_recognized' ? null : 'not_recognized')}
              className="w-full px-4 py-3 text-left flex items-center justify-between text-xs font-semibold text-carbon-800 hover:bg-carbon-50 cursor-pointer"
            >
              <span>¿Qué hago si ya instalé el administrador pero PuntualPOS no lo reconoce?</span>
              <ChevronDown
                className={`h-4 w-4 text-carbon-400 transition-transform ${
                  openFaq === 'not_recognized' ? 'rotate-180' : ''
                }`}
              />
            </button>
            {openFaq === 'not_recognized' && (
              <div className="px-4 pb-3.5 text-xs text-carbon-600 space-y-1.5">
                <p>Para que PuntualPOS pueda conectarse a tus dispositivos el Administrador de Dispositivos debe estar abierto.</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Opción 1: Busca en tu menú de inicio el Administrador de Dispositivos y ábrelo.</li>
                  <li>Opción 2: Si no encuentras el Administrador de Dispositivos en tu computadora, te recomendamos volver a descargarlo e instalarlo.</li>
                </ul>
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-carbon-500 pt-1">
          Si tienes problemas, escríbenos a nuestro WhatsApp:{' '}
          <span className="font-semibold text-sky-600">+52 55 7437 2464</span>
        </p>
      </div>
    </div>
  );

  if (subView === 'printer') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Impresora de Tickets</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Dispositivo</h3>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Printer className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-carbon-900">Mi Impresora de Tickets</p>
                  <p className="text-xs text-carbon-500">
                    {devices.printerConnected ? `Conectada · ${devices.printerName}` : 'Sin conectar'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {devices.printerConnected ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onNotify('Ticket de prueba enviado a ' + devices.printerName)}
                      className="px-3 py-1.5 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
                    >
                      Imprimir prueba
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDevices({ printerConnected: false });
                        onNotify('Impresora desconectada.');
                      }}
                      className="px-3 py-1.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      Desconectar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      updateDevices({ deviceManagerInstalled: true, printerConnected: true });
                      onNotify('Impresora térmica conectada correctamente.');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Conectar impresora
                  </button>
                )}
              </div>
            </div>

            {!devices.printerConnected && renderDeviceManagerBanner('imprimir')}
          </div>
        </div>

        {renderFaqCard()}
      </div>
    );
  }

  if (subView === 'drawer') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Cajón de Dinero</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Dispositivo</h3>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <Archive className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-carbon-900">Mi Cajón de Dinero</p>
                <p className="text-xs text-carbon-500">
                  {devices.printerConnected ? 'Vinculado por puerto RJ11 a tu impresora' : 'Requiere impresora conectada'}
                </p>
              </div>
            </div>

            {!devices.printerConnected ? (
              <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-carbon-800">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  <p>
                    Para conectar tu cajón primero <strong className="font-bold">debes tener una impresora conectada</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubView('printer')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Conectar Impresora
                </button>
              </div>
            ) : (
              <div className="space-y-3 pt-2 border-t border-carbon-100">
                <label className="flex items-center gap-2.5 text-xs font-medium text-carbon-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={devices.cashDrawerAutoOpen}
                    onChange={(e) => {
                      updateDevices({ cashDrawerAutoOpen: e.target.checked });
                      onNotify('Preferencia de cajón de dinero actualizada.');
                    }}
                    className="accent-emerald-600 rounded"
                  />
                  <span>Abrir cajón automáticamente al finalizar una venta en efectivo</span>
                </label>
                <button
                  type="button"
                  onClick={() => onNotify('Pulso de apertura enviado al cajón de dinero.')}
                  className="px-3.5 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
                >
                  Probar apertura de cajón
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (subView === 'scanner') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Lectora de Códigos</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Dispositivo</h3>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <Barcode className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-carbon-900">Mi Lectora de Códigos</p>
                <p className="text-xs text-carbon-500">Compatible con cualquier lectora USB o Bluetooth (modo teclado).</p>
              </div>
            </div>

            <div className="pt-2 border-t border-carbon-100 space-y-2">
              <label className="block text-xs font-semibold text-carbon-700">
                Escanea un código de barras y verifica tu lectora
              </label>
              <input
                type="text"
                value={scanInput}
                onChange={(e) => {
                  setScanInput(e.target.value);
                  updateDevices({ lastScannedBarcode: e.target.value });
                }}
                placeholder="000000000000"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              {scanInput.trim() && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                    matchedProduct
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-carbon-50 border border-carbon-200 text-carbon-600'
                  }`}
                >
                  <CheckCircle2 className={`h-4 w-4 shrink-0 ${matchedProduct ? 'text-emerald-600' : 'text-carbon-400'}`} />
                  {matchedProduct ? (
                    <span>
                      ¡Lectura exitosa! Producto encontrado: <strong>{matchedProduct.name}</strong> (
                      {formatMXN(getProductPublicPrice(matchedProduct))})
                    </span>
                  ) : (
                    <span>
                      Código leído: <strong className="font-mono">{scanInput.trim()}</strong> (no coincide con un producto
                      actual; prueba con <button type="button" onClick={() => setScanInput(products[0]?.barcode || '')} className="underline font-semibold text-emerald-700 cursor-pointer">{products[0]?.barcode}</button>)
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {renderFaqCard()}
      </div>
    );
  }

  if (subView === 'scale') {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="font-display text-xl font-bold text-carbon-950">Báscula</h2>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Dispositivo</h3>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                  <Scale className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-carbon-900">Mi Báscula</p>
                  <p className="text-xs text-carbon-500">
                    {devices.scaleConnected ? `Conectada · ${devices.scaleModel}` : 'Sin conectar'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  updateDevices({ scaleConnected: !devices.scaleConnected, deviceManagerInstalled: true });
                  onNotify(devices.scaleConnected ? 'Báscula desconectada.' : 'Báscula conectada y lista para granel.');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  devices.scaleConnected
                    ? 'border border-rose-200 text-rose-600 hover:bg-rose-50'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {devices.scaleConnected ? 'Desconectar' : 'Conectar báscula'}
              </button>
            </div>
            {!devices.scaleConnected && renderDeviceManagerBanner('conectar tu báscula')}
          </div>
        </div>

        {renderFaqCard()}
      </div>
    );
  }

  const rows: { id: DeviceSubView; label: string; status: string; icon: typeof Printer }[] = [
    {
      id: 'printer',
      label: 'Impresora de Tickets',
      status: devices.printerConnected ? 'Conectada' : 'Sin conectar',
      icon: Printer,
    },
    {
      id: 'drawer',
      label: 'Cajón de Dinero',
      status: devices.printerConnected ? 'Listo' : 'Requiere impresora',
      icon: Archive,
    },
    { id: 'scanner', label: 'Lectora de Códigos', status: 'Plug & Play', icon: Barcode },
    {
      id: 'scale',
      label: 'Báscula',
      status: devices.scaleConnected ? 'Conectada' : 'Sin conectar',
      icon: Scale,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Mis Dispositivos</h2>
        <p className="text-xs text-carbon-500 mt-0.5">
          Conecta impresoras térmicas, cajones de dinero, lectoras de códigos y básculas a tu Punto de Venta.
        </p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Mis Dispositivos</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {rows.map((r) => {
            const Icon = r.icon;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSubView(r.id)}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-carbon-50/70 transition text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-semibold text-carbon-900">{r.label}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] font-medium text-carbon-400">{r.status}</span>
                  <ChevronRight className="h-4 w-4 text-carbon-400" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 2. TERMINALES CLIP                                                 */
/* ================================================================== */

export function ClipPrefsView({ onNotify }: PrefSectionProps) {
  const { clip, updateClip } = usePreferences();
  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState(clip.accountEmail || '');
  const [serial, setSerial] = useState(clip.terminalSerial || 'CLP-948201');

  useEffect(() => {
    setEmail(clip.accountEmail || '');
    setSerial(clip.terminalSerial || 'CLP-948201');
  }, [clip.accountEmail, clip.terminalSerial]);

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    updateClip({ connected: true, accountEmail: email.trim(), terminalSerial: serial.trim() });
    setModalOpen(false);
    onNotify('Cuenta Clip vinculada correctamente. Ya puedes enviar cobros a tu terminal.');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-carbon-950">Clip</h2>
        <p className="text-xs text-carbon-500 mt-0.5">Vincula tu cuenta Clip para gestionar tus cobros y terminales.</p>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="h-11 w-11 rounded-xl bg-orange-500 text-white font-display font-extrabold text-sm flex items-center justify-center shadow-sm">
            clip
          </span>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-carbon-900">Mi Cuenta Clip</p>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                  clip.connected ? 'bg-emerald-50 text-emerald-700' : 'bg-carbon-100 text-carbon-500'
                }`}
              >
                {clip.connected ? 'Conectada' : 'Sin conectar'}
              </span>
            </div>
            {clip.connected && (
              <p className="text-xs text-carbon-500 mt-0.5">
                {clip.accountEmail} · Terminal {clip.terminalSerial || 'Vinculada'}
              </p>
            )}
          </div>
        </div>

        {clip.connected ? (
          <button
            type="button"
            onClick={() => {
              updateClip({ connected: false });
              onNotify('Cuenta Clip desconectada.');
            }}
            className="px-4 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            Desconectar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            Conectar a Clip
          </button>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConnect}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">Conectar cuenta Clip</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Email de tu cuenta Clip</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="negocio@ejemplo.com"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                  Número de serie de terminal (opcional)
                </label>
                <input
                  type="text"
                  value={serial}
                  onChange={(e) => setSerial(e.target.value)}
                  placeholder="CLP-948201"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                Vincular Clip
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 3. TICKETS E IMPRESIÓN                                             */
/* ================================================================== */

export function TicketsPrefsView({ onNotify }: PrefSectionProps) {
  const { organizationId } = useAuth();
  const { general, tickets, activeBranchName, activeUser, updateGeneral, updateTickets } = usePreferences();
  const [editingName, setEditingName] = useState(false);
  const [bizNameDraft, setBizNameDraft] = useState(general.businessName);
  const [editingAddr, setEditingAddr] = useState(false);
  const [whiteLabelConfirmOpen, setWhiteLabelConfirmOpen] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBizNameDraft(general.businessName);
  }, [general.businessName]);

  const activeTemplateId: TicketTemplateId = tickets.templateId ?? 'ejecutivo_limpio';
  const activePaperWidth: 58 | 80 = tickets.paperWidthMm ?? 80;
  const activeTemplateDef =
    TICKET_TEMPLATES.find((t) => t.id === activeTemplateId) ?? TICKET_TEMPLATES[2];

  const addressComplete = Boolean(tickets.addressStreet.trim() && tickets.addressCity.trim());
  const fullAddress = [
    tickets.addressStreet,
    tickets.addressNumber,
    tickets.addressCity,
    tickets.addressPostalCode ? `CP ${tickets.addressPostalCode}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const handleTicketLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (organizationId) {
      const res = await uploadPublicAsset(organizationId, 'logos', file);
      if (res.ok && res.url) {
        updateTickets({ ticketLogoUrl: res.url });
        onNotify('Logo del ticket actualizado.');
      } else {
        // Nunca inflar organizations.tickets_config JSONB con Base64 cuando falla Storage/Cloudinary
        onNotify(res.error || 'No se pudo subir el logo del ticket. Intenta de nuevo.');
      }
      return;
    }
    // Solo en modo demo local (sin Supabase) se permite Data URL en memoria
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl) {
        updateTickets({ ticketLogoUrl: dataUrl });
        onNotify('Logo del ticket actualizado.');
      }
    };
    reader.readAsDataURL(file);
  };

  const previewHtml = buildConfiguredTicketHtml({
    general,
    tickets: { ...tickets, printDuplicate: false },
    folio: '#1',
    branchName: activeBranchName || 'Centro',
    registerName: 'Principal',
    sellerName: activeUser ? activeUser.firstName : 'Daniel',
    customerName: 'Público en General',
    methodLabel: 'Efectivo',
    items: [
      { name: 'Jabón Artesanal', quantity: 1, unitPrice: 25.0 },
      { name: 'Café Soluble 200g', quantity: 1, unitPrice: 108.9 },
    ],
    subtotal: 133.9,
    discount: 0,
    total: 133.9,
    paidAmount: 150.0,
    change: 16.1,
  });

  const inkBadgeClass = (level: (typeof TICKET_TEMPLATES)[number]['inkLevel']) => {
    switch (level) {
      case 'muy_bajo':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'bajo':
        return 'bg-teal-50 text-teal-800 border-teal-200';
      case 'equilibrado':
        return 'bg-sky-50 text-sky-800 border-sky-200';
      case 'medio':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'alto':
        return 'bg-rose-50 text-rose-800 border-rose-200';
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Tickets e Impresión</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Elige tu plantilla según consumo de tinta/calor térmico, personaliza textos y configura Marca Blanca.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            openThermalTicketDocument(`Prueba de Ticket (${activeTemplateDef.name})`, previewHtml, {
              paperWidthMm: activePaperWidth,
              autoPrint: false,
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-xs font-bold shadow-xs transition cursor-pointer"
        >
          <Printer className="h-3.5 w-3.5" /> Probar Impresión ({activePaperWidth}mm)
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
        <div className="xl:col-span-2 space-y-5">
          {/* 1. Plantillas de Ticket por Consumo de Tinta / Calor Térmico */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="h-4 w-4 text-emerald-600" />
                <h3 className="text-xs font-bold text-carbon-900">
                  Plantillas de Ticket (Clasificadas por Consumo de Tinta / Calor Térmico)
                </h3>
              </div>
              <div className="inline-flex items-center gap-1 rounded-lg bg-carbon-100 p-0.5 text-[11px]">
                {([80, 58] as const).map((mm) => (
                  <button
                    key={mm}
                    type="button"
                    onClick={() => {
                      updateTickets({ paperWidthMm: mm });
                      onNotify(`Ancho de rollo configurado en ${mm}mm.`);
                    }}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      activePaperWidth === mm
                        ? 'bg-white text-carbon-950 shadow-xs'
                        : 'text-carbon-500 hover:text-carbon-900'
                    }`}
                  >
                    Rollo {mm}mm
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-3">
              {TICKET_TEMPLATES.map((tpl) => {
                const selected = activeTemplateId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    onClick={() => {
                      updateTickets({ templateId: tpl.id });
                      onNotify(`Plantilla "${tpl.name}" aplicada a tus tickets.`);
                    }}
                    className={`rounded-2xl border p-4 transition-all cursor-pointer ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50/35 ring-2 ring-emerald-500/20'
                        : 'border-carbon-200 hover:border-carbon-300 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-0.5 h-5 w-5 rounded-full flex items-center justify-center border shrink-0 ${
                            selected
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-carbon-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="h-3 w-3" />}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-extrabold text-carbon-950">{tpl.name}</p>
                            {tpl.recommended && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-carbon-950 text-white text-[10px] font-bold">
                                <Sparkles className="h-2.5 w-2.5 text-emerald-400" /> Recomendada
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-carbon-500 mt-0.5">{tpl.tagline}</p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${inkBadgeClass(
                            tpl.inkLevel
                          )}`}
                        >
                          {tpl.inkLabel}
                        </span>
                        <div className="flex items-center gap-0.5" title={`Nivel de tinta/calor: ${tpl.inkScore}/5`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <span
                              key={n}
                              className={`h-1.5 w-4 rounded-full ${
                                n <= tpl.inkScore
                                  ? tpl.inkScore <= 2
                                    ? 'bg-emerald-500'
                                    : tpl.inkScore === 3
                                      ? 'bg-sky-500'
                                      : tpl.inkScore === 4
                                        ? 'bg-amber-500'
                                        : 'bg-rose-500'
                                  : 'bg-carbon-200'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-carbon-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="space-y-1">
                        <p className="font-bold text-emerald-800">Beneficios</p>
                        {tpl.benefits.map((b, i) => (
                          <p key={i} className="text-carbon-600 flex items-start gap-1.5">
                            <span className="text-emerald-600 font-bold">✓</span>
                            <span>{b}</span>
                          </p>
                        ))}
                      </div>
                      <div className="space-y-1">
                        <p className="font-bold text-amber-800">Consideraciones</p>
                        {tpl.considerations.map((c, i) => (
                          <p key={i} className="text-carbon-500 flex items-start gap-1.5">
                            <span className="text-amber-500 font-bold">•</span>
                            <span>{c}</span>
                          </p>
                        ))}
                        <p className="text-[10px] font-semibold text-carbon-400 pt-0.5">
                          {tpl.paperSavingsLabel}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Marca Blanca / Logo de PuntualPOS ($110 MXN/mes IVA incluido) */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-500" />
                <h3 className="text-xs font-bold text-carbon-900">Marca de PuntualPOS en Tickets (Marca Blanca)</h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  !general.showPuntualBrand
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-carbon-100 text-carbon-600'
                }`}
              >
                {!general.showPuntualBrand
                  ? `Marca Blanca Activa (+$${WHITE_LABEL_MONTHLY_PRICE_MXN}/mes IVA incl.)`
                  : 'Con marca PuntualPOS (Incluido · $0)'}
              </span>
            </div>

            <div className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-carbon-900">
                    Quitar logo y pie de página de PuntualPOS
                  </p>
                  <p className="text-[11px] text-carbon-500 leading-relaxed max-w-md">
                    Tu ticket y Portal de Clientes se mostrarán 100% con la identidad de tu negocio, sin menciones a PuntualPOS.
                    Este complemento tiene un costo adicional de{' '}
                    <strong className="text-carbon-900">
                      ${WHITE_LABEL_MONTHLY_PRICE_MXN} MXN/mes (IVA incluido)
                    </strong>{' '}
                    en tu suscripción mensual.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (general.showPuntualBrand) {
                      setWhiteLabelConfirmOpen(true);
                    } else {
                      updateGeneral({ showPuntualBrand: true });
                      onNotify('Marca de PuntualPOS restaurada en tickets (sin costo extra).');
                    }
                  }}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition cursor-pointer ${
                    !general.showPuntualBrand
                      ? 'border border-carbon-200 bg-white text-carbon-700 hover:bg-carbon-50'
                      : 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm'
                  }`}
                >
                  {!general.showPuntualBrand
                    ? 'Volver a mostrar marca ($0/mes)'
                    : `Quitar marca (+$${WHITE_LABEL_MONTHLY_PRICE_MXN}/mes)`}
                </button>
              </div>
            </div>
          </div>

          {/* 3. Datos visibles en tus tickets */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100">
              <h3 className="text-xs font-bold text-carbon-900">Datos visibles en tus tickets</h3>
            </div>

            <div className="divide-y divide-carbon-100">
              {/* Nombre */}
              <div className="p-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-carbon-800">Nombre de tu Negocio</p>
                    <p className="text-xs text-carbon-500 mt-0.5">{general.businessName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBizNameDraft(general.businessName);
                      setEditingName((v) => !v);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
                  >
                    {editingName ? 'Cerrar' : 'Editar'}
                  </button>
                </div>
                {editingName && (
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={bizNameDraft}
                      onChange={(e) => setBizNameDraft(e.target.value)}
                      className="flex-1 rounded-xl border border-carbon-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        updateGeneral({ businessName: bizNameDraft.trim() || general.businessName });
                        setEditingName(false);
                        onNotify('Nombre del negocio actualizado.');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Guardar
                    </button>
                  </div>
                )}
              </div>

              {/* Dirección */}
              <div className="p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-carbon-800">Dirección de tu Negocio</p>
                    {!addressComplete && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        Incompleto
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingAddr((v) => !v)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
                  >
                    Editar <ChevronDown className={`h-3.5 w-3.5 transition-transform ${editingAddr ? 'rotate-180' : ''}`} />
                  </button>
                </div>
                {fullAddress && !editingAddr && <p className="text-xs text-carbon-500 mt-1">{fullAddress}</p>}
                {editingAddr && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={tickets.addressStreet}
                      onChange={(e) => updateTickets({ addressStreet: e.target.value })}
                      placeholder="Calle"
                      className="rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={tickets.addressNumber}
                      onChange={(e) => updateTickets({ addressNumber: e.target.value })}
                      placeholder="Número exterior"
                      className="rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={tickets.addressCity}
                      onChange={(e) => updateTickets({ addressCity: e.target.value })}
                      placeholder="Ciudad / Estado"
                      className="rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={tickets.addressPostalCode}
                      onChange={(e) => updateTickets({ addressPostalCode: e.target.value })}
                      placeholder="Código postal"
                      className="rounded-xl border border-carbon-200 px-3 py-2 text-xs"
                    />
                  </div>
                )}
              </div>

              {/* Logo del Ticket */}
              <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-carbon-800">Logo del Ticket</p>
                  <p className="text-[11px] text-carbon-500 mt-0.5 max-w-xs">
                    Recomendamos usar un logo en escala de grises o blanco y negro de alto contraste.
                  </p>
                </div>
                <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleTicketLogo} />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="rounded-xl border border-dashed border-carbon-200 bg-canvas/70 hover:bg-carbon-50 px-6 py-3 flex items-center gap-3 cursor-pointer"
                >
                  {tickets.ticketLogoUrl || general.logoUrl ? (
                    <img
                      src={tickets.ticketLogoUrl || general.logoUrl}
                      alt="Logo ticket"
                      className="h-10 w-10 rounded-lg object-cover grayscale"
                    />
                  ) : (
                    <span className="h-10 w-10 rounded-full bg-gradient-to-br from-emerald-400 to-sky-500 flex items-center justify-center text-white">
                      <Globe className="h-5 w-5" />
                    </span>
                  )}
                  <span className="text-xs font-semibold text-carbon-700 inline-flex items-center gap-1">
                    <Upload className="h-3.5 w-3.5" /> Cambiar
                  </span>
                </button>
              </div>

              {/* QR Portal */}
              <label className="p-5 flex items-center gap-3 cursor-pointer hover:bg-carbon-50/50">
                <input
                  type="checkbox"
                  checked={tickets.showPortalQr}
                  onChange={(e) => {
                    updateTickets({ showPortalQr: e.target.checked });
                    onNotify('Configuración de QR en tickets actualizada.');
                  }}
                  className="accent-emerald-600 rounded"
                />
                <span className="text-xs font-medium text-carbon-800">
                  Mostrar código QR hacia el Portal de Clientes y Autofactura en los Tickets
                </span>
              </label>

              {/* Código de barras del folio al pie */}
              <label className="p-5 flex items-center gap-3 cursor-pointer hover:bg-carbon-50/50">
                <input
                  type="checkbox"
                  checked={tickets.showFolioBarcode !== false}
                  onChange={(e) => {
                    updateTickets({ showFolioBarcode: e.target.checked });
                    onNotify('Preferencia de código de barras del folio actualizada.');
                  }}
                  className="accent-emerald-600 rounded"
                />
                <span className="text-xs font-medium text-carbon-800">
                  Mostrar código de barras del folio al pie del ticket (ideal para devoluciones rápidas)
                </span>
              </label>
            </div>
          </div>

          {/* 4. Preferencias de impresión */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100">
              <h3 className="text-xs font-bold text-carbon-900">Preferencias de impresión</h3>
            </div>
            <div className="p-5 space-y-3">
              {[
                {
                  key: 'autoPrintOnSale' as const,
                  label: 'Imprimir tickets automáticamente al finalizar cada venta',
                },
                {
                  key: 'autoPrintOnOrder' as const,
                  label: 'Imprimir tickets automáticamente al finalizar cada pedido',
                },
                {
                  key: 'printDuplicate' as const,
                  label: 'Imprimir un duplicado de cada ticket',
                },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-3 text-xs text-carbon-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tickets[opt.key]}
                    onChange={(e) => {
                      updateTickets({ [opt.key]: e.target.checked });
                      onNotify('Preferencia de impresión guardada.');
                    }}
                    className="accent-emerald-600 rounded"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 5. Textos personalizados */}
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100">
              <h3 className="text-xs font-bold text-carbon-900">Textos Personalizados</h3>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Encabezado</label>
                <input
                  type="text"
                  value={tickets.headerText}
                  onChange={(e) => updateTickets({ headerText: e.target.value })}
                  placeholder="Ej. Sucursal abierta de 9am a 9pm"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Texto al pie</label>
                <input
                  type="text"
                  value={tickets.footerText}
                  onChange={(e) => updateTickets({ footerText: e.target.value })}
                  placeholder="Ej. ¡Gracias por tu compra!"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Vista previa en vivo fiel del ticket térmico */}
        <div className="rounded-2xl bg-carbon-100/80 border border-carbon-200/80 shadow-xs p-5 sticky top-20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-carbon-500">
              Vista previa ({activePaperWidth}mm)
            </p>
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${inkBadgeClass(
                activeTemplateDef.inkLevel
              )}`}
            >
              {activeTemplateDef.inkLabel}
            </span>
          </div>

          <div className="flex justify-center">
            <div
              className={`bg-white text-carbon-950 shadow-lg border border-carbon-200/80 rounded-xs p-4 transition-all overflow-hidden ${
                activePaperWidth === 58 ? 'w-[225px] text-[10px]' : 'w-[300px] text-[11px]'
              }`}
              style={{
                fontFamily:
                  activeTemplateId === 'eco_express' || activeTemplateId === 'clasico_pos'
                    ? "'Courier New', ui-monospace, monospace"
                    : 'Inter, system-ui, sans-serif',
              }}
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>

          <p className="text-[10px] text-center text-carbon-500">
            Plantilla activa: <strong className="text-carbon-800">{activeTemplateDef.name}</strong>
          </p>
        </div>
      </div>

      {/* Modal de confirmación de Marca Blanca ($110/mes IVA incluido) */}
      {whiteLabelConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/55 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-amber-500" />
                <h3 className="font-display text-base font-bold text-carbon-950">Activar Marca Blanca</h3>
              </div>
              <button
                type="button"
                onClick={() => setWhiteLabelConfirmOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs text-carbon-700">
              <p>
                Al quitar el logo y el pie de página de <strong>PuntualPOS</strong>, tus tickets térmicos y tu Portal
                de Clientes mostrarán exclusivamente tu propia marca.
              </p>
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex items-center justify-between">
                <div>
                  <p className="font-bold text-carbon-950">Complemento Marca Blanca</p>
                  <p className="text-[11px] text-carbon-600">Se suma a tu suscripción mensual</p>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-extrabold text-carbon-950">
                    ${WHITE_LABEL_MONTHLY_PRICE_MXN} MXN
                  </p>
                  <p className="text-[10px] font-semibold text-amber-800">/ mes · IVA incluido</p>
                </div>
              </div>
              <p className="text-[11px] text-carbon-500">
                Puedes volver a activar la marca de PuntualPOS en cualquier momento desde esta misma sección para dejar
                de pagar este complemento.
              </p>
            </div>
            <div className="px-6 py-4 bg-carbon-50 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWhiteLabelConfirmOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  updateGeneral({ showPuntualBrand: false });
                  setWhiteLabelConfirmOpen(false);
                  onNotify(
                    `Marca Blanca activada (+$${WHITE_LABEL_MONTHLY_PRICE_MXN} MXN/mes IVA incluido). Logo de PuntualPOS oculto en tickets.`
                  );
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
              >
                Confirmar (+${WHITE_LABEL_MONTHLY_PRICE_MXN}/mes IVA incl.)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
