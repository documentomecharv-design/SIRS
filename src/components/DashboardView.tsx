import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import type { Candidate, JobPosition, WorkflowStage } from '../../shared/types.ts';

interface DashboardViewProps {
  candidates: Candidate[];
  stages: WorkflowStage[];
  positions: JobPosition[];
  onOpenCandidate: (id: string) => void;
  onNavigate: (section: 'candidates' | 'kanban' | 'alerts') => void;
}

export function DashboardView({
  candidates,
  stages,
  positions,
  onOpenCandidate,
  onNavigate,
}: DashboardViewProps) {
  const activeCandidates = useMemo(() => candidates.filter((c) => !c.archivado), [candidates]);

  const kpis = useMemo(() => {
    const total = activeCandidates.length;
    const enProceso = activeCandidates.filter(
      (c) => c.etapaActual !== 'contratado' && c.etapaActual !== 'descartado'
    ).length;
    const contactados = activeCandidates.filter((c) => c.estadoContacto === 'Contactado').length;
    const referenciasPendientes = activeCandidates.filter(
      (c) =>
        c.etapaActual !== 'contratado' &&
        c.etapaActual !== 'descartado' &&
        (c.etapaActual === 'referencias' || c.resultadoReferencias === 'Pendiente')
    ).length;
    const psicologicosAgendados = activeCandidates.filter(
      (c) => Boolean(c.evaluacionPsicologica.fechaAgendada) && c.evaluacionPsicologica.resultado === 'Pendiente de evaluación'
    ).length;
    const entrevistasTechPendientes = activeCandidates.filter(
      (c) => c.etapaActual === 'tecnico' && c.entrevistaTecnica.resultado === 'Pendiente de evaluación'
    ).length;
    const aprobados = activeCandidates.filter(
      (c) => c.decisionFinal.estado === 'Avanza a contratación' || c.etapaActual === 'contratado'
    ).length;
    const descartados = activeCandidates.filter((c) => c.etapaActual === 'descartado').length;
    const enContratacion = activeCandidates.filter((c) => c.etapaActual === 'contratacion').length;
    const contratados = activeCandidates.filter((c) => c.etapaActual === 'contratado').length;

    const decididos = aprobados + descartados;
    const pctAprobacion = decididos > 0 ? Math.round((aprobados / decididos) * 100) : 0;

    const cerrados = activeCandidates.filter((c) => c.etapaActual === 'contratado' || c.etapaActual === 'descartado');
    const avgDays =
      cerrados.length > 0
        ? Math.round(
            cerrados.reduce((acc, c) => {
              const d = (new Date(c.fechaUltimoCambioEtapa).getTime() - new Date(c.fechaIngresoSistema).getTime()) / (1000 * 60 * 60 * 24);
              return acc + Math.max(1, d);
            }, 0) / cerrados.length
          )
        : 0;

    return {
      total,
      enProceso,
      contactados,
      referenciasPendientes,
      psicologicosAgendados,
      entrevistasTechPendientes,
      aprobados,
      descartados,
      enContratacion,
      contratados,
      pctAprobacion,
      avgDays,
    };
  }, [activeCandidates]);

  const byStageData = useMemo(() => {
    return stages
      .filter((s) => s.activa)
      .sort((a, b) => a.orden - b.orden)
      .map((s) => ({
        etapa: s.nombre,
        cantidad: activeCandidates.filter((c) => c.etapaActual === s.key).length,
      }));
  }, [stages, activeCandidates]);

  const byPositionData = useMemo(() => {
    return positions.map((p) => ({
      cargo: p.titulo.length > 26 ? `${p.titulo.slice(0, 26)}…` : p.titulo,
      candidatos: activeCandidates.filter((c) => c.cargoId === p.id).length,
    }));
  }, [positions, activeCandidates]);

  const byAreaData = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of activeCandidates) {
      map.set(c.area || 'General', (map.get(c.area || 'General') || 0) + 1);
    }
    return Array.from(map.entries()).map(([area, cantidad]) => ({ area, cantidad }));
  }, [activeCandidates]);

  const hiringTimelineData = useMemo(() => {
    const months = new Map<string, { periodo: string; ingresos: number; contrataciones: number }>();
    for (const c of activeCandidates) {
      const mIn = c.fechaIngresoSistema.slice(0, 7);
      if (!months.has(mIn)) months.set(mIn, { periodo: mIn, ingresos: 0, contrataciones: 0 });
      months.get(mIn)!.ingresos += 1;
      if (c.etapaActual === 'contratado') {
        const mHir = (c.contratacion?.fechaIngreso || c.fechaUltimoCambioEtapa).slice(0, 7);
        if (!months.has(mHir)) months.set(mHir, { periodo: mHir, ingresos: 0, contrataciones: 0 });
        months.get(mHir)!.contrataciones += 1;
      }
    }
    return Array.from(months.values()).sort((a, b) => a.periodo.localeCompare(b.periodo));
  }, [activeCandidates]);

  const metricRows = [
    { label: 'Total candidatos registrados', value: kpis.total },
    { label: 'Candidatos en proceso', value: kpis.enProceso },
    { label: 'Candidatos contactados', value: kpis.contactados },
    { label: 'Referencias pendientes', value: kpis.referenciasPendientes },
    { label: 'Exámenes psicológicos agendados', value: kpis.psicologicosAgendados },
    { label: 'Entrevistas técnicas pendientes', value: kpis.entrevistasTechPendientes },
    { label: 'Candidatos aprobados', value: kpis.aprobados },
    { label: 'Candidatos descartados', value: kpis.descartados },
    { label: 'Procesos en contratación', value: kpis.enContratacion },
    { label: 'Contrataciones realizadas', value: kpis.contratados },
  ];

  return (
    <div className="space-y-6">
      {/* Executive summary strip */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F1F17]">Panel Ejecutivo de Selección</h2>
          <p className="text-sm text-[#4A6355] mt-1">
            Estado consolidado en tiempo real de los procesos de reclutamiento y contratación de MECHARV S.A.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div>
            <p className="text-xs text-[#5B7566]">Tasa de aprobación</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D]">{kpis.pctAprobacion}%</p>
          </div>
          <div className="h-9 w-px bg-[#D4E2D9]" />
          <div>
            <p className="text-xs text-[#5B7566]">Tiempo promedio selección</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#0F1F17]">{kpis.avgDays} días</p>
          </div>
          <div className="flex items-center gap-2 ml-2">
            <button
              onClick={() => onNavigate('kanban')}
              className="px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Ver tablero Kanban
            </button>
            <button
              onClick={() => onNavigate('candidates')}
              className="px-4 py-2 text-xs font-semibold border border-[#CBDAD0] bg-white hover:bg-emerald-50 text-[#0F1F17] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Gestionar candidatos
            </button>
          </div>
        </div>
      </div>

      {/* 10 Executive KPIs Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {metricRows.map((m) => (
          <div key={m.label} className="bg-white border border-[#D4E2D9] rounded-xl p-4">
            <p className="text-xs text-[#4A6355] font-medium leading-snug">{m.label}</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#0F1F17]">{m.value}</p>
          </div>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white border border-[#D4E2D9] rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-[#0F1F17]">Candidatos por etapa del flujo</h3>
            <p className="text-xs text-[#5B7566]">Distribución actual de postulantes activos</p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byStageData} margin={{ top: 8, right: 12, left: -12, bottom: 28 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" vertical={false} />
                <XAxis
                  dataKey="etapa"
                  tick={{ fontSize: 11, fill: '#4A6355' }}
                  angle={-22}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4A6355' }} />
                <Tooltip
                  contentStyle={{ borderRadius: 8, borderColor: '#D4E2D9', fontSize: 12 }}
                />
                <Bar dataKey="cantidad" name="Candidatos" fill="#15803D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#D4E2D9] rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-[#0F1F17]">Procesos por cargo</h3>
            <p className="text-xs text-[#5B7566]">Postulantes acumulados según perfil solicitado</p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byPositionData} layout="vertical" margin={{ top: 8, right: 20, left: 20, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#4A6355' }} />
                <YAxis type="category" dataKey="cargo" width={165} tick={{ fontSize: 11, fill: '#0F1F17' }} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#D4E2D9', fontSize: 12 }} />
                <Bar dataKey="candidatos" name="Postulantes" fill="#047857" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white border border-[#D4E2D9] rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-[#0F1F17]">Procesos por área</h3>
            <p className="text-xs text-[#5B7566]">Concentración de vacantes y postulantes por gerencia/área</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byAreaData} margin={{ top: 8, right: 12, left: -12, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" vertical={false} />
                <XAxis dataKey="area" tick={{ fontSize: 11, fill: '#4A6355' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4A6355' }} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#D4E2D9', fontSize: 12 }} />
                <Bar dataKey="cantidad" name="Procesos" fill="#16A34A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#D4E2D9] rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-base font-bold text-[#0F1F17]">Ingresos y contrataciones por período</h3>
            <p className="text-xs text-[#5B7566]">Evolución mensual de postulaciones vs cierres exitosos</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hiringTimelineData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" />
                <XAxis dataKey="periodo" tick={{ fontSize: 11, fill: '#4A6355' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#4A6355' }} />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#D4E2D9', fontSize: 12 }} />
                <Area type="monotone" dataKey="ingresos" name="Postulaciones" stroke="#0E7490" fill="#CCFBF1" strokeWidth={2} />
                <Area type="monotone" dataKey="contrataciones" name="Contrataciones" stroke="#15803D" fill="#BBF7D0" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent active processes table */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EEE8] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#0F1F17]">Seguimiento reciente de postulantes</h3>
            <p className="text-xs text-[#5B7566]">Haga clic en un candidato para abrir su ficha individual completa</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F6FAF7] text-xs text-[#4A6355] border-b border-[#E5EEE8]">
              <tr>
                <th className="text-left font-semibold px-5 py-3">Candidato</th>
                <th className="text-left font-semibold px-4 py-3">Cargo</th>
                <th className="text-left font-semibold px-4 py-3">Área</th>
                <th className="text-left font-semibold px-4 py-3">Etapa actual</th>
                <th className="text-right font-semibold px-5 py-3">Días en proceso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF4F0]">
              {activeCandidates.slice(0, 7).map((c) => {
                const days = Math.max(
                  0,
                  Math.floor((Date.now() - new Date(c.fechaIngresoSistema).getTime()) / (1000 * 60 * 60 * 24))
                );
                const stageName = stages.find((s) => s.key === c.etapaActual)?.nombre || c.etapaActual;
                return (
                  <tr
                    key={c.id}
                    onClick={() => onOpenCandidate(c.id)}
                    className="hover:bg-[#F4FAF6] cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3 font-medium text-[#0F1F17]">{c.nombreCompleto}</td>
                    <td className="px-4 py-3 text-[#385243]">{c.cargoTitulo}</td>
                    <td className="px-4 py-3 text-[#4A6355]">{c.area}</td>
                    <td className="px-4 py-3 font-medium text-[#15803D]">{stageName}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-[#0F1F17]">{days}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
