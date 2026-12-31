import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Check, Factory, Landmark, Palette, ShoppingBag } from 'lucide-react';
import { Navbar } from '../components/landing/Navbar';
import { Footer } from '../components/landing/Footer';

const managementPlans = [
  {
    name: 'Inicial',
    desc: 'Para emprendedores y tiendas de una caja que inician su control digital.',
    monthly: 399,
    annual: 299,
    featured: false,
    features: [
      'Usuarios ilimitados en 1 caja',
      'Productos y ventas ilimitadas',
      'Punto de venta con modo offline',
      'Control de existencias y tickets',
      'Recargas y pago de servicios',
      '5 facturas CFDI 4.0 al mes',
    ],
  },
  {
    name: 'Esencial',
    desc: 'El estándar para comercios con catálogo en línea, créditos y compras.',
    monthly: 649,
    annual: 489,
    featured: false,
    features: [
      'Todo lo de Inicial +',
      'Cortes de caja ciegos y compras',
      'Catálogo en línea sincronizado',
      'Ventas a crédito y múltiples listas de precios',
      '25 facturas CFDI 4.0 al mes',
      'Reportes de rentabilidad por producto',
    ],
  },
  {
    name: 'Avanzado',
    desc: 'Ideal para negocios con varias sucursales, promociones o gastronomía.',
    monthly: 1090,
    annual: 790,
    featured: true,
    features: [
      'Todo lo de Esencial +',
      'Multi-sucursal, traspasos y almacenes',
      'Modo Gastronomía (Mesas + Monitor KDS)',
      'Kits, apartados, promociones y monedero',
      '60 facturas CFDI 4.0 al mes',
      'Soporte prioritario por WhatsApp',
    ],
  },
  {
    name: 'Pro',
    desc: 'Operación completa con facturación ilimitada y control financiero total.',
    monthly: 1690,
    annual: 1290,
    featured: false,
    features: [
      'Todo lo de Avanzado +',
      'Facturas CFDI 4.0 ilimitadas + autofactura QR',
      'Almacenes ilimitados y cuentas por pagar',
      'Comisiones por vendedor y crédito personalizado',
      'Abono múltiple a deudas y reportes ejecutivos',
      'Ejecutivo de incorporación dedicado',
    ],
  },
];

const addons = [
  {
    icon: Factory,
    name: 'Módulo de Fabricación',
    desc: 'Fórmulas, órdenes de producción y descuento automático de materias primas.',
    monthly: 249,
    annual: 189,
  },
  {
    icon: ShoppingBag,
    name: 'Catálogo Mayorista B2B',
    desc: 'Listas de precios privadas y pedidos al mayoreo con experiencia dedicada.',
    monthly: 249,
    annual: 189,
  },
  {
    icon: Landmark,
    name: 'Conciliación Bancaria',
    desc: 'Cruza tus movimientos bancarios contra ventas y cortes de caja automáticamente.',
    monthly: 149,
    annual: 109,
  },
  {
    icon: Palette,
    name: 'Marca Blanca',
    desc: 'Oculta el logotipo de PuntualPOS en tickets digitales, correos y tienda web.',
    monthly: 149,
    annual: 109,
  },
];

