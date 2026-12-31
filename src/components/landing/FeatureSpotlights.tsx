import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Building2,
  CreditCard,
  FileCheck2,
  WifiOff,
} from 'lucide-react';
import PosPage from '../../pages/PosPage';
import { RealAppViewport } from './RealAppViewport';
import { IndustrySwitcherBar } from './IndustrySwitcherBar';

export function FeatureSpotlights() {
  return (
    <section id="funcionalidades" className="py-20 sm:py-28 bg-zinc-50 border-t border-zinc-200/70">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-8"
        >
          {/* Header + Key Value Points */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-7">
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-3">
                Pruébalo aquí mismo · Caja real
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight leading-tight">
                Velocidad de caja diseñada para horas pico
              </h2>
              <p className="mt-3 text-zinc-600 text-base leading-relaxed max-w-2xl">
                Esta es la caja real de PuntualPOS. Busca productos, filtra categorías, ajusta cantidades o presiona cobrar para comprobar lo directo que es operar tu mostrador.
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-3">
              <Link
                to="/app/pos"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-zinc-950 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
              >
                Abrir Punto de Venta completo
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/registro"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-200 text-sm font-semibold transition-colors"
              >
                Crear cuenta gratis
              </Link>
            </div>
          </div>

          {/* Industry Switcher for the Live Interactive POS */}
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-3.5 sm:p-4">
            <IndustrySwitcherBar
              compact
              align="left"
              label="Cambia de giro al instante para probar la caja con tus productos"
            />
          </div>

          {/* Real Interactive PosPage Embedded Directly */}
          <RealAppViewport
            urlLabel="app.puntualpos.com/app/pos"
            openTo="/app/pos"
            virtualWidth={1280}
            virtualHeight={720}
            interactive
            statusLabel="Interactivo · Caja real"
          >
            <PosPage contained preloadSampleTicket />
          </RealAppViewport>

          {/* Grounded hardware & fiscal strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {[
              { icon: WifiOff, text: 'Opera sin conexión y sincroniza al volver la red.' },
              { icon: Building2, text: 'Compatible con lectores USB, Bluetooth e impresoras 58/80mm.' },
              { icon: FileCheck2, text: 'Ticket con QR de autofactura CFDI 4.0 integrado.' },
              { icon: CreditCard, text: 'Cobro mixto: efectivo, tarjeta, transferencia y crédito.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.text}
                  className="flex items-start gap-3 p-4 rounded-xl bg-white border border-zinc-200/80 text-xs sm:text-sm text-zinc-700"
                >
                  <Icon className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
