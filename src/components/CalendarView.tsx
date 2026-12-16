import { useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Plus, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { CalendarEvent, Candidate, PublicUser, UserRole } from '../../shared/types.ts';

interface CalendarViewProps {
  events: CalendarEvent[];
  candidates: Candidate[];
  users: PublicUser[];
  userRole: UserRole;
  onRefresh: () => Promise<void>;
  onOpenCandidate: (id: string) => void;
}

export function CalendarView({
  events,
  candidates,
  users,
  userRole,
  onRefresh,
  onOpenCandidate,
}: CalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [filterType, setFilterType] = useState('');

  const [form, setForm] = useState({
    titulo: '',
    tipo: 'Entrevista Técnica' as CalendarEvent['tipo'],
    fechaHora: new Date().toISOString().slice(0, 16),
    duracionMinutos: 45,
    candidatoId: candidates[0]?.id || '',
    responsableNombre: users[0]?.nombre || '',
    modalidad: 'Presencial' as CalendarEvent['modalidad'],
    notas: '',
    estado: 'Programada' as CalendarEvent['estado'],
  });

  const daysInGrid = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday first
    const totalDays = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ dateStr: string; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ dateStr: `empty-pre-${i}`, day: null });
    for (let d = 1; d <= totalDays; d++) {
      const m = String(month + 1).padStart(2, '0');
      const dayStr = String(d).padStart(2, '0');
      cells.push({ dateStr: `${year}-${m}-${dayStr}`, day: d });
    }
    return cells;
  }, [currentMonth]);

  const filteredEvents = useMemo(() => {
    return events.filter((e) => !filterType || e.tipo === filterType);
  }, [events, filterType]);

  function openNew(defaultDate?: string) {
    setEditing(null);
    setForm({
      titulo: '',
      tipo: 'Entrevista Técnica',
      fechaHora: defaultDate ? `${defaultDate}T10:00` : new Date().toISOString().slice(0, 16),
      duracionMinutos: 45,
      candidatoId: candidates[0]?.id || '',
      responsableNombre: users[0]?.nombre || '',
      modalidad: 'Presencial',
      notas: '',
      estado: 'Programada',
    });
    setShowModal(true);
  }

  function openEdit(evt: CalendarEvent) {
    setEditing(evt);
    setForm({
      titulo: evt.titulo,
      tipo: evt.tipo,
      fechaHora: evt.fechaHora.slice(0, 16),
      duracionMinutos: evt.duracionMinutos,
      candidatoId: evt.candidatoId,
      responsableNombre: evt.responsableNombre,
      modalidad: evt.modalidad,
      notas: evt.notas,
      estado: evt.estado,
    });
    setShowModal(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (editing) {
      await api.updateCalendarEvent(editing.id, form);
    } else {
      const cand = candidates.find((c) => c.id === form.candidatoId);
      await api.createCalendarEvent({
        ...form,
        titulo: form.titulo || `${form.tipo} — ${cand?.nombreCompleto || 'Postulante'}`,
      });
    }
    setShowModal(false);
    await onRefresh();
  }

  const monthLabel = currentMonth.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F1F17]">Agenda y Calendario de Selección</h2>
          <p className="text-xs text-[#4A6355]">
            Contactos programados, exámenes psicológicos, entrevistas técnicas, evaluaciones finales e ingresos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2 text-xs border border-[#CBDAD0] rounded-lg bg-white"
          >
            <option value="">Todas las actividades</option>
            <option value="Contacto">Contactos programados</option>
            <option value="Examen Psicológico">Exámenes psicológicos</option>
            <option value="Entrevista Técnica">Entrevistas técnicas</option>
            <option value="Evaluación Final">Reuniones evaluación</option>
            <option value="Ingreso Contratación">Fechas estimadas de contratación</option>
          </select>

          <button
            onClick={() => openNew()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Agendar actividad</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Monthly Grid */}
        <div className="xl:col-span-8 bg-white border border-[#D4E2D9] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5EEE8] flex items-center justify-between bg-[#F6FAF7]">
            <h3 className="text-sm font-bold text-[#0F1F17] capitalize">{monthLabel}</h3>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))}
                className="p-1.5 rounded-lg border border-[#CBDAD0] bg-white hover:bg-emerald-50 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))}
                className="p-1.5 rounded-lg border border-[#CBDAD0] bg-white hover:bg-emerald-50 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-[#E5EEE8] bg-[#FAFDFB] text-center text-[11px] font-semibold text-[#4A6355] py-2">
            <span>Lun</span>
            <span>Mar</span>
            <span>Mié</span>
            <span>Jue</span>
            <span>Vie</span>
            <span>Sáb</span>
            <span>Dom</span>
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[#EEF4F0]">
            {daysInGrid.map((cell) => {
              const dayEvents = cell.day
                ? filteredEvents.filter((e) => e.fechaHora.slice(0, 10) === cell.dateStr)
                : [];
              return (
                <div
                  key={cell.dateStr}
                  onClick={() => cell.day && openNew(cell.dateStr)}
                  className={`min-h-[96px] p-1.5 ${cell.day ? 'bg-white hover:bg-[#F7FBF8] cursor-pointer' : 'bg-[#F8FAF9]'}`}
                >
                  {cell.day && (
                    <>
                      <span className="text-xs font-mono tabular-nums font-semibold text-[#385243]">
                        {cell.day}
                      </span>
                      <div className="mt-1 space-y-1">
                        {dayEvents.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEdit(ev);
                            }}
                            className={`w-full text-left px-1.5 py-1 rounded text-[11px] leading-tight truncate cursor-pointer ${
                              ev.estado === 'Cancelada'
                                ? 'bg-red-50 text-red-800 line-through'
                                : ev.tipo === 'Examen Psicológico'
                                  ? 'bg-emerald-100 text-emerald-950'
                                  : 'bg-[#E8F5EC] text-[#0F1F17]'
                            }`}
                          >
                            {ev.fechaHora.slice(11, 16)} {ev.candidatoNombre.split(' ')[0]}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Upcoming Agenda List */}
        <div className="xl:col-span-4 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0F1F17] flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[#15803D]" />
            <span>Próximas actividades</span>
          </h3>
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <p className="text-xs text-[#5B7566] py-6 text-center">No hay actividades agendadas.</p>
            ) : (
              filteredEvents.map((ev) => (
                <div key={ev.id} className="p-3.5 border border-[#D4E2D9] rounded-lg space-y-1.5 hover:border-[#15803D]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#15803D]">{ev.tipo}</span>
                    <span className="font-mono tabular-nums text-[#5B7566]">
                      {new Date(ev.fechaHora).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#0F1F17]">{ev.titulo}</p>
                  <p className="text-xs text-[#4A6355]">
                    Responsable: {ev.responsableNombre} · {ev.modalidad} · {ev.estado}
                  </p>
                  <div className="flex items-center gap-3 pt-1 text-xs">
                    <button onClick={() => openEdit(ev)} className="font-semibold text-[#15803D] hover:underline cursor-pointer">
                      Modificar horario / estado
                    </button>
                    {ev.candidatoId && (
                      <button
                        onClick={() => onOpenCandidate(ev.candidatoId)}
                        className="text-[#385243] hover:underline cursor-pointer"
                      >
                        Ver ficha
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Create / Edit Event Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D4E2D9] rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5EEE8] flex items-center justify-between bg-[#F6FAF7]">
              <h3 className="text-sm font-bold text-[#0F1F17]">
                {editing ? 'Modificar actividad agendada' : 'Agendar actividad'}
              </h3>
              <button onClick={() => setShowModal(false)} className="p-1 rounded hover:bg-emerald-100/60">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Tipo de actividad</label>
                <select
                  value={form.tipo}
                  onChange={(e) => setForm({ ...form, tipo: e.target.value as CalendarEvent['tipo'] })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                >
                  <option value="Contacto">Contacto</option>
                  <option value="Examen Psicológico">Examen Psicológico</option>
                  <option value="Entrevista Técnica">Entrevista Técnica</option>
                  <option value="Evaluación Final">Evaluación Final</option>
                  <option value="Ingreso Contratación">Ingreso Contratación</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Candidato</label>
                <select
                  value={form.candidatoId}
                  onChange={(e) => setForm({ ...form, candidatoId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                >
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombreCompleto} — {c.cargoTitulo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Título</label>
                <input
                  type="text"
                  value={form.titulo}
                  onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                  placeholder="Opcional: se genera automáticamente si queda vacío"
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Fecha y hora</label>
                  <input
                    type="datetime-local"
                    required
                    value={form.fechaHora}
                    onChange={(e) => setForm({ ...form, fechaHora: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Modalidad</label>
                  <select
                    value={form.modalidad}
                    onChange={(e) => setForm({ ...form, modalidad: e.target.value as CalendarEvent['modalidad'] })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                  >
                    <option value="Presencial">Presencial</option>
                    <option value="Remota">Remota</option>
                    <option value="Telefónica">Telefónica</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Responsable asignado</label>
                  <input
                    type="text"
                    value={form.responsableNombre}
                    onChange={(e) => setForm({ ...form, responsableNombre: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Estado</label>
                  <select
                    value={form.estado}
                    onChange={(e) => setForm({ ...form, estado: e.target.value as CalendarEvent['estado'] })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                  >
                    <option value="Programada">Programada</option>
                    <option value="Reprogramada">Reprogramada</option>
                    <option value="Completada">Completada</option>
                    <option value="Cancelada">Cancelada</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Notas</label>
                <textarea
                  rows={2}
                  value={form.notas}
                  onChange={(e) => setForm({ ...form, notas: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                {editing && (userRole === 'ADMIN' || userRole === 'RRHH') ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteCalendarEvent(editing.id);
                      setShowModal(false);
                      await onRefresh();
                    }}
                    className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    Eliminar evento
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                >
                  Guardar actividad
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