export default function PricingPage() {
  const [suite, setSuite] = useState<'gestion' | 'facturacion'>('gestion');
  const [annual, setAnnual] = useState(true);

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <Navbar />

      <section className="puntual-hero-surface border-b border-zinc-200/70 py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-xs font-mono font-semibold uppercase tracking-[0.16em] text-emerald-700 mb-3">
            Precios PuntualPOS
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-zinc-950 tracking-tight">
            Planes claros que escalan con tu operación
          </h1>
          <p className="mt-4 text-base text-zinc-600 max-w-2xl mx-auto">
            14 días de prueba gratis en cualquier plan. Sin contratos forzosos ni costos de instalación.
          </p>

          {/* Controls */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <div className="inline-flex p-1 rounded-xl bg-zinc-100 border border-zinc-200/80">
              <button
                type="button"
                onClick={() => setSuite('gestion')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                  suite === 'gestion' ? 'bg-zinc-950 text-white' : 'text-zinc-600'
                }`}
              >
                Planes de Gestión POS
              </button>
              <button
                type="button"
                onClick={() => setSuite('facturacion')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                  suite === 'facturacion' ? 'bg-zinc-950 text-white' : 'text-zinc-600'
                }`}
              >
                Solo Facturador CFDI
              </button>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-zinc-100 border border-zinc-200/80">
              <button
                type="button"
                onClick={() => setAnnual(false)}
                className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                  !annual ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                }`}
              >
                Mensual
              </button>
              <button
                type="button"
                onClick={() => setAnnual(true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                  annual ? 'bg-emerald-600 text-white' : 'text-zinc-600'
                }`}
              >
                Anual
                <span className="text-[11px] font-mono bg-white/20 px-1.5 py-0.5 rounded">-25%</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Plans Grid */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {suite === 'gestion' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
              {managementPlans.map((plan) => {
                const price = annual ? plan.annual : plan.monthly;
                return (
                  <div
                    key={plan.name}
                    className={`rounded-2xl p-6 flex flex-col justify-between ${
                      plan.featured
                        ? 'bg-zinc-950 text-white ring-1 ring-emerald-500 shadow-2xl shadow-zinc-950/15'
                        : 'bg-zinc-50/70 text-zinc-900 border border-zinc-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-lg font-bold">{plan.name}</h2>
                        {plan.featured && (
                          <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                            Más popular
                          </span>
                        )}
                      </div>
                      <p className={`mt-2 text-xs leading-relaxed ${plan.featured ? 'text-zinc-400' : 'text-zinc-600'}`}>
                        {plan.desc}
                      </p>

                      <div className="mt-5 flex items-baseline gap-1 tabular-nums">
                        <span className="font-display text-3xl font-extrabold">
                          ${price.toLocaleString('es-MX')}
                        </span>
                        <span className={`text-xs ${plan.featured ? 'text-zinc-400' : 'text-zinc-500'}`}>
                          MXN / mes + IVA
                        </span>
                      </div>

                      <ul className="mt-6 space-y-2.5 border-t border-current/10 pt-5">
                        {plan.features.map((f) => (
                          <li key={f} className="flex items-start gap-2 text-xs">
                            <Check
                              className={`h-3.5 w-3.5 mt-0.5 shrink-0 stroke-[2.5] ${
                                plan.featured ? 'text-emerald-400' : 'text-emerald-600'
                              }`}
                            />
                            <span className={plan.featured ? 'text-zinc-200' : 'text-zinc-700'}>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      to="/registro"
                      className={`mt-7 w-full text-center py-2.5 px-4 rounded-xl text-xs font-bold transition-colors ${
                        plan.featured
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                          : 'bg-white hover:bg-zinc-950 hover:text-white text-zinc-950 border border-zinc-300'
                      }`}
                    >
                      Probar gratis 14 días
                    </Link>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="max-w-lg mx-auto rounded-2xl bg-zinc-950 text-white p-8 ring-1 ring-emerald-500 shadow-2xl">
              <span className="text-xs font-mono uppercase tracking-widest text-emerald-400">
                Facturación Dedicada
              </span>
              <h2 className="mt-2 font-display text-2xl font-extrabold">Plan Facturador CFDI 4.0</h2>
              <p className="mt-2 text-sm text-zinc-400">
                Ideal si por ahora solo necesitas emitir facturas ilimitadas, complementos de pago y cotizaciones ante el SAT.
              </p>
              <div className="mt-6 flex items-baseline gap-1.5 tabular-nums">
                <span className="font-display text-4xl font-extrabold">
                  ${annual ? '149' : '199'}
                </span>
                <span className="text-sm text-zinc-400">MXN / mes + IVA</span>
              </div>
              <ul className="mt-6 space-y-2.5 border-t border-zinc-800 pt-6 text-sm text-zinc-200">
                {[
                  'Timbres CFDI 4.0 ilimitados sin costo extra',
                  'Facturas globales, notas de crédito y complementos REP',
                  'Catálogo de clientes fiscales y productos',
                  'Envío automático de XML y PDF por correo o WhatsApp',
                  'Escala al Punto de Venta completo en cualquier momento',
                ].map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5 stroke-[2.5]" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/registro"
                className="mt-8 w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm transition-colors"
              >
                Activar Plan Facturador
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}

          {/* Modular Add-ons */}
          <div className="mt-20 pt-16 border-t border-zinc-200/80">
            <div className="max-w-2xl mb-8">
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-2">
                Complementos modulares
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
                Añade capacidades avanzadas solo si las necesitas
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {addons.map((addon) => {
                const Icon = addon.icon;
                const price = annual ? addon.annual : addon.monthly;
                return (
                  <div
                    key={addon.name}
                    className="p-6 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="h-10 w-10 rounded-xl bg-white border border-zinc-200 text-emerald-700 flex items-center justify-center shrink-0">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-display font-bold text-base text-zinc-950">{addon.name}</h3>
                        <p className="text-xs text-zinc-600 mt-1 leading-relaxed">{addon.desc}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="font-display font-extrabold text-lg text-zinc-950">${price}</p>
                      <p className="text-[11px] text-zinc-500">MXN/mes</p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 p-6 rounded-2xl bg-zinc-950 text-white flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <Building2 className="h-6 w-6 text-emerald-400 shrink-0" />
                <div>
                  <p className="font-display font-bold text-base">¿Operas más de 10 sucursales o franquicia?</p>
                  <p className="text-xs text-zinc-400">
                    Diseñamos un plan corporativo con migración asistida y soporte dedicado.
                  </p>
                </div>
              </div>
              <Link
                to="/socios"
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-100 text-zinc-950 font-semibold text-xs shrink-0 transition-colors"
              >
                Hablar con ventas
              </Link>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
