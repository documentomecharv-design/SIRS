import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileDown, Lock } from 'lucide-react';
import { exportToExcel, exportToPDF, type ReportTableData } from '../lib/export.ts';
import type { Candidate, UserRole, WorkflowStage } from '../../shared/types.ts';

interface ReportsViewProps {
  candidates: Candidate[];
  stages: WorkflowStage[];
  userRole: UserRole;
}

type ReportType =
  | 'general'
  | 'por_cargo'
  | 'por_etapa'
  | 'psicologicas'
  | 'tecnicas'
  | 'aprobados_rechazados'
  | 'contrataciones'
  | 'efectividad';

export function ReportsView({ candidates, stages, userRole }: ReportsViewProps) {
  const [selected, setSelected] = useState<ReportType>('general');
  const canAccessPsych = userRole === 'ADMIN' || userRole === 'RRHH' || userRole === 'PSICOLOGO';

  const active = useMemo(() => candidates.filter((c) => !c.archivado), [candidates]);

  const stageLabel = (key: string) => stages.find((s) => s.key === key)?.nombre || key;

  const reportData: ReportTableData = useMemo(() => {
    switch (selected) {
      case 'por_cargo': {
        const grouped = new Map<string, Candidate[]>();
        for (const c of active) {
          const list = grouped.get(c.cargoTitulo) || [];
          list.push(c);
          grouped.set(c.cargoTitulo, list);
        }
        return {
          title: 'Candidatos por Cargo',
          subtitle: 'Consolidado por vacante y estado de avance',
          filenameBase: 'SIRS_Candidatos_Por_Cargo',
          columns: ['Cargo', 'Área', 'Total Postulantes', 'En Proceso', 'Contratados', 'Descartados'],
          rows: Array.from(grouped.entries()).map(([cargo, list]) => [
            cargo,
            list[0]?.area || '',
            list.length,
            list.filter((x) => x.etapaActual !== 'contratado' && x.etapaActual !== 'descartado').length,
            list.filter((x) => x.etapaActual === 'contratado').length,
            list.filter((x) => x.etapaActual === 'descartado').length,
          ]),
        };
      }
      case 'por_etapa':
        return {
          title: 'Candidatos por Etapa',
          subtitle: 'Distribución del pipeline de selección',
          filenameBase: 'SIRS_Candidatos_Por_Etapa',
          columns: ['Etapa', 'Cantidad', 'Postulantes'],
          rows: stages.map((s) => {
            const list = active.filter((c) => c.etapaActual === s.key);
            return [s.nombre, list.length, list.map((c) => c.nombreCompleto).join(', ') || '—'];
          }),
        };
      case 'psicologicas':
        return {
          title: 'Evaluaciones Psicológicas (Confidencial)',
          subtitle: 'Acceso restringido a personal autorizado',
          filenameBase: 'SIRS_Evaluaciones_Psicologicas',
          columns: ['Candidato', 'Cargo', 'Fecha', 'Psicólogo', 'Modalidad', 'Asistencia', 'Resultado', 'Recomendación'],
          rows: active.map((c) => [
            c.nombreCompleto,
            c.cargoTitulo,
            c.evaluacionPsicologica.fechaAgendada ? c.evaluacionPsicologica.fechaAgendada.slice(0, 10) : 'Sin agendar',
            c.evaluacionPsicologica.psicologoNombre || '—',
            c.evaluacionPsicologica.modalidad,
            c.evaluacionPsicologica.asistencia,
            c.evaluacionPsicologica.resultado,
            c.evaluacionPsicologica.recomendacion || '—',
          ]),
        };
      case 'tecnicas':
        return {
          title: 'Evaluaciones Técnicas',
          subtitle: 'Resultados de entrevistas con supervisores de área',
          filenameBase: 'SIRS_Evaluaciones_Tecnicas',
          columns: ['Candidato', 'Cargo', 'Supervisor', 'Área Técnica', 'Asistencia', 'Resultado', 'Recomendación'],
          rows: active.map((c) => [
            c.nombreCompleto,
            c.cargoTitulo,
            c.entrevistaTecnica.supervisorNombre || '—',
            c.entrevistaTecnica.areaTecnica || c.area,
            c.entrevistaTecnica.asistencia,
            c.entrevistaTecnica.resultado,
            c.entrevistaTecnica.recomendacionSupervisor || '—',
          ]),
        };
      case 'aprobados_rechazados':
        return {
          title: 'Candidatos Aprobados y Rechazados',
          subtitle: 'Resoluciones finales de Recursos Humanos',
          filenameBase: 'SIRS_Aprobados_Rechazados',
          columns: ['Candidato', 'RUT', 'Cargo', 'Decisión Final', 'Motivo', 'Autorizado Por', 'Fecha'],
          rows: active
            .filter((c) => c.decisionFinal.estado !== 'Pendiente' || c.etapaActual === 'descartado')
            .map((c) => [
              c.nombreCompleto,
              c.rut,
              c.cargoTitulo,
              c.decisionFinal.estado,
              c.decisionFinal.motivo || '—',
              c.decisionFinal.autorizadoPor || '—',
              c.decisionFinal.fechaDecision ? c.decisionFinal.fechaDecision.slice(0, 10) : '—',
            ]),
        };
      case 'contrataciones':
        return {
          title: 'Contrataciones Realizadas y en Curso',
          subtitle: 'Detalle contractual, renta acordada y centro de costo',
          filenameBase: 'SIRS_Contrataciones',
          columns: ['Candidato', 'Cargo Contratado', 'Centro Costo', 'Tipo Contrato', 'Renta Acordada', 'Fecha Ingreso', 'Estado'],
          rows: active
            .filter((c) => c.etapaActual === 'contratacion' || c.etapaActual === 'contratado' || Boolean(c.contratacion))
            .map((c) => [
              c.nombreCompleto,
              c.contratacion?.cargoContratar || c.cargoTitulo,
              c.contratacion?.centroCosto || '—',
              c.contratacion?.tipoContrato || '—',
              c.contratacion?.rentaAcordada ? `$${c.contratacion.rentaAcordada.toLocaleString('es-CL')}` : '—',
              c.contratacion?.fechaIngreso || '—',
              c.contratacion?.estado || '—',
            ]),
        };
      case 'efectividad': {
        const total = active.length;
        const contratados = active.filter((c) => c.etapaActual === 'contratado').length;
        const descartados = active.filter((c) => c.etapaActual === 'descartado').length;
        const cerrados = active.filter((c) => c.etapaActual === 'contratado' || c.etapaActual === 'descartado');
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
          title: 'Tiempo Promedio e Indicadores de Efectividad',
          subtitle: 'KPIs globales de reclutamiento MECHARV S.A.',
          filenameBase: 'SIRS_Efectividad_Reclutamiento',
          columns: ['Indicador', 'Valor', 'Observación'],
          rows: [
            ['Total candidatos registrados', total, 'Base activa del sistema'],
            ['Contrataciones completadas', contratados, 'Etapa final alcanzada'],
            ['Procesos descartados', descartados, 'No avanzaron o desistieron'],
            ['Tasa de conversión a contratación', `${total > 0 ? Math.round((contratados / total) * 100) : 0}%`, 'Contratados / Total'],
            ['Tiempo promedio de contratación/cierre', `${avgDays} días`, 'Desde ingreso hasta resolución final'],
          ],
        };
      }
      case 'general':
      default:
        return {
          title: 'Listado General de Candidatos',
          subtitle: 'Registro completo de postulantes activos',
          filenameBase: 'SIRS_Listado_General_Candidatos',
          columns: ['Nombre', 'RUT', 'Cargo', 'Área', 'Etapa Actual', 'Teléfono', 'Correo', 'Pretensión Renta', 'Ingreso'],
          rows: active.map((c) => [
            c.nombreCompleto,
            c.rut,
            c.cargoTitulo,
            c.area,
            stageLabel(c.etapaActual),
            c.telefono,
            c.correo,
            c.pretensionRenta ? `$${c.pretensionRenta.toLocaleString('es-CL')}` : '—',
            c.fechaIngresoSistema.slice(0, 10),
          ]),
        };
    }
  }, [selected, active, stages]);

  const reportOptions: Array<{ id: ReportType; label: string; restricted?: boolean }> = [
    { id: 'general', label: 'Listado general de candidatos' },
    { id: 'por_cargo', label: 'Candidatos por cargo' },
    { id: 'por_etapa', label: 'Candidatos por etapa' },
    { id: 'psicologicas', label: 'Evaluaciones psicológicas (Confidencial)', restricted: !canAccessPsych },
    { id: 'tecnicas', label: 'Evaluaciones técnicas' },
    { id: 'aprobados_rechazados', label: 'Candidatos aprobados y rechazados' },
    { id: 'contrataciones', label: 'Contrataciones realizadas' },
    { id: 'efectividad', label: 'Tiempo promedio e indicadores de efectividad' },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F1F17]">Reportes y Exportación</h2>
          <p className="text-xs text-[#4A6355]">
            Genere informes gerenciales y descárguelos en formato Excel (.xlsx) o PDF corporativo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => exportToExcel(reportData)}
            disabled={selected === 'psicologicas' && !canAccessPsych}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Exportar a Excel (.xlsx)</span>
          </button>
          <button
            onClick={() => exportToPDF(reportData)}
            disabled={selected === 'psicologicas' && !canAccessPsych}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-[#15803D] text-[#15803D] bg-white hover:bg-emerald-50 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Exportar a PDF</span>
          </button>
        </div>
      </div>

      {/* Report Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {reportOptions.map((opt) => (
          <button
            key={opt.id}
            disabled={opt.restricted}
            onClick={() => setSelected(opt.id)}
            className={`text-left p-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              opt.restricted
                ? 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'
                : selected === opt.id
                  ? 'bg-[#15803D] border-[#15803D] text-white'
                  : 'bg-white border-[#D4E2D9] text-[#0F1F17] hover:border-[#15803D]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span>{opt.label}</span>
              {opt.restricted && <Lock className="w-3.5 h-3.5 shrink-0" />}
            </div>
          </button>
        ))}
      </div>

      {/* Report Preview Table */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5EEE8] bg-[#F6FAF7]">
          <h3 className="text-sm font-bold text-[#0F1F17]">{reportData.title}</h3>
          <p className="text-xs text-[#4A6355]">{reportData.subtitle}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#FAFDFB] text-xs text-[#4A6355] border-b border-[#E5EEE8]">
              <tr>
                {reportData.columns.map((col) => (
                  <th key={col} className="text-left px-4 py-3 font-semibold whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF4F0]">
              {reportData.rows.length === 0 ? (
                <tr>
                  <td colSpan={reportData.columns.length} className="px-4 py-8 text-center text-xs text-[#5B7566]">
                    Sin registros para este reporte.
                  </td>
                </tr>
              ) : (
                reportData.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-[#F5FAF7]">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-2.5 text-xs text-[#0F1F17]">
                        {String(cell ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
