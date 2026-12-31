import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, ChevronDown, X } from 'lucide-react';
import { Navbar } from '../components/landing/Navbar';
import { Footer } from '../components/landing/Footer';
import {
  IndustrySecondarySnapshot,
  IndustrySystemMockup,
} from '../components/industry/IndustrySystemMockup';
import { industriesCatalog } from '../data/industriesData';
import { industryPosCatalog, industryPosOrder } from '../data/industryPosCatalog';

export default function IndustryPage() {
  const { slug } = useParams<{ slug: string }>();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const config = slug ? industriesCatalog[slug] : undefined;

  if (!config) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <Navbar />

      {/* Industry Hero + Live Tailored PuntualPOS System Mockup */}
      <section className="puntual-hero-surface border-b border-zinc-200/70 pt-14 pb-20 sm:pt-20 sm:pb-24 relative overflow-hidden">
        <div className="absolute inset-0 puntual-architectural-grid pointer-events-none [mask-image:linear-gradient(to_bottom,white,transparent_80%)]" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <p className="text-xs font-mono font-semibold uppercase tracking-[0.16em] text-emerald-700 mb-3">
              {config.eyebrow}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-zinc-800 leading-[1.08] max-w-4xl mx-auto">
              {config.title}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-zinc-600 max-w-2xl mx-auto leading-relaxed">
              {config.subtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm text-zinc-700">
              {config.heroBullets.map((b) => (
                <span key={b} className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-emerald-600 stroke-[2.5]" />
                  {b}
                </span>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/registro"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors shadow-sm"
              >
                Probar gratis para {config.name}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/precios"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-zinc-50 text-zinc-900 font-semibold text-sm border border-zinc-200 transition-colors"
              >
                Ver planes desde $299/mes
              </Link>
            </div>
          </motion.div>

          {/* Interactive Industry-Specific System Preview with Real Products */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mt-10 sm:mt-12"
          >
            {/* Quick switcher across all 9 industries */}
            <div className="mb-4 flex flex-wrap items-center justify-center gap-1.5">
              {industryPosOrder.map((indSlug) => {
                const preset = industryPosCatalog[indSlug];
                const isActive = indSlug === config.slug;
                return (
                  <Link
                    key={indSlug}
                    to={`/industrias/${indSlug}`}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      isActive
                        ? 'bg-carbon-950 text-white shadow-sm'
                        : 'bg-white/90 text-carbon-600 border border-carbon-200/90 hover:border-emerald-500 hover:text-emerald-700'
                    }`}
                  >
                    {preset.shortName}
                  </Link>
                );
              })}
            </div>

            <IndustrySystemMockup slug={config.slug} />
          </motion.div>
        </div>
      </section>

      {/* Industry Workflow Pillars + Secondary Operational Screen */}
      <section className="py-20 puntual-section-glow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-2">
              Operación especializada
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-900 tracking-tight">
              Todo lo que exige el día a día en {config.name.toLowerCase()}
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {config.pillars.map((pillar, idx) => (
              <motion.div
                key={pillar.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.35, delay: idx * 0.06 }}
                className="rounded-2xl border border-zinc-200/90 bg-white p-7 flex flex-col justify-between shadow-xs"
              >
                <div>
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-700">
                    0{idx + 1} · {pillar.tag}
                  </span>
                  <h3 className="mt-3 font-display text-xl font-bold text-zinc-950 leading-snug">
                    {pillar.title}
                  </h3>
                  <ul className="mt-5 space-y-3">
                    {pillar.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5 text-sm text-zinc-700">
                        <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5 stroke-[2.5]" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Secondary tailored system screen */}
          <div className="mt-10">
            <IndustrySecondarySnapshot slug={config.slug} />
          </div>
        </div>
      </section>

      {/* Architectural Comparison Table */}
      <section className="py-20 bg-zinc-950 text-white border-t border-zinc-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-10">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-400 mb-2">
              Comparativa directa
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              {`¿Por qué elegir PuntualPOS para ${config.name.toLowerCase()}?`}
            </h2>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden">
            <div className="grid grid-cols-12 px-6 py-4 border-b border-zinc-800 text-xs font-mono uppercase tracking-wider text-zinc-400">
              <span className="col-span-8">Capacidad operativa</span>
              <span className="col-span-2 text-center text-emerald-400 font-bold">PuntualPOS</span>
              <span className="col-span-2 text-center">Tradicional</span>
            </div>
            <div className="divide-y divide-zinc-800/80">
              {config.comparisonRows.map((row) => (
                <div key={row} className="grid grid-cols-12 px-6 py-4 items-center text-sm">
                  <span className="col-span-8 text-zinc-200 pr-4">{row}</span>
                  <span className="col-span-2 flex justify-center">
                    <span className="h-6 w-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    </span>
                  </span>
                  <span className="col-span-2 flex justify-center">
                    <span className="h-6 w-6 rounded-full bg-zinc-800 text-zinc-500 flex items-center justify-center">
                      <X className="h-3.5 w-3.5" />
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 text-center">
            <Link
              to="/registro"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm transition-colors"
            >
              Comenzar 14 días gratis
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Testimonials + FAQ */}
      <section className="py-20 bg-zinc-50 border-t border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700">
              Clientes en este giro
            </p>
            {config.testimonials.map((t) => (
              <div key={t.author} className="p-6 rounded-2xl bg-white border border-zinc-200">
                <p className="text-sm text-zinc-700 leading-relaxed">“{t.quote}”</p>
                <div className="mt-4 pt-3 border-t border-zinc-100">
                  <p className="text-sm font-bold text-zinc-950">{t.author}</p>
                  <p className="text-xs text-zinc-500">{t.location}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-extrabold text-zinc-950 mb-5">
              Preguntas frecuentes · {config.name}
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
