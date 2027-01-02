import { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquare, Plus, Send } from 'lucide-react';
import { useAuth } from '../../data/authStore';
import {
  createTenantTicket,
  listMyTenantTickets,
  replyTenantTicket,
  type TenantTicketWithMessages,
  type TicketCategory,
  type TicketPriority,
} from '../../lib/superAdminApi';

interface TenantSupportModuleProps {
  onNotify: (msg: string) => void;
}

export function TenantSupportModule({ onNotify }: TenantSupportModuleProps) {
  const { organizationId, user, profile } = useAuth();
  const [tickets, setTickets] = useState<TenantTicketWithMessages[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<TicketCategory>('soporte_tecnico');
  const [priority, setPriority] = useState<TicketPriority>('media');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!organizationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await listMyTenantTickets(organizationId);
      setTickets(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch {
      // ignore if offline
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const selectedTicket = tickets.find((t) => t.id === selectedId) ?? tickets[0] ?? null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationId || !subject.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      await createTenantTicket({
        tenantId: organizationId,
        subject: subject.trim(),
        category,
        priority,
        message: message.trim(),
      });
      setSubject('');
      setMessage('');
      onNotify('Tu solicitud de soporte fue enviada al equipo de PuntualPOS.');
      await loadTickets();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationId || !user?.id || !selectedTicket || !replyText.trim()) return;
    setReplying(true);
    try {
      const authorName =
        (profile ? `${profile.first_name} ${profile.last_name}`.trim() : '') || profile?.email || 'Cliente';
      await replyTenantTicket({
        ticketId: selectedTicket.id,
        tenantId: organizationId,
        userId: user.id,
        authorName,
        body: replyText.trim(),
      });
      setReplyText('');
      await loadTickets();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo enviar tu respuesta.');
    } finally {
      setReplying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold text-carbon-950">Soporte y sugerencias</h1>
          <p className="text-xs text-carbon-500 mt-0.5">
            Envía dudas, reportes o sugerencias al equipo de PuntualPOS y da seguimiento a las respuestas aquí mismo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTickets()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer disabled:opacity-50"
        >
          {loading ? 'Actualizando…' : 'Actualizar tickets'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Formulario nuevo ticket */}
        <form onSubmit={handleCreate} className="lg:col-span-5 premium-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-carbon-900">
            <Plus className="h-4 w-4 text-emerald-600" />
            Nueva solicitud o sugerencia
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-carbon-700">Asunto</span>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ej. Duda con factura CFDI 4.0 o sugerencia para caja"
              className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] font-bold text-carbon-700">Categoría</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white"
              >
                <option value="soporte_tecnico">Soporte técnico</option>
                <option value="facturacion_cfdi">Facturación CFDI</option>
                <option value="sugerencia">Sugerencia</option>
                <option value="error_sistema">Error del sistema</option>
                <option value="suscripcion">Suscripción / plan</option>
                <option value="otro">Otro</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-bold text-carbon-700">Prioridad</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs bg-white"
              >
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
                <option value="critica">Crítica</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-carbon-700">Detalle</span>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Cuéntanos qué necesitas o qué ocurrió…"
              className="w-full px-3 py-2 rounded-xl border border-carbon-200 text-xs resize-none"
            />
          </label>

          <button
            type="submit"
            disabled={submitting || !organizationId}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Enviar a soporte
          </button>
        </form>

        {/* Historial de tickets del negocio */}
        <div className="lg:col-span-7 premium-card rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-carbon-100 flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-carbon-900">
              <MessageSquare className="h-4 w-4 text-emerald-600" />
              Mis solicitudes ({tickets.length})
            </span>
          </div>

          {loading ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            </div>
          ) : tickets.length === 0 ? (
            <p className="p-10 text-center text-xs text-carbon-500">
              Aún no has enviado solicitudes. Cuando nuestro equipo responda, verás aquí su feedback en tiempo real.
            </p>
          ) : (
            <div className="divide-y divide-carbon-100">
              <div className="flex gap-2 p-3 overflow-x-auto bg-carbon-50/60">
                {tickets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      selectedTicket?.id === t.id
                        ? 'bg-carbon-950 text-white'
                        : 'bg-white text-carbon-700 ring-1 ring-carbon-200'
                    }`}
                  >
                    {t.subject}
                  </button>
                ))}
              </div>

              {selectedTicket && (
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold text-carbon-950">{selectedTicket.subject}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      {selectedTicket.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="space-y-2.5 max-h-[280px] overflow-y-auto">
                    {selectedTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[85%] rounded-2xl p-3 text-xs ${
                          m.author_role === 'super_admin'
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-950'
                            : 'ml-auto bg-carbon-950 text-white'
                        }`}
                      >
                        <p className="text-[10px] font-bold opacity-75 mb-1">
                          {m.author_role === 'super_admin' ? `${m.author_name} (Soporte PuntualPOS)` : m.author_name}
                        </p>
                        <p className="whitespace-pre-wrap">{m.body}</p>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleReply} className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Responder en este hilo…"
                      className="flex-1 px-3 py-2 rounded-xl border border-carbon-200 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={replying || !replyText.trim()}
                      className="px-3.5 py-2 rounded-xl bg-carbon-950 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
