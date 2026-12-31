import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  Cpu,
  Factory,
  FileText,
  Hammer,
  Menu,
  Package,
  Paperclip,
  Pill,
  Scissors,
  Shirt,
  ShoppingBag,
  Smartphone,
  Store,
  Utensils,
  Wrench,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';

type NavDropdown = 'producto' | 'industrias' | null;

interface NavLinkItem {
  icon: LucideIcon;
  title: string;
  desc: string;
  to: string;
}

const coreProducts: NavLinkItem[] = [
  {
    icon: Store,
    title: 'Punto de Venta',
    desc: 'Cobro offline, cortes ciegos y control de cajas.',
    to: '/producto/punto-de-venta',
  },
  {
    icon: Package,
    title: 'Control de Inventario',
    desc: 'Multi-sucursal, variantes, lotes y traspasos.',
    to: '/producto/inventario',
  },
  {
    icon: FileText,
    title: 'Facturación CFDI 4.0',
    desc: 'Timbrado en segundos, globales y autofactura QR.',
    to: '/producto/facturacion',
  },
  {
    icon: ShoppingBag,
    title: 'Tienda en Línea',
    desc: 'Catálogo web sincronizado y pedidos por WhatsApp.',
    to: '/producto/tienda-en-linea',
  },
  {
    icon: Smartphone,
    title: 'Recargas y Servicios',
    desc: 'Tiempo aire, pagos CFE/servicios y gift cards.',
    to: '/producto/recargas-y-servicios',
  },
  {
    icon: Factory,
    title: 'Fabricación',
    desc: 'Fórmulas, órdenes de producción y costo real.',
    to: '/producto/fabricacion',
  },
];

const industriesList: NavLinkItem[] = [
  { icon: Shirt, title: 'Moda y Calzado', desc: 'Talla, color, temporada y apartados', to: '/industrias/moda' },
  { icon: Pill, title: 'Farmacias', desc: 'Lotes, caducidades y recetas COFEPRIS', to: '/industrias/farmacias' },
  { icon: Store, title: 'Abarrotes y Minisúper', desc: 'Alta rotación, fiado y recargas', to: '/industrias/abarrotes' },
  { icon: Wrench, title: 'Refaccionarias', desc: 'Miles de piezas por marca y modelo', to: '/industrias/refaccionarias' },
  { icon: Paperclip, title: 'Papelerías', desc: 'Temporada escolar y cotizaciones', to: '/industrias/papelerias' },
  { icon: Scissors, title: 'Cosméticos y Belleza', desc: 'Tonos, lotes y catálogo Instagram', to: '/industrias/belleza' },
  { icon: Hammer, title: 'Ferreterías', desc: 'Venta fraccionada y obras', to: '/industrias/ferreterias' },
  { icon: Cpu, title: 'Electrónica', desc: 'Números de serie, IMEI y garantías', to: '/industrias/electronica' },
  { icon: Utensils, title: 'Restaurantes y Cafés', desc: 'Mesas, comandas KDS y recetas', to: '/industrias/restaurantes' },
];

interface NavbarProps {
  onSelectVertical?: (vertical: 'operacion' | 'finanzas') => void;
}

