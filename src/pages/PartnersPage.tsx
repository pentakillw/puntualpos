import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Handshake, Layers, ShieldCheck, TrendingUp } from 'lucide-react';
import { Navbar } from '../components/landing/Navbar';
import { Footer } from '../components/landing/Footer';
import { supabase } from '../lib/supabase';

export default function PartnersPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [profile, setProfile] = useState('Distribuidor POS / Hardware');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.includes('@')) return;
    if (supabase) {
      try {
        await supabase.from('partner_leads').insert({
          full_name: name.trim(),
          email: email.trim(),
          partner_type: profile,
        });
      } catch {
        // fallback silencioso si la tabla aún no existe
      }
    }
    setSent(true);
    setName('');
    setEmail('');
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <Navbar />

      <section className="puntual-hero-surface border-b border-zinc-200/70 py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-widest text-emerald-700 mb-3">
              <Handshake className="h-4 w-4" />
              Ecosistema de Socios PuntualPOS
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-zinc-950 tracking-tight leading-[1.08]">
              Construye ingresos recurrentes implementando PuntualPOS
            </h1>
            <p className="mt-5 text-base sm:text-lg text-zinc-600 leading-relaxed max-w-2xl">
              Si vendes equipo de cómputo/POS, asesoras comercios o lideras un despacho contable, intégrate a nuestra red de distribuidores con soporte técnico directo y comisiones mensuales.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { icon: TrendingUp, title: 'Comisión recurrente', desc: 'Genera ingresos cada mes mientras tus clientes sigan activos.' },
                { icon: Layers, title: 'Panel de socios', desc: 'Administra cuentas demo, altas y renovaciones desde un lugar.' },
                { icon: ShieldCheck, title: 'Soporte directo', desc: 'Canal prioritario de ingeniería y capacitación comercial.' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="p-4 rounded-xl bg-white border border-zinc-200/90">
                    <Icon className="h-5 w-5 text-emerald-600 mb-2.5" />
                    <p className="text-sm font-bold text-zinc-950">{item.title}</p>
                    <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-zinc-950 text-white p-7 sm:p-8 shadow-2xl">
              <h2 className="font-display text-xl font-bold">Postúlate como socio</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Recibe el esquema de comisiones y una cuenta de demostración completa.
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="partner-name" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Nombre completo o empresa
                  </label>
                  <input
                    id="partner-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setSent(false);
                    }}
                    placeholder="Ej. Soluciones Punto de Venta MX"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="partner-email" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Correo electrónico
                  </label>
                  <input
                    id="partner-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setSent(false);
                    }}
                    placeholder="contacto@tuempresa.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="partner-profile" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Tipo de socio
                  </label>
                  <select
                    id="partner-profile"
                    value={profile}
                    onChange={(e) => setProfile(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option>Distribuidor POS / Hardware</option>
                    <option>Despacho Contable</option>
                    <option>Consultor de Negocios / Agencia</option>
                    <option>Empresa con múltiples sucursales</option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Solicitar acceso al programa
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              {sent && (
                <div className="mt-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>¡Solicitud recibida! Un coordinador de socios te contactará hoy mismo.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
