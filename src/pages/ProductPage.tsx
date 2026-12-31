import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  ChefHat,
  ChevronDown,
  Clock,
  Factory,
  FileCheck2,
  Gift,
  LayoutGrid,
  Monitor,
  Package,
  QrCode,
  ShoppingBag,
  Smartphone,
  Store,
  Zap,
} from 'lucide-react';
import { Navbar } from '../components/landing/Navbar';
import { Footer } from '../components/landing/Footer';
import { productsCatalog, type ProductPageConfig } from '../data/productsData';

function RecargasCalculator() {
  const [tab, setTab] = useState<'recargas' | 'servicios' | 'giftcards'>('recargas');
  const [amount, setAmount] = useState(500);
  const [extraFee, setExtraFee] = useState(0);

  const baseRate = tab === 'recargas' ? 0.055 : tab === 'giftcards' ? 0.03 : 0;
  const baseProfit = tab === 'servicios' ? 5 : amount * baseRate;
  const totalProfit = baseProfit + extraFee;
  const clientPays = amount + extraFee;

  return (
    <div className="rounded-2xl bg-white border border-zinc-200 shadow-xl shadow-zinc-950/6 overflow-hidden">
      <div className="px-6 py-4 bg-zinc-950 text-white flex items-center justify-between">
        <span className="text-xs font-mono font-semibold uppercase tracking-wider text-emerald-400">
          Calculadora de ganancias
        </span>
        <span className="text-xs text-zinc-400">Estimación en vivo</span>
      </div>

      <div className="p-6 space-y-5">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-zinc-100 border border-zinc-200/80">
          {[
            { id: 'recargas' as const, label: 'Recargas', icon: Smartphone },
            { id: 'servicios' as const, label: 'Servicios', icon: Zap },
            { id: 'giftcards' as const, label: 'Gift Cards', icon: Gift },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setExtraFee(item.id === 'servicios' ? 10 : 0);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="calc-amount" className="block text-xs font-semibold text-zinc-700 mb-1.5">
              Monto de la operación (MXN)
            </label>
            <input
              id="calc-amount"
              type="number"
              min={20}
              max={10000}
              step={10}
              value={amount}
              onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm font-semibold text-zinc-950 tabular-nums focus:outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label htmlFor="calc-fee" className="block text-xs font-semibold text-zinc-700 mb-1.5">
              Cargo extra al cliente (MXN)
            </label>
            <input
              id="calc-fee"
              type="number"
              min={0}
              max={100}
              step={1}
              value={extraFee}
              onChange={(e) => setExtraFee(Math.max(0, Number(e.target.value)))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm font-semibold text-zinc-950 tabular-nums focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-4 space-y-2 text-xs tabular-nums">
          <div className="flex justify-between text-zinc-500">
            <span>Comisión base</span>
            <span className="font-semibold text-zinc-800">
              {tab === 'servicios' ? '$5.00 MXN fijos' : `${(baseRate * 100).toFixed(1)}%`}
            </span>
          </div>
          <div className="flex justify-between text-zinc-500">
            <span>Tu cliente paga</span>
            <span className="font-semibold text-zinc-900">${clientPays.toFixed(2)} MXN</span>
          </div>
          <div className="pt-2.5 border-t border-zinc-200 flex justify-between items-baseline">
            <span className="font-bold text-zinc-900 text-sm">Tu ganancia neta</span>
            <span className="font-display text-2xl font-extrabold text-emerald-700">
              ${totalProfit.toFixed(2)} MXN
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProductHeroVisual({ kind }: { kind: ProductPageConfig['visualKind'] }) {
  if (kind === 'recargas') {
    return <RecargasCalculator />;
  }

  return (
    <div className="rounded-2xl bg-white border border-zinc-200 shadow-xl shadow-zinc-950/8 overflow-hidden">
      {kind === 'pos' && (
        <>
          <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-2">
              <Store className="h-4 w-4 text-emerald-400" />
              Caja Principal · Corte Activo
            </span>
            <span className="font-mono text-emerald-400">Offline Ready</span>
          </div>
          <div className="p-6 space-y-3">
            {[
              { name: 'Ticket #0842 · Efectivo + Tarjeta', val: '$1,420.00', tag: 'Cobrado' },
              { name: 'Ticket #0841 · Transferencia', val: '$685.00', tag: 'Facturado' },
              { name: 'Ticket #0840 · Crédito cliente', val: '$2,150.00', tag: 'Abono 50%' },
            ].map((row) => (
              <div key={row.name} className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 border border-zinc-200/70 text-xs">
                <span className="font-semibold text-zinc-900">{row.name}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-emerald-700 font-medium">{row.tag}</span>
                  <span className="font-bold text-zinc-950">{row.val}</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {kind === 'inventario' && (
        <>
          <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-2">
              <Package className="h-4 w-4 text-emerald-400" />
              Kardex Multi-Sucursal
            </span>
            <span className="text-zinc-400">Sync en vivo</span>
          </div>
          <div className="p-6 space-y-3">
            {[
              { branch: 'Almacén Central', stock: '1,420 uds', status: 'Óptimo' },
              { branch: 'Sucursal Norte', stock: '318 uds', status: 'Óptimo' },
              { branch: 'Sucursal Centro', stock: '14 uds', status: 'Alerta reposición' },
            ].map((row) => (
              <div key={row.branch} className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/70 text-xs">
                <span className="font-semibold text-zinc-900">{row.branch}</span>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className={row.status === 'Óptimo' ? 'text-emerald-700' : 'text-amber-600 font-semibold'}>
                    {row.status}
                  </span>
                  <span className="font-bold text-zinc-950">{row.stock}</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {kind === 'facturacion' && (
        <>
          <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-emerald-400" />
              Timbrado CFDI 4.0 · SAT
            </span>
            <span className="text-emerald-400">Vigente</span>
          </div>
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between p-4 rounded-xl bg-zinc-50 border border-zinc-200/80">
              <div>
                <p className="text-xs text-zinc-500">Factura Global · Diciembre</p>
                <p className="text-2xl font-display font-extrabold text-zinc-950 tabular-nums">$84,920.00</p>
                <p className="text-[11px] text-emerald-700 font-medium mt-0.5">312 tickets agrupados en 1 clic</p>
              </div>
              <QrCode className="h-11 w-11 text-zinc-900" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-zinc-200/80">
                <p className="text-zinc-400">Autofactura QR</p>
                <p className="font-bold text-zinc-900 mt-0.5">Activa en tickets</p>
              </div>
              <div className="p-3 rounded-xl border border-zinc-200/80">
                <p className="text-zinc-400">Complementos REP</p>
                <p className="font-bold text-zinc-900 mt-0.5">Automáticos</p>
              </div>
            </div>
          </div>
        </>
      )}

      {kind === 'tienda' && (
        <>
          <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-emerald-400" />
              puntual.shop/tu-marca
            </span>
            <span className="text-emerald-400">Stock en vivo</span>
          </div>
          <div className="p-6 space-y-3">
            {[
              { item: 'Chamarra Denim Clásica · M', stock: '6 disp.', price: '$890' },
              { item: 'Playera Algodón Orgánico · L', stock: '18 disp.', price: '$320' },
              { item: 'Gorra Bordada Minimal', stock: '11 disp.', price: '$280' },
            ].map((p) => (
              <div key={p.item} className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 border border-zinc-200/70 text-xs">
                <div>
                  <p className="font-semibold text-zinc-900">{p.item}</p>
                  <p className="text-[11px] text-emerald-700">{p.stock}</p>
                </div>
                <span className="font-bold text-zinc-950 tabular-nums">{p.price} MXN</span>
              </div>
            ))}
          </div>
        </>
      )}

      {kind === 'fabricacion' && (
        <>
          <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-2">
              <Factory className="h-4 w-4 text-emerald-400" />
              Orden de Producción #OP-114
            </span>
            <span className="text-emerald-400">En proceso</span>
          </div>
          <div className="p-6 space-y-3 text-xs">
            <div className="pb-3 border-b border-zinc-100 flex justify-between">
              <div>
                <p className="font-bold text-zinc-950 text-sm">Caja 12 Galletas Artesanales (×50)</p>
                <p className="text-zinc-500">Costo unitario calculado: $42.80 MXN</p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 font-semibold self-start">
                Insumos OK
              </span>
            </div>
            {[
              { mat: 'Harina orgánica', qty: '-15.0 kg' },
              { mat: 'Mantequilla sin sal', qty: '-6.5 kg' },
              { mat: 'Caja kraft impresa', qty: '-50 pzas' },
            ].map((m) => (
              <div key={m.mat} className="flex justify-between p-2.5 rounded-lg bg-zinc-50 border border-zinc-200/70">
                <span className="font-medium text-zinc-800">{m.mat}</span>
                <span className="font-mono font-semibold text-emerald-700">{m.qty}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {kind === 'gastronomia' && (
        <>
          <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between text-xs">
            <span className="font-semibold inline-flex items-center gap-2">
              <Monitor className="h-4 w-4 text-emerald-400" />
              Salón + Cocina KDS en vivo
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-emerald-400">
              <Clock className="h-3 w-3" /> 03:40
            </span>
          </div>
          <div className="p-6 grid grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-1.5">
              <p className="font-bold text-zinc-950 inline-flex items-center gap-1.5">
                <LayoutGrid className="h-3.5 w-3.5 text-emerald-600" /> Mesa 4 · Terraza
              </p>
              <p className="text-zinc-600">2× Tacos Rib Eye</p>
              <p className="text-[11px] text-amber-700 font-medium">• Salsa aparte</p>
              <p className="pt-1 font-bold text-zinc-950 tabular-nums">$460.00 MXN</p>
            </div>
            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-1.5">
              <p className="font-bold text-zinc-950 inline-flex items-center gap-1.5">
                <ChefHat className="h-3.5 w-3.5 text-emerald-600" /> Receta descontada
              </p>
              <p className="text-zinc-600">Rib Eye: -320 g</p>
              <p className="text-zinc-600">Tortilla maíz: -6 pzas</p>
              <p className="pt-1 font-semibold text-emerald-700">Margen: 64%</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const config = slug ? productsCatalog[slug] : undefined;

  if (!config) {
    return <Navigate to="/" replace />;
  }

  const otherModules = Object.values(productsCatalog)
    .filter((p) => p.slug !== config.slug)
    .slice(0, 4);

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <Navbar />

      {/* Product Hero */}
      <section className="puntual-hero-surface border-b border-zinc-200/70 py-16 sm:py-24 relative overflow-hidden">
        <div className="absolute inset-0 puntual-architectural-grid pointer-events-none [mask-image:linear-gradient(to_bottom,white,transparent_80%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="lg:col-span-6"
          >
            <p className="text-xs font-mono font-semibold uppercase tracking-[0.16em] text-emerald-700 mb-3">
              {config.badge}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-zinc-950 leading-[1.08]">
              {config.title}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-zinc-600 leading-relaxed">
              {config.subtitle}
            </p>

            <ul className="mt-6 space-y-2.5">
              {config.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-zinc-700">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/registro"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors"
              >
                {config.ctaLabel}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/precios"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-zinc-50 text-zinc-900 font-semibold text-sm border border-zinc-200 transition-colors"
              >
                Ver planes
              </Link>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <ProductHeroVisual kind={config.visualKind} />
          </motion.div>
        </div>
      </section>

      {/* 3-Column Operational Value Strip */}
      <section className="py-14 bg-white border-b border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {config.summaryCards.map((card, i) => (
            <div key={card.title} className="p-6 rounded-2xl bg-zinc-50 border border-zinc-200/80">
              <span className="text-xs font-mono font-bold text-emerald-700">0{i + 1}</span>
              <h2 className="mt-2 font-display text-lg font-bold text-zinc-950">{card.title}</h2>
              <p className="mt-2 text-sm text-zinc-600 leading-relaxed">{card.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Deep Feature Chapters */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {config.features.map((feat) => (
            <motion.div
              key={feat.title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.4 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center p-7 sm:p-10 rounded-2xl border border-zinc-200/90 bg-zinc-50/40"
            >
              <div className="lg:col-span-8">
                <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700">
                  {feat.eyebrow}
                </p>
                <h3 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-zinc-950 tracking-tight">
                  {feat.title}
                </h3>
                <p className="mt-3 text-sm sm:text-base text-zinc-600 leading-relaxed">
                  {feat.description}
                </p>
                <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {feat.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2 text-sm text-zinc-700">
                      <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="lg:col-span-4 bg-zinc-950 text-white rounded-xl p-6 text-center lg:text-left">
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                  {feat.metricLabel}
                </p>
                <p className="mt-2 font-display text-4xl font-extrabold text-emerald-400 tabular-nums">
                  {feat.metricValue}
                </p>
                <Link
                  to="/registro"
                  className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-emerald-300"
                >
                  Probar en mi negocio
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Connected Ecosystem */}
      <section className="py-16 bg-zinc-50 border-t border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700">
                Ecosistema conectado
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-zinc-950">
                Combínalo con el resto de PuntualPOS
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {otherModules.map((mod) => (
              <Link
                key={mod.slug}
                to={`/producto/${mod.slug}`}
                className="group p-5 rounded-2xl bg-white border border-zinc-200 hover:border-emerald-500 transition-colors flex flex-col justify-between"
              >
                <div>
                  <p className="text-[11px] font-mono font-semibold text-emerald-700">{mod.badge}</p>
                  <p className="mt-2 font-display font-bold text-base text-zinc-950 group-hover:text-emerald-700 transition-colors">
                    {mod.title}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 group-hover:text-emerald-700">
                  Explorar módulo
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonial + FAQ */}
      <section className="py-20 bg-white border-t border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <div className="p-7 rounded-2xl bg-zinc-950 text-white">
              <p className="text-xs font-mono uppercase tracking-widest text-emerald-400 mb-4">
                Testimonio verificado
              </p>
              <p className="text-base sm:text-lg leading-relaxed text-zinc-100">
                “{config.testimonial.quote}”
              </p>
              <div className="mt-6 pt-4 border-t border-zinc-800">
                <p className="text-sm font-bold text-white">{config.testimonial.author}</p>
                <p className="text-xs text-zinc-400">{config.testimonial.business}</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-extrabold text-zinc-950 mb-5">
              Preguntas frecuentes sobre {config.badge}
            </h2>
            <div className="divide-y divide-zinc-200 border-t border-b border-zinc-200">
              {config.faqs.map((faq, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={faq.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="w-full py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                    >
                      <span className="font-semibold text-sm sm:text-base text-zinc-950">{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform ${
                          open ? 'rotate-180 text-emerald-600' : ''
                        }`}
                      />
                    </button>
                    {open && <p className="pb-4 text-sm text-zinc-600 leading-relaxed">{faq.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
