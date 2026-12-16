import { useState, type FormEvent } from 'react';
import { Bell, Mail, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { EmailDispatchLog, NotificationSettings, SystemAlert, UserRole } from '../../shared/types.ts';

interface AlertsViewProps {
  alerts: SystemAlert[];
  settings: NotificationSettings | null;
  dispatchLogs: EmailDispatchLog[];
  userRole: UserRole;
  onRefresh: () => Promise<void>;
  onOpenCandidate: (id: string) => void;
}

export function AlertsView({
  alerts,
  settings,
  dispatchLogs,
  userRole,
  onRefresh,
  onOpenCandidate,
}: AlertsViewProps) {
  const [form, setForm] = useState<NotificationSettings>(
    settings || {
      habilitarEmail: true,
      correoRemitente: 'seleccion@mecharv.cl',
      correosDestinatarios: ['rrhh@mecharv.cl'],
      diasAlertaSinContacto: 2,
      diasAlertaEstancado: 7,
      alertarEntrevistasProximas: true,
      alertarPsicologicosPendientes: true,
      alertarReferenciasPendientes: true,
      alertarDocumentacionPendiente: true,
    }
  );
  const [emailsText, setEmailsText] = useState((settings?.correosDestinatarios || ['rrhh@mecharv.cl']).join(', '));
  const [savedMsg, setSavedMsg] = useState('');

  const canConfigure = userRole === 'ADMIN' || userRole === 'RRHH';

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSavedMsg('');
    const updated = {
      ...form,
      correosDestinatarios: emailsText
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    };
    await api.updateNotificationSettings(updated);
    await onRefresh();
    setSavedMsg('Configuración de alertas y correo guardada.');
  }

  async function handleDispatchSummary() {
    setSavedMsg('');
    await api.dispatchNotifications();
    await onRefresh();
    setSavedMsg('Resumen de alertas registrado en cola local de envío.');
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Live Automatic Alerts */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#0F1F17] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#15803D]" />
              <span>Alertas automáticas del sistema</span>
            </h2>
            <p className="text-xs text-[#4A6355] mt-0.5">
              Monitoreo en tiempo real de retrasos, entrevistas próximas, exámenes y documentación pendiente.
            </p>
          </div>
          <span className="font-mono tabular-nums text-sm font-bold text-[#15803D] bg-emerald-50 px-3 py-1 rounded-lg">
            {alerts.length} activas
          </span>
        </div>

        <div className="space-y-2.5">
          {alerts.length === 0 ? (
            <div className="bg-white border border-[#D4E2D9] rounded-xl p-8 text-center text-sm text-[#4A6355]">
              Sin alertas pendientes en este momento. Todos los procesos se encuentran al día.
            </div>
          ) : (
            alerts.map((al) => (
              <div
                key={al.id}
                onClick={() => onOpenCandidate(al.candidatoId)}
                className="bg-white border border-[#D4E2D9] hover:border-[#15803D] rounded-xl p-4 cursor-pointer transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        al.severidad === 'alta' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <div>
                      <p className="text-sm font-bold text-[#0F1F17]">
                        {al.titulo} · <span className="text-[#15803D]">{al.candidatoNombre}</span>
                      </p>
                      <p className="text-xs text-[#4A6355] mt-0.5">{al.descripcion}</p>
                      <p className="text-[11px] text-[#6B8475] mt-1">
                        {al.cargoTitulo} · Etapa: {al.etapa}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-semibold shrink-0 ${
                      al.severidad === 'alta' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  >
                    {al.severidad === 'alta' ? 'Prioridad alta' : 'Seguimiento'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Email Notification Settings */}
      <div className="xl:col-span-5 space-y-5">
        {canConfigure && (
          <form onSubmit={handleSaveConfig} className="bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-[#0F1F17] flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#15803D]" />
              <span>Configuración de notificaciones por correo</span>
            </h3>

            {savedMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                <span>{savedMsg}</span>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm font-medium text-[#0F1F17]">
              <input
                type="checkbox"
                checked={form.habilitarEmail}
                onChange={(e) => setForm({ ...form, habilitarEmail: e.target.checked })}
                className="rounded border-[#CBDAD0] text-[#15803D]"
              />
              <span>Habilitar alertas por correo electrónico</span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Correo remitente</label>
              <input
                type="email"
                value={form.correoRemitente}
                onChange={(e) => setForm({ ...form, correoRemitente: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">
                Destinatarios (separados por coma)
              </label>
              <input
                type="text"
                value={emailsText}
                onChange={(e) => setEmailsText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Días alerta sin contacto</label>
                <input
                  type="number"
                  min={1}
                  value={form.diasAlertaSinContacto}
                  onChange={(e) => setForm({ ...form, diasAlertaSinContacto: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Días etapa estancada</label>
                <input
                  type="number"
                  min={1}
                  value={form.diasAlertaEstancado}
                  onChange={(e) => setForm({ ...form, diasAlertaEstancado: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs text-[#2E4739]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.alertarEntrevistasProximas}
                  onChange={(e) => setForm({ ...form, alertarEntrevistasProximas: e.target.checked })}
                />
                <span>Alertar entrevistas próximas (48 hrs)</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.alertarPsicologicosPendientes}
                  onChange={(e) => setForm({ ...form, alertarPsicologicosPendientes: e.target.checked })}
                />
                <span>Alertar exámenes psicológicos pendientes</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.alertarReferenciasPendientes}
                  onChange={(e) => setForm({ ...form, alertarReferenciasPendientes: e.target.checked })}
                />
                <span>Alertar referencias laborales pendientes</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.alertarDocumentacionPendiente}
                  onChange={(e) => setForm({ ...form, alertarDocumentacionPendiente: e.target.checked })}
                />
                <span>Alertar contrataciones pendientes de documentación</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
              >
                Guardar configuración
              </button>
              <button
                type="button"
                onClick={handleDispatchSummary}
                className="px-4 py-2 text-xs font-semibold border border-[#CBDAD0] hover:bg-emerald-50 rounded-lg cursor-pointer"
              >
                Generar resumen diario
              </button>
            </div>
          </form>
        )}

        <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3">
          <h4 className="text-sm font-bold text-[#0F1F17]">Historial de resúmenes generados</h4>
          {dispatchLogs.length === 0 ? (
            <p className="text-xs text-[#5B7566]">Aún no se han generado despachos.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {dispatchLogs.map((d) => (
                <div key={d.id} className="p-2.5 border border-[#EEF4F0] rounded-lg text-xs">
                  <p className="font-semibold text-[#0F1F17]">{d.asunto}</p>
                  <p className="text-[#4A6355]">{d.resumen}</p>
                  <p className="text-[11px] text-[#6B8475]">
                    {new Date(d.fecha).toLocaleString('es-CL')} · {d.destinatarios.join(', ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
