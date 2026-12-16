import { useMemo, useState } from 'react';
import { Search, GripVertical } from 'lucide-react';
import type { Candidate, JobPosition, UserRole, WorkflowStage } from '../../shared/types.ts';

interface KanbanViewProps {
  candidates: Candidate[];
  stages: WorkflowStage[];
  positions: JobPosition[];
  userRole: UserRole;
  onMoveStage: (candidateId: string, targetStageKey: string) => Promise<void>;
  onOpenCandidate: (id: string) => void;
}

export function KanbanView({
  candidates,
  stages,
  positions,
  userRole,
  onMoveStage,
  onOpenCandidate,
}: KanbanViewProps) {
  const [search, setSearch] = useState('');
  const [filterPosition, setFilterPosition] = useState('');
  const [filterArea, setFilterArea] = useState('');
  const [filterResponsible, setFilterResponsible] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);

  const canMove = userRole === 'ADMIN' || userRole === 'RRHH';

  const activeStages = useMemo(
    () => [...stages].filter((s) => s.activa).sort((a, b) => a.orden - b.orden),
    [stages]
  );

  const areas = useMemo(
    () => Array.from(new Set(candidates.map((c) => c.area).filter(Boolean))),
    [candidates]
  );

  const responsibles = useMemo(
    () => Array.from(new Set(candidates.map((c) => c.responsableNombre).filter(Boolean))),
    [candidates]
  );

  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (c.archivado) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !c.nombreCompleto.toLowerCase().includes(q) &&
          !c.cargoTitulo.toLowerCase().includes(q) &&
          !c.rut.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (filterPosition && c.cargoId !== filterPosition) return false;
      if (filterArea && c.area !== filterArea) return false;
      if (filterResponsible && c.responsableNombre !== filterResponsible) return false;
      if (filterDateFrom && c.fechaIngresoSistema.slice(0, 10) < filterDateFrom) return false;
      return true;
    });
  }, [candidates, search, filterPosition, filterArea, filterResponsible, filterDateFrom]);

  async function handleDrop(stageKey: string) {
    setDragOverStage(null);
    if (!canMove || !draggedId) return;
    const cand = candidates.find((c) => c.id === draggedId);
    setDraggedId(null);
    if (!cand || cand.etapaActual === stageKey) return;
    setMovingId(cand.id);
    try {
      await onMoveStage(cand.id, stageKey);
    } finally {
      setMovingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B8475] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar candidato o RUT..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBDAD0] rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>

          <select
            value={filterPosition}
            onChange={(e) => setFilterPosition(e.target.value)}
            className="px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white focus:outline-none focus:border-emerald-700"
          >
            <option value="">Todos los cargos</option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.titulo}
              </option>
            ))}
          </select>

          <select
            value={filterArea}
            onChange={(e) => setFilterArea(e.target.value)}
            className="px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white focus:outline-none focus:border-emerald-700"
          >
            <option value="">Todas las áreas</option>
            {areas.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            value={filterResponsible}
            onChange={(e) => setFilterResponsible(e.target.value)}
            className="px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white focus:outline-none focus:border-emerald-700"
          >
            <option value="">Todos los responsables</option>
            {responsibles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              title="Ingresados desde"
              className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white focus:outline-none focus:border-emerald-700"
            />
            {(search || filterPosition || filterArea || filterResponsible || filterDateFrom) && (
              <button
                onClick={() => {
                  setSearch('');
                  setFilterPosition('');
                  setFilterArea('');
                  setFilterResponsible('');
                  setFilterDateFrom('');
                }}
                className="px-3 py-2 text-xs font-medium text-[#15803D] hover:bg-emerald-50 rounded-lg whitespace-nowrap cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Horizontal Kanban Columns */}
      <div className="flex gap-4 overflow-x-auto pb-4 items-start">
        {activeStages.map((stage) => {
          const cards = filteredCandidates.filter((c) => c.etapaActual === stage.key);
          const isOver = dragOverStage === stage.key;

          return (
            <div
              key={stage.id}
              onDragOver={(e) => {
                if (!canMove) return;
                e.preventDefault();
                setDragOverStage(stage.key);
              }}
              onDragLeave={() => setDragOverStage(null)}
              onDrop={() => handleDrop(stage.key)}
              className={`w-[300px] shrink-0 rounded-xl border transition-colors ${
                isOver
                  ? 'bg-emerald-50/80 border-[#15803D]'
                  : 'bg-[#EDF3EF] border-[#D4E2D9]'
              }`}
            >
              <div className="px-3.5 py-3 border-b border-[#D4E2D9] flex items-center justify-between bg-white rounded-t-xl">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#0F1F17] truncate">{stage.nombre}</h3>
                  <p className="text-[11px] text-[#5B7566] truncate">{stage.descripcion}</p>
                </div>
                <span className="ml-2 text-xs font-mono font-bold tabular-nums text-[#15803D] bg-emerald-50 px-2 py-0.5 rounded">
                  {cards.length}
                </span>
              </div>

              <div className="p-2.5 space-y-2.5 min-h-[240px]">
                {cards.length === 0 ? (
                  <p className="text-xs text-[#6B8475] text-center py-8 px-2">
                    Sin candidatos en esta etapa
                  </p>
                ) : (
                  cards.map((c) => {
                    const days = Math.max(
                      0,
                      Math.floor((Date.now() - new Date(c.fechaIngresoSistema).getTime()) / (1000 * 60 * 60 * 24))
                    );
                    const isMoving = movingId === c.id;
                    return (
                      <div
                        key={c.id}
                        draggable={canMove}
                        onDragStart={() => setDraggedId(c.id)}
                        onDragEnd={() => {
                          setDraggedId(null);
                          setDragOverStage(null);
                        }}
                        onClick={() => onOpenCandidate(c.id)}
                        className={`bg-white border border-[#D4E2D9] rounded-lg p-3.5 hover:border-[#15803D] cursor-pointer transition-colors ${
                          isMoving ? 'opacity-50' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#0F1F17] leading-snug">
                            {c.nombreCompleto}
                          </h4>
                          {canMove && <GripVertical className="w-4 h-4 text-[#8DA697] shrink-0 mt-0.5" />}
                        </div>
                        <p className="text-xs font-medium text-[#15803D] mt-1">{c.cargoTitulo}</p>

                        <div className="mt-2.5 pt-2.5 border-t border-[#EFF5F1] space-y-1 text-xs text-[#4A6355]">
                          <div className="flex justify-between gap-2">
                            <span>Ingreso:</span>
                            <span className="font-mono tabular-nums text-[#0F1F17]">
                              {c.fechaIngresoSistema.slice(0, 10)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>Días en proceso:</span>
                            <span className="font-mono tabular-nums font-semibold text-[#0F1F17]">{days} d</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>Responsable:</span>
                            <span className="truncate max-w-[140px] text-[#0F1F17]">{c.responsableNombre}</span>
                          </div>
                        </div>

                        {c.proximaActividad && (
                          <p className="mt-2.5 pt-2 border-t border-[#EFF5F1] text-[11px] text-[#385243] leading-snug">
                            <span className="font-semibold">Próxima actividad:</span> {c.proximaActividad}
                          </p>
                        )}

                        {canMove && (
                          <div className="mt-2.5" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={c.etapaActual}
                              aria-label={`Mover etapa de ${c.nombreCompleto}`}
                              onChange={(e) => onMoveStage(c.id, e.target.value)}
                              className="w-full text-[11px] px-2 py-1 border border-[#D4E2D9] rounded bg-[#F8FBF9] text-[#2E4739]"
                            >
                              {activeStages.map((st) => (
                                <option key={st.key} value={st.key}>
                                  Etapa: {st.nombre}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
