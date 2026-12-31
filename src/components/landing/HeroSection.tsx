import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'framer-motion';
import { Activity, ArrowRight, Calculator, Check, Package } from 'lucide-react';
import { AppShell } from '../app/AppShell';
import { DashboardHome, initialTasks } from '../app/DashboardHome';
import { ProductsModule } from '../inventory/ProductsModule';
import PosPage from '../../pages/PosPage';
import { useInventory } from '../../data/inventoryStore';
import { industryPosCatalog } from '../../data/industryPosCatalog';
import { RealAppViewport } from './RealAppViewport';
import { IndustrySwitcherBar } from './IndustrySwitcherBar';

type HeroView = 'pos' | 'productos' | 'inicio';

const noop = () => {};

export function HeroSection() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { activeIndustry } = useInventory();
  const [heroView, setHeroView] = useState<HeroView>('pos');

  const activePreset = industryPosCatalog[activeIndustry] ?? industryPosCatalog.abarrotes;

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end start'],
  });

  // Subtle architectural 3D perspective flattening as user scrolls
  const rotateX = useTransform(scrollYProgress, [0, 0.45], [6, 0]);
  const scale = useTransform(scrollYProgress, [0, 0.45], [0.98, 1]);
  const y = useTransform(scrollYProgress, [0, 0.45], [14, 0]);

  const viewMeta: Record<HeroView, { urlLabel: string; openTo: string; status: string }> = {
    pos: {
      urlLabel: `app.puntualpos.com/app/pos · ${activePreset.shortName}`,
      openTo: '/app/pos',
      status: `${activePreset.shortName} · Caja real`,
    },
    productos: {
      urlLabel: `app.puntualpos.com/app · Catálogo ${activePreset.shortName}`,
      openTo: '/app',
      status: `${activePreset.shortName} · Inventario real`,
    },
    inicio: {
      urlLabel: `app.puntualpos.com/app · Panel ${activePreset.shortName}`,
      openTo: '/app',
      status: 'Panel real · Sincronizado',
    },
  };

  const currentMeta = viewMeta[heroView];

  return (
    <section
      ref={containerRef}
      className="relative overflow-hidden puntual-hero-surface pt-14 pb-20 sm:pt-20 sm:pb-28 border-b border-zinc-200/70"
    >
      <div className="absolute inset-0 puntual-architectural-grid pointer-events-none [mask-image:linear-gradient(to_bottom,white,transparent_78%)]" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Editorial hero header */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="text-center max-w-4xl mx-auto"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700 mb-4">
            Punto de venta en la nube · Comercios y Multi-Sucursal
          </p>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-[58px] font-extrabold tracking-[-0.03em] text-zinc-700 leading-[1.07]">
            El sistema operativo para{' '}
            <span className="text-zinc-900">vender, controlar inventario</span> y{' '}
            <span className="text-emerald-700">facturar sin fricción.</span>
          </h1>

          <p className="mt-6 text-base sm:text-lg text-zinc-600 max-w-2xl mx-auto leading-relaxed">
            Cobra en mostrador incluso sin internet, sincroniza existencias entre sucursales y emite CFDI 4.0 en segundos desde cualquier dispositivo.
          </p>

          {/* Primary Actions */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/registro"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm sm:text-base shadow-sm transition-colors"
            >
              Crear cuenta gratis
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/app"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-zinc-50 text-zinc-900 font-semibold text-sm sm:text-base border border-zinc-200 transition-colors"
            >
              Explorar el sistema en vivo
            </Link>
          </div>

          {/* Grounded factual proof strip */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-medium text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[2.5]" />
              14 días de prueba sin tarjeta
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[2.5]" />
              Operación offline incluida
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[2.5]" />
              Planes desde <strong className="text-zinc-900">$449 MXN/mes</strong>
            </span>
          </div>
        </motion.div>

        {/* Frictionless Industry Switcher + Real View Tabs */}
        <div className="mt-12 sm:mt-14 max-w-6xl mx-auto space-y-4">
          <IndustrySwitcherBar label="Selecciona tu giro y mira el sistema con productos reales" />

          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {(
              [
                { id: 'pos', label: 'Punto de Venta', icon: Calculator },
                { id: 'productos', label: 'Catálogo de Productos', icon: Package },
                { id: 'inicio', label: 'Panel Hoy', icon: Activity },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = heroView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHeroView(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-zinc-100/90 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/70'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3D Scroll-Perspective Real /app Frame */}
        <div className="mt-5 max-w-6xl mx-auto" style={{ perspective: '1200px' }}>
          <motion.div style={{ rotateX, scale, y, transformOrigin: 'center top' }}>
            <RealAppViewport
              urlLabel={currentMeta.urlLabel}
              openTo={currentMeta.openTo}
              virtualWidth={1320}
              virtualHeight={780}
              statusLabel={currentMeta.status}
            >
              {heroView === 'pos' && <PosPage contained preloadSampleTicket />}

              {heroView === 'productos' && (
                <AppShell
                  contained
                  activeSection="productos"
                  onSelectSection={noop}
                  pendingTasksCount={initialTasks.length}
                  onOpenNewSale={noop}
                >
                  <ProductsModule initialSubView="list" onNotify={noop} />
                </AppShell>
              )}

              {heroView === 'inicio' && (
                <AppShell
                  contained
                  activeSection="inicio"
                  onSelectSection={noop}
                  pendingTasksCount={initialTasks.length}
                  onOpenNewSale={noop}
                >
                  <DashboardHome
                    tasks={initialTasks}
                    onToggleTask={noop}
                    onDismissTask={noop}
                    onQuickAction={noop}
                  />
                </AppShell>
              )}
            </RealAppViewport>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
