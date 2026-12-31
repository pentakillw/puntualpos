import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import { Check, LineChart, Store } from 'lucide-react';
import { AppShell } from '../app/AppShell';
import PosPage from '../../pages/PosPage';
import { StockModule } from '../inventory/StockModule';
import { PurchasesModule } from '../inventory/PurchasesModule';
import { CustomersModule } from '../sales/CustomersModule';
import { OnlineCatalogModule } from '../catalog/OnlineCatalogModule';
import { CashAndBankingModule } from '../finance/CashAndBankingModule';
import { InvoicesModule, ReportsModule } from '../finance/InvoicesAndReportsModule';
import { RealAppViewport } from './RealAppViewport';
import { IndustrySwitcherBar } from './IndustrySwitcherBar';

export type VerticalMode = 'operacion' | 'finanzas';

interface Chapter {
  id: string;
  tag: string;
  title: string;
  description: string;
  points: string[];
  urlLabel: string;
  openTo: string;
  activeSection: string;
}

const noop = () => {};

const chaptersByVertical: Record<VerticalMode, Chapter[]> = {
  operacion: [
    {
      id: 'op-pos',
      tag: '01 · Punto de Venta',
      title: 'Cobra en segundos, incluso sin conexión',
      description:
        'Escanea códigos de barras, maneja múltiples tickets en paralelo, aplica descuentos y cobra con efectivo, tarjeta o transferencia sin frenar la fila.',
      points: [
        'Cobro mixto: efectivo, tarjeta, transferencia y crédito',
        'Múltiples pestañas de venta y pedidos en paralelo',
        'Modo escáner de código de barras y atajos de teclado',
      ],
      urlLabel: 'app.puntualpos.com/app/pos',
      openTo: '/app/pos',
      activeSection: 'pos',
    },
    {
      id: 'op-inv',
      tag: '02 · Inventario Multi-Sucursal',
      title: 'Control exacto de existencias, traspasos y conteos',
      description:
        'Consulta stock real en cada almacén, detecta mínimos críticos, realiza traspasos entre sucursales y ejecuta ajustes o fabricación desde un mismo panel.',
      points: [
        'Existencias consolidadas y por sucursal en tiempo real',
        'Traspasos controlados y ajustes de inventario auditados',
        'Kits, paquetes, etiquetas de barras y kardex completo',
      ],
      urlLabel: 'app.puntualpos.com/app · Existencias',
      openTo: '/app',
      activeSection: 'existencias',
    },
    {
      id: 'op-cfdi',
      tag: '03 · Facturación CFDI 4.0',
      title: 'Timbrado inmediato, factura global y sellos CSD',
      description:
        'Emite facturas individuales o globales directo desde tus ventas. Administra tus sellos CSD del SAT y descarga XML y PDF sin salir del sistema.',
      points: [
        'Facturas emitidas con búsqueda y envío al cliente',
        'Factura global diaria o mensual de ventas al público',
        'Configuración directa de sellos CSD y régimen fiscal',
      ],
      urlLabel: 'app.puntualpos.com/app · Facturación CFDI',
      openTo: '/app',
      activeSection: 'facturas',
    },
    {
      id: 'op-catalogo',
      tag: '04 · Catálogo en Línea',
      title: 'Vende en mostrador y en internet con el mismo stock',
      description:
        'Publica tu catálogo en línea conectado directamente a tu inventario físico para recibir pedidos por WhatsApp o tienda web sin duplicar capturas.',
      points: [
        'Sincronización directa de precios y existencias reales',
        'Enlace público listo para compartir en redes y WhatsApp',
        'Control de productos visibles y destacados por categoría',
      ],
      urlLabel: 'app.puntualpos.com/app · Catálogo en línea',
      openTo: '/app',
      activeSection: 'canales',
    },
  ],
  finanzas: [
    {
      id: 'fin-compras',
      tag: '01 · Compras, Gastos y XML',
      title: 'Importa facturas XML y actualiza tus costos al instante',
      description:
        'Registra compras a proveedores, sube archivos XML para cargar mercancía automáticamente y controla los gastos operativos de cada sucursal.',
      points: [
        'Importación rápida de facturas XML de proveedores',
        'Directorio de proveedores y control de cuentas por pagar',
        'Registro clasificado de gastos diarios del negocio',
      ],
      urlLabel: 'app.puntualpos.com/app · Compras',
      openTo: '/app',
      activeSection: 'compras',
    },
    {
      id: 'fin-clientes',
      tag: '02 · Clientes, Cobranza y Portal',
      title: 'Gestiona créditos, saldos y lealtad en un solo lugar',
      description:
        'Administra tu directorio de clientes con límites de crédito, cobranza pendiente, monedero electrónico y un portal propio para consultar sus movimientos.',
      points: [
        'Directorio con datos fiscales RFC y límites de crédito',
        'Seguimiento de cobranza, abonos y saldos vencidos',
        'Portal de clientes y programa de monedero y lealtad',
      ],
      urlLabel: 'app.puntualpos.com/app · Clientes',
      openTo: '/app',
      activeSection: 'clientes',
    },
    {
      id: 'fin-caja',
      tag: '03 · Caja, Cortes y Bancos',
      title: 'Cuadre exacto por turno y conciliación bancaria',
      description:
        'Supervisa el efectivo en caja en tiempo real, realiza cortes auditados por turno y concilia tus cobros con tarjeta y transferencias bancarias.',
      points: [
        'Control de caja actual, entradas y salidas de efectivo',
        'Historial completo de cortes por cajero y sucursal',
        'Conciliación bancaria y configuración de métodos de pago',
      ],
      urlLabel: 'app.puntualpos.com/app · Caja y cortes',
      openTo: '/app',
      activeSection: 'cortes',
    },
    {
      id: 'fin-reportes',
      tag: '04 · Finanzas y Reportes',
      title: 'Conoce tu utilidad real, márgenes y flujo al día',
      description:
        'Analiza ventas, costos, gastos y utilidad neta con reportes ejecutivos listos para tomar decisiones o compartir con tu contador.',
      points: [
        'Indicadores de ventas, costo de mercancía y margen real',
        'Desglose por método de pago, categoría y sucursal',
        'Visibilidad financiera consolidada sin hojas de cálculo',
      ],
      urlLabel: 'app.puntualpos.com/app · Finanzas y reportes',
      openTo: '/app',
      activeSection: 'finanzas',
    },
  ],
};