export function Navbar({ onSelectVertical }: NavbarProps) {
  const location = useLocation();
  const [openMenu, setOpenMenu] = useState<NavDropdown>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  return (
    <header ref={navRef} className="sticky top-0 z-50 w-full">
      {/* Carbon-black announcement bar */}
      <div className="bg-zinc-950 text-zinc-200 text-xs py-2 px-4 border-b border-zinc-800/90">
        <div className="max-w-7xl mx-auto flex items-center justify-center gap-2.5 flex-wrap text-center">
          <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-emerald-500 text-zinc-950">
            Nuevo
          </span>
          <span>
            PuntualPOS 2.0 ya integra Modo Gastronomía (Mesas + KDS), Recargas y Facturación CFDI 4.0 con QR.
          </span>
          <Link
            to="/producto/gastronomia"
            className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            Conocer más
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      <div className="bg-white/88 backdrop-blur-md border-b border-zinc-200/80 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="focus:outline-none">
            <BrandLogo size="md" />
          </Link>

          {/* Centered pill-style PuntualPOS Navigation (distinct from Pulpos) */}
          <nav
            className="hidden lg:flex items-center gap-1 bg-zinc-100/80 border border-zinc-200/70 rounded-full p-1"
            aria-label="Navegación principal"
          >
            <button
              type="button"
              onMouseEnter={() => setOpenMenu('producto')}
              onClick={() => setOpenMenu(openMenu === 'producto' ? null : 'producto')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer ${
                openMenu === 'producto' || location.pathname.startsWith('/producto')
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Producto
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openMenu === 'producto' ? 'rotate-180 text-emerald-600' : ''
                }`}
              />
            </button>

            <button
              type="button"
              onMouseEnter={() => setOpenMenu('industrias')}
              onClick={() => setOpenMenu(openMenu === 'industrias' ? null : 'industrias')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all cursor-pointer ${
                openMenu === 'industrias' || location.pathname.startsWith('/industrias')
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Industrias
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  openMenu === 'industrias' ? 'rotate-180 text-emerald-600' : ''
                }`}
              />
            </button>

            <Link
              to="/precios"
              onMouseEnter={() => setOpenMenu(null)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                location.pathname === '/precios'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Precios
            </Link>

            <Link
              to="/socios"
              onMouseEnter={() => setOpenMenu(null)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                location.pathname === '/socios'
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-950'
              }`}
            >
              Socios
            </Link>
          </nav>

          {/* Auth & CTA */}
          <div className="hidden lg:flex items-center gap-2.5">
            <Link
              to="/login"
              className="px-4 py-2 text-sm font-semibold text-zinc-700 hover:text-zinc-950 rounded-xl hover:bg-zinc-100 transition-colors"
            >
              Ingresar
            </Link>
            <Link
              to="/registro"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-zinc-950 hover:bg-emerald-700 rounded-xl transition-colors"
            >
              Empezar gratis
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg text-zinc-700 hover:bg-zinc-100"
            aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Desktop Mega-Menus */}
        <AnimatePresence>
          {openMenu && (
            <motion.div
              key={openMenu}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onMouseLeave={() => setOpenMenu(null)}
              className="hidden lg:block absolute left-0 right-0 top-full pt-2 px-4"
            >
              <div className="max-w-5xl mx-auto bg-white rounded-2xl border border-zinc-200 shadow-2xl shadow-zinc-950/10 overflow-hidden">
                {openMenu === 'producto' && (
                  <div className="grid grid-cols-12">
                    <div className="col-span-8 p-6">
                      <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-400 mb-4 px-2">
                        Módulos de la plataforma
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {coreProducts.map((item) => {
                          const Icon = item.icon;
                          return (
                            <Link
                              key={item.to}
                              to={item.to}
                              onClick={() => onSelectVertical?.('operacion')}
                              className="group flex items-start gap-3 p-2.5 rounded-xl hover:bg-zinc-50 transition-colors"
                            >
                              <div className="h-9 w-9 rounded-lg bg-zinc-50 border border-zinc-200/80 text-emerald-700 group-hover:bg-emerald-600 group-hover:border-emerald-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                                <Icon className="h-4 w-4" />
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-zinc-950 group-hover:text-emerald-700 transition-colors">
                                  {item.title}
                                </p>
                                <p className="text-xs text-zinc-500 mt-0.5 leading-snug">{item.desc}</p>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    {/* Featured Gastronomy Spotlight Card */}
                    <div className="col-span-4 bg-zinc-950 text-white p-6 flex flex-col justify-between">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-widest text-emerald-400">
                          <Utensils className="h-3.5 w-3.5" />
                          Suite Especializada
                        </span>
                        <h3 className="mt-3 font-display text-lg font-bold text-white leading-snug">
                          PuntualPOS Gastronomía
                        </h3>
                        <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                          Mapa de mesas, comandas en tiempo real, Monitor de Cocina (KDS), modificadores y descuento automático de recetas.
                        </p>
                      </div>
                      <Link
                        to="/producto/gastronomia"
                        onClick={() => onSelectVertical?.('operacion')}
                        className="mt-6 inline-flex items-center justify-between px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold transition-colors"
                      >
                        Explorar Gastronomía
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                )}

                {openMenu === 'industrias' && (
                  <div className="p-6">
                    <div className="flex items-center justify-between mb-4 px-2">
                      <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-400">
                        Soluciones configuradas por giro
                      </p>
                      <Link
                        to="/precios"
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                      >
                        Ver planes y complementos
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {industriesList.map((ind) => {
                        const Icon = ind.icon;
                        return (
                          <Link
                            key={ind.to}
                            to={ind.to}
                            className="group flex items-start gap-3 p-2.5 rounded-xl hover:bg-zinc-50 transition-colors"
                          >
                            <div className="h-9 w-9 rounded-lg bg-zinc-50 border border-zinc-200/80 text-emerald-700 group-hover:bg-emerald-600 group-hover:border-emerald-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-zinc-950 group-hover:text-emerald-700 transition-colors truncate">
                                {ind.title}
                              </p>
                              <p className="text-xs text-zinc-500 mt-0.5 leading-snug">{ind.desc}</p>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scroll progress hairline */}
        <motion.div
          style={{ scaleX }}
          className="h-[2px] bg-emerald-600 origin-left w-full absolute bottom-0 left-0"
        />
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="lg:hidden bg-white border-b border-zinc-200 shadow-xl overflow-hidden"
          >
            <div className="px-4 py-4 space-y-4 max-h-[82vh] overflow-y-auto">
              <div>
                <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-400 mb-2">
                  Producto
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {[...coreProducts, { icon: Utensils, title: 'Gastronomía', desc: '', to: '/producto/gastronomia' }].map(
                    (item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        className="px-3 py-2 rounded-lg text-xs font-semibold text-zinc-700 bg-zinc-50 hover:text-emerald-700"
                      >
                        {item.title}
                      </Link>
                    )
                  )}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-zinc-400 mb-2">
                  Industrias
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {industriesList.map((ind) => (
                    <Link
                      key={ind.to}
                      to={ind.to}
                      className="px-3 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      {ind.title}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-4 pt-2 border-t border-zinc-100 text-sm font-semibold text-zinc-900">
                <Link to="/precios">Precios</Link>
                <Link to="/socios">Socios</Link>
              </div>

              <div className="pt-2 flex flex-col gap-2">
                <Link
                  to="/login"
                  className="w-full text-center px-4 py-2.5 text-sm font-semibold text-zinc-800 border border-zinc-200 rounded-xl"
                >
                  Ingresar
                </Link>
                <Link
                  to="/registro"
                  className="w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-zinc-950 rounded-xl"
                >
                  Empezar gratis
                </Link>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
