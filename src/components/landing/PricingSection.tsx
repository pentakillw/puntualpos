import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';

const plans = [
  {
    name: 'Emprendedor',
    desc: 'Para tiendas o cafeterías que inician con una caja y buscan orden desde el primer día.',
    monthly: 549,
    annual: 449,
    featured: false,
    cta: 'Empezar gratis',
    features: [
      '1 sucursal y 1 caja activa',
      'Hasta 2 usuarios incluidos',
      'Punto de venta con modo sin internet',
      'Control de inventario y alertas básicas',
      'Tickets por WhatsApp e impresión térmica',
      'Soporte por chat en español',
    ],
  },
  {
    name: 'Negocio Pro',
    desc: 'Para comercios y restaurantes en crecimiento con facturación, mesas y tienda web.',
    monthly: 990,
    annual: 790,
    featured: true,
    cta: 'Probar Pro 14 días gratis',
    features: [
      '1 sucursal y hasta 3 cajas simultáneas',
      'Usuarios ilimitados con roles y permisos',
      'Facturación CFDI 4.0 con timbres ilimitados',
      'Portal de autofactura QR para clientes',
      'Modo Gastronomía (Mesas + KDS) o Tienda Web',
      'Cortes de caja ciegos y reportes de utilidad',
    ],
  },
  {
    name: 'Multi-Sucursal',
    desc: 'Operación centralizada para cadenas, almacenes y grupos restauranteros.',
    monthly: 1890,
    annual: 1490,
    featured: false,
    cta: 'Comenzar prueba',
    features: [
      'Hasta 5 sucursales (expandible)',
      'Traspasos y stock consolidado en tiempo real',
      'Listas de precios por sucursal y mayoreo',
      'Lotes, caducidades, recetas y órdenes de compra',
      'API y exportación contable avanzada',
      'Acompañamiento dedicado en migración',
    ],
  },
];

export function PricingSection() {
  const [annual, setAnnual] = useState(true);

  return (
    <section id="precios" className="py-20 sm:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-xl">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-3">
              Planes transparentes
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
              Precios claros, sin costos de instalación
            </h2>
            <p className="mt-3 text-zinc-600 text-base">
              Sin contratos forzosos ni comisiones ocultas por venta. Cambia de plan cuando lo necesites.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 border border-zinc-200/80 self-start">
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                !annual ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
              }`}
            >
              Mensual
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                annual ? 'bg-zinc-950 text-white shadow-xs' : 'text-zinc-600'
              }`}
            >
              Anual
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded font-mono ${
                  annual ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                -20%
              </span>
            </button>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {plans.map((plan) => {
            const price = annual ? plan.annual : plan.monthly;
            return (
              <div
                key={plan.name}
                className={`rounded-2xl p-7 sm:p-8 flex flex-col justify-between transition-all ${
                  plan.featured
                    ? 'bg-zinc-950 text-white ring-1 ring-emerald-500 shadow-2xl shadow-zinc-950/15'
                    : 'bg-zinc-50/70 text-zinc-900 border border-zinc-200/90'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-bold">{plan.name}</h3>
                    {plan.featured && (
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                        Más elegido
                      </span>
                    )}
                  </div>
                  <p className={`mt-2 text-sm ${plan.featured ? 'text-zinc-400' : 'text-zinc-600'}`}>
                    {plan.desc}
                  </p>

                  <div className="mt-6 flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-display text-4xl font-extrabold tracking-tight">
                      ${price.toLocaleString('es-MX')}
                    </span>
                    <span className={`text-sm font-medium ${plan.featured ? 'text-zinc-400' : 'text-zinc-500'}`}>
                      MXN / mes
                    </span>
                  </div>
                  <p className={`text-xs mt-1 ${plan.featured ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {annual ? 'Facturado anualmente' : 'Facturación mes a mes'}
                  </p>

                  <ul className="mt-7 space-y-3 border-t border-current/10 pt-6">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5 text-sm">
                        <Check
                          className={`h-4 w-4 mt-0.5 shrink-0 stroke-[2.5] ${
                            plan.featured ? 'text-emerald-400' : 'text-emerald-600'
                          }`}
                        />
                        <span className={plan.featured ? 'text-zinc-200' : 'text-zinc-700'}>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to="/registro"
                  className={`mt-8 w-full text-center py-3 px-4 rounded-xl text-sm font-semibold transition-all ${
                    plan.featured
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold'
                      : 'bg-white hover:bg-zinc-950 hover:text-white text-zinc-950 border border-zinc-300'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