function ChapterTrigger({
  chapter,
  isActive,
  onActivate,
}: {
  chapter: Chapter;
  isActive: boolean;
  onActivate: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-42% 0px -42% 0px' });

  useEffect(() => {
    if (inView) {
      onActivate();
    }
  }, [inView, onActivate]);

  return (
    <div
      ref={ref}
      onClick={onActivate}
      className={`relative pl-6 py-8 lg:py-14 transition-opacity duration-300 cursor-pointer border-l-2 ${
        isActive ? 'border-emerald-600 opacity-100' : 'border-zinc-200 opacity-45 hover:opacity-80'
      }`}
    >
      <span
        className={`text-xs font-mono font-semibold uppercase tracking-wider ${
          isActive ? 'text-emerald-700' : 'text-zinc-400'
        }`}
      >
        {chapter.tag}
      </span>
      <h3 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight leading-snug">
        {chapter.title}
      </h3>
      <p className="mt-3 text-sm sm:text-base text-zinc-600 leading-relaxed">
        {chapter.description}
      </p>
      <ul className="mt-5 space-y-2">
        {chapter.points.map((pt) => (
          <li key={pt} className="flex items-start gap-2.5 text-sm text-zinc-700">
            <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
            <span>{pt}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RealModuleCanvas({ chapter }: { chapter: Chapter }) {
  const renderRealModule = () => {
    if (chapter.id === 'op-pos') {
      return <PosPage contained preloadSampleTicket />;
    }

    let inner: React.ReactNode = null;
    switch (chapter.id) {
      case 'op-inv':
        inner = <StockModule initialTab="stock" onNotify={noop} onGoToProduct={noop} />;
        break;
      case 'op-cfdi':
        inner = <InvoicesModule initialTab="emitidas" onNotify={noop} onOpenPosNewSale={noop} />;
        break;
      case 'op-catalogo':
        inner = <OnlineCatalogModule onNotify={noop} />;
        break;
      case 'fin-compras':
        inner = <PurchasesModule initialTab="compras" onNotify={noop} onGoToProduct={noop} />;
        break;
      case 'fin-clientes':
        inner = (
          <CustomersModule
            initialTab="directorio"
            onNotify={noop}
            onOpenPosWithCustomer={noop}
            onCreateQuoteForCustomer={noop}
            onOpenSalesForCustomer={noop}
            onOpenFiscalConfig={noop}
          />
        );
        break;
      case 'fin-caja':
        inner = <CashAndBankingModule initialTab="caja" onNotify={noop} />;
        break;
      case 'fin-reportes':
        inner = <ReportsModule onNotify={noop} />;
        break;
      default:
        inner = <StockModule initialTab="stock" onNotify={noop} onGoToProduct={noop} />;
    }

    return (
      <AppShell
        contained
        activeSection={chapter.activeSection}
        onSelectSection={noop}
        pendingTasksCount={4}
        onOpenNewSale={noop}
      >
        {inner}
      </AppShell>
    );
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={chapter.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      >
        <RealAppViewport
          urlLabel={chapter.urlLabel}
          openTo={chapter.openTo}
          virtualWidth={1280}
          virtualHeight={820}
          statusLabel="Pantalla real de /app"
        >
          {renderRealModule()}
        </RealAppViewport>
      </motion.div>
    </AnimatePresence>
  );
}

interface OperacionShowcaseProps {
  vertical: VerticalMode;
  onChangeVertical: (v: VerticalMode) => void;
}

export function OperacionShowcase({ vertical, onChangeVertical }: OperacionShowcaseProps) {
  const chapters = chaptersByVertical[vertical];
  const [activeId, setActiveId] = useState(chapters[0].id);

  useEffect(() => {
    setActiveId(chaptersByVertical[vertical][0].id);
  }, [vertical]);

  const activeChapter = chapters.find((c) => c.id === activeId) ?? chapters[0];

  return (
    <section id="operacion" className="py-20 sm:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header + Section Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-12 border-b border-zinc-200/80">
          <div className="max-w-2xl">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-3">
              Recorrido por el sistema real
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight leading-tight">
              Cada módulo de PuntualPOS, exactamente como lo usarás cada día
            </h2>
          </div>

          {/* Crisp segmented control */}
          <div className="inline-flex p-1 rounded-xl bg-zinc-100 border border-zinc-200/90 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => onChangeVertical('operacion')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                vertical === 'operacion'
                  ? 'bg-zinc-950 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Store className="h-4 w-4" />
              Ventas y Operación
            </button>
            <button
              type="button"
              onClick={() => onChangeVertical('finanzas')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                vertical === 'finanzas'
                  ? 'bg-zinc-950 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <LineChart className="h-4 w-4" />
              Finanzas y Control
            </button>
          </div>
        </div>

        {/* Sticky Scroll-Linked Narrative with REAL /app Views */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Scrolling Chapters */}
          <div className="lg:col-span-5 space-y-2">
            {chapters.map((chapter) => (
              <ChapterTrigger
                key={chapter.id}
                chapter={chapter}
                isActive={activeId === chapter.id}
                onActivate={() => setActiveId(chapter.id)}
              />
            ))}
          </div>

          {/* Sticky Real System Viewport */}
          <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-3">
            <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-2.5">
              <IndustrySwitcherBar compact align="left" />
            </div>
            <RealModuleCanvas chapter={activeChapter} />
          </div>
        </div>
      </div>
    </section>
  );
}
