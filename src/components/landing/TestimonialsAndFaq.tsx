import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Handshake, Headphones } from 'lucide-react';

const testimonials = [
  {
    quote:
      'Migramos 4 sucursales en un fin de semana. Ahora reviso el corte de caja y las existencias desde mi teléfono sin llamar a cada tienda.',
    author: 'Carlos Mendoza',
    role: 'Ferretería El Progreso · Guadalajara',
  },
  {
    quote:
      'La autofactura con QR nos ahorró horas cada semana. Antes perdíamos tardes facturando tickets y hoy los clientes lo hacen en segundos.',
    author: 'Valeria Salgado',
    role: 'Boutique Brisa · CDMX',
  },
  {
    quote:
      'En cocina el monitor KDS eliminó las comandas perdidas en fin de semana. Los tiempos de salida bajaron desde la primera semana.',
    author: 'Mateo Villalobos',
    role: 'Restaurante Casa Brasa · Querétaro',
  },
  {
    quote:
      'En nuestra zona el internet falla seguido y PuntualPOS nunca nos ha detenido la fila. Sigue cobrando y luego sincroniza todo solo.',
    author: 'Héctor Domínguez',
    role: 'Minisúper San Ángel · Monterrey',
  },
];

const faqs = [
  {
    q: '¿En qué dispositivos puedo usar PuntualPOS?',
    a: 'Funciona en cualquier computadora con Windows o Mac, tablets iPad o Android y teléfonos celulares desde navegador actualizado, sin instalaciones pesadas.',
  },
  {
    q: '¿Puedo operar varias cajas y sucursales al mismo tiempo?',
    a: 'Sí. Toda tu información se sincroniza en la nube en tiempo real, permitiendo operar múltiples cajas y supervisar varias sucursales desde un solo panel.',
  },
  {
    q: '¿Qué pasa si se cae mi conexión a internet?',
    a: 'El modo offline te permite seguir escaneando productos, cobrando e imprimiendo tickets con normalidad. Al volver la conexión, las ventas e inventario se sincronizan solos.',
  },
  {
    q: '¿Qué impresoras, lectores de barras o cajones son compatibles?',
    a: 'Es compatible con lectores USB o Bluetooth, impresoras térmicas de 58mm y 80mm, básculas y cajones de dinero estándar sin requerir equipo propietario.',
  },
  {
    q: '¿Cómo funciona la facturación CFDI 4.0?',
    a: 'Cargas tus Sellos Digitales (CSD) del SAT una sola vez para timbrar facturas individuales, globales y activar el portal de autofactura QR en cada ticket.',
  },
  {
    q: '¿Me ayudan a importar mi catálogo actual desde Excel?',
    a: 'Sí. Puedes subir tu archivo de Excel en minutos o pedir apoyo sin costo de nuestro equipo para migrar productos, precios y existencias.',
  },
];

export function TestimonialsAndFaq() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [partnerEmail, setPartnerEmail] = useState('');
  const [partnerSent, setPartnerSent] = useState(false);

  const handlePartnerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!partnerEmail.trim() || !partnerEmail.includes('@')) return;
    setPartnerSent(true);
    setPartnerEmail('');
  };

  return (
    <>
      {/* Testimonials — editorial clean grid */}
      <section id="testimonios" className="py-20 sm:py-24 bg-zinc-50 border-t border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-3">
              Casos reales
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
              Negocios que operan con orden diario
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {testimonials.map((t) => (
              <div
                key={t.author}
                className="bg-white rounded-2xl border border-zinc-200/90 p-6 flex flex-col justify-between"
              >
                <p className="text-sm text-zinc-700 leading-relaxed">“{t.quote}”</p>
                <div className="mt-6 pt-4 border-t border-zinc-100">
                  <p className="text-sm font-bold text-zinc-950">{t.author}</p>
                  <p className="text-xs text-zinc-500 mt-0.5">{t.role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Distribuidores / Partners section */}
      <section id="distribuidores" className="py-16 sm:py-24 bg-white border-t border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-zinc-950 text-white p-8 sm:p-12 lg:p-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-widest text-emerald-400 mb-3">
                <Handshake className="h-4 w-4" />
                Programa de Distribuidores
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                ¿Vendes equipo POS o asesoras comercios? Crece con PuntualPOS
              </h2>
              <p className="mt-3 text-zinc-400 text-sm sm:text-base max-w-xl leading-relaxed">
                Ofrece un sistema confiable con comisiones recurrentes, capacitación técnica directa y panel centralizado para gestionar a tus clientes.
              </p>
              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> Ingreso mensual recurrente
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> Soporte técnico prioritario
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> Material comercial incluido
                </span>
              </div>
            </div>

            <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-6">
              <p className="text-sm font-bold text-white">Solicita información para socios</p>
              <p className="text-xs text-zinc-400 mt-1">
                Déjanos tu correo y un asesor comercial te contacta el mismo día.
              </p>
              <form onSubmit={handlePartnerSubmit} className="mt-4 space-y-3">
                <input
                  type="email"
                  required
                  value={partnerEmail}
                  onChange={(e) => {
                    setPartnerEmail(e.target.value);
                    setPartnerSent(false);
                  }}
                  placeholder="socio@tuempresa.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-bold transition-colors cursor-pointer"
                >
                  Quiero ser distribuidor
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
              {partnerSent && (
                <p className="mt-3 text-xs text-emerald-400 font-medium">
                  Recibimos tu solicitud. Te contactaremos pronto.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section id="faq" className="py-16 sm:py-24 bg-zinc-50 border-t border-zinc-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14">
            <div className="lg:col-span-4">
              <p className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-3">
                Centro de ayuda
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-zinc-950 tracking-tight">
                Preguntas frecuentes
              </h2>
              <p className="mt-3 text-zinc-600 text-sm sm:text-base leading-relaxed">
                ¿Necesitas evaluar varias sucursales o migración desde otro sistema?
              </p>

              <div className="mt-6 rounded-xl bg-white border border-zinc-200 p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-zinc-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Headphones className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-zinc-900">Soporte en español</p>
                  <p className="text-xs text-zinc-500">Atención directa sin bots eternos</p>
                </div>
              </div>

              <Link
                to="/registro"
                className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Crear cuenta de prueba
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="lg:col-span-8 divide-y divide-zinc-200 border-t border-b border-zinc-200">
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="bg-transparent">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-5 text-left flex items-center justify-between gap-4 cursor-pointer"
                    >
                      <span className="font-semibold text-sm sm:text-base text-zinc-950">{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-zinc-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180 text-emerald-600' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="pb-5 text-sm text-zinc-600 leading-relaxed pr-8">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
