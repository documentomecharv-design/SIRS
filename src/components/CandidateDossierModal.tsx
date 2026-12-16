import { useState, type FormEvent } from 'react';
import {
  X,
  Download,
  Eye,
  Upload,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
  History,
  FileText,
} from 'lucide-react';
import { api, downloadAuthorizedFile, fetchAuthorizedBlobUrl } from '../lib/api.ts';
import type {
  Candidate,
  ContactChannel,
  ContactStatus,
  FinalDecisionStatus,
  HiringStatus,
  JobPosition,
  PsychModality,
  PsychResult,
  ReferenceResult,
  TechResult,
  UserRole,
  WorkflowStage,
} from '../../shared/types.ts';

interface CandidateDossierModalProps {
  candidate: Candidate;
  positions: JobPosition[];
  stages: WorkflowStage[];
  userRole: UserRole;
  onUpdated: (c: Candidate) => void;
  onClose: () => void;
}

type DossierTab =
  | 'ficha'
  | 'contacto'
  | 'referencias'
  | 'psicologico'
  | 'tecnico'
  | 'decision'
  | 'contratacion'
  | 'historial';

export function CandidateDossierModal({
  candidate,
  positions,
  stages,
  userRole,
  onUpdated,
  onClose,
}: CandidateDossierModalProps) {
  const [tab, setTab] = useState<DossierTab>('ficha');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // CV preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');

  // General edit state
  const [editData, setEditData] = useState({
    nombreCompleto: candidate.nombreCompleto,
    rut: candidate.rut,
    telefono: candidate.telefono,
    correo: candidate.correo,
    domicilio: candidate.domicilio,
    profesion: candidate.profesion,
    pretensionRenta: candidate.pretensionRenta,
    disponibilidad: candidate.disponibilidad,
    proximaActividad: candidate.proximaActividad || '',
    formacionAcademica: candidate.formacionAcademica,
    experienciaLaboral: candidate.experienciaLaboral,
  });

  // Stage 2: Contact form
  const [contactForm, setContactForm] = useState({
    fechaHora: new Date().toISOString().slice(0, 16),
    medio: 'Teléfono' as ContactChannel,
    estado: 'Contactado' as ContactStatus,
    resultado: '',
    observaciones: '',
  });

  // Stage 3: Reference form
  const [refForm, setRefForm] = useState({
    empresaAnterior: '',
    personaReferencia: '',
    cargoReferencia: '',
    telefono: '',
    correo: '',
    relacionLaboral: '',
    desempenoInformado: '',
    motivoSalida: '',
    fortalezas: '',
    aspectosMejorar: '',
    observaciones: '',
    resultado: 'Favorable' as ReferenceResult,
  });

  // Stage 4: Psych form
  const [psychForm, setPsychForm] = useState({
    fechaAgendada: candidate.evaluacionPsicologica.fechaAgendada?.slice(0, 16) || '',
    psicologoNombre: candidate.evaluacionPsicologica.psicologoNombre || '',
    modalidad: candidate.evaluacionPsicologica.modalidad || ('Remota' as PsychModality),
    asistencia: candidate.evaluacionPsicologica.asistencia || 'Pendiente',
    conclusiones: candidate.evaluacionPsicologica.conclusiones || '',
    observaciones: candidate.evaluacionPsicologica.observaciones || '',
    recomendacion: candidate.evaluacionPsicologica.recomendacion || '',
    resultado: candidate.evaluacionPsicologica.resultado || ('Pendiente de evaluación' as PsychResult),
    agendarEnCalendario: true,
  });

  // Stage 5: Tech interview form
  const [techForm, setTechForm] = useState({
    fechaAgendada: candidate.entrevistaTecnica.fechaAgendada?.slice(0, 16) || '',
    supervisorNombre: candidate.entrevistaTecnica.supervisorNombre || '',
    areaTecnica: candidate.entrevistaTecnica.areaTecnica || candidate.area,
    conocimientosTexto: (candidate.entrevistaTecnica.conocimientosEvaluar || []).join(', '),
    asistencia: candidate.entrevistaTecnica.asistencia || 'Pendiente',
    evaluacionConocimientos: candidate.entrevistaTecnica.evaluacionConocimientos || '',
    experienciaRelacionada: candidate.entrevistaTecnica.experienciaRelacionada || '',
    evaluacionCompetencias: candidate.entrevistaTecnica.evaluacionCompetencias || '',
    fortalezas: candidate.entrevistaTecnica.fortalezas || '',
    debilidades: candidate.entrevistaTecnica.debilidades || '',
    comentariosSupervisor: candidate.entrevistaTecnica.comentariosSupervisor || '',
    recomendacionSupervisor: candidate.entrevistaTecnica.recomendacionSupervisor || '',
    resultado: candidate.entrevistaTecnica.resultado || ('Pendiente de evaluación' as TechResult),
    agendarEnCalendario: true,
  });

  // Stage 6: Final decision
  const [decisionForm, setDecisionForm] = useState({
    estado: candidate.decisionFinal.estado as FinalDecisionStatus,
    motivo: candidate.decisionFinal.motivo || '',
  });

  // Stage 7: Hiring
  const [hiringForm, setHiringForm] = useState({
    cargoContratar: candidate.contratacion?.cargoContratar || candidate.cargoTitulo,
    areaDepartamento: candidate.contratacion?.areaDepartamento || candidate.area,
    centroCosto: candidate.contratacion?.centroCosto || 'CC-100 General',
    supervisorDirecto: candidate.contratacion?.supervisorDirecto || candidate.entrevistaTecnica.supervisorNombre || '',
    rentaAcordada: candidate.contratacion?.rentaAcordada ?? candidate.pretensionRenta,
    fechaIngreso: candidate.contratacion?.fechaIngreso || '',
    tipoContrato: candidate.contratacion?.tipoContrato || ('Indefinido' as const),
    jornadaLaboral: candidate.contratacion?.jornadaLaboral || 'Lunes a Viernes 08:30 - 18:00',
    estado: candidate.contratacion?.estado || ('Pendiente de documentación' as HiringStatus),
    documentos: candidate.contratacion?.documentos || [],
  });

  // Reapply
  const [reapplyCargoId, setReapplyCargoId] = useState(positions[0]?.id || '');

  const isRRHHOrAdmin = userRole === 'ADMIN' || userRole === 'RRHH';
  const canAccessPsych = userRole === 'ADMIN' || userRole === 'RRHH' || userRole === 'PSICOLOGO';
  const canEditTech = userRole === 'ADMIN' || userRole === 'RRHH' || userRole === 'SUPERVISOR';

  const currentStageName = stages.find((s) => s.key === candidate.etapaActual)?.nombre || candidate.etapaActual;

  function clearStatus() {
    setMsg('');
    setErr('');
  }

  async function handleSaveGeneral(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.updateCandidate(candidate.id, editData);
      onUpdated(res.candidate);
      setMsg('Ficha general actualizada.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al actualizar.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewFile(fileId: string) {
    clearStatus();
    try {
      const { blobUrl, contentType } = await fetchAuthorizedBlobUrl(`/api/files/${fileId}?inline=true`);
      setPreviewUrl(blobUrl);
      setPreviewMime(contentType);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'No se pudo previsualizar el archivo.');
    }
  }

  async function handleUploadAttachment(file: File, categoria: 'cv' | 'referencia' | 'psicologico' | 'tecnico' | 'contratacion' | 'adicional') {
    clearStatus();
    setBusy(true);
    try {
      await api.uploadFile(file, categoria, candidate.id);
      const refreshed = await api.getCandidate(candidate.id);
      onUpdated(refreshed.candidate);
      setMsg(`Documento "${file.name}" cargado correctamente.`);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al subir archivo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAnalyzeAI() {
    clearStatus();
    setBusy(true);
    try {
      await api.analyzeProfileAI(candidate.id);
      const refreshed = await api.getCandidate(candidate.id);
      onUpdated(refreshed.candidate);
      setMsg('Análisis de perfil IA actualizado.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al consultar IA.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddContact(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.addContact(candidate.id, contactForm);
      onUpdated(res.candidate);
      setContactForm({ ...contactForm, resultado: '', observaciones: '' });
      setMsg('Registro de contacto guardado.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al guardar contacto.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddReference(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.addReference(candidate.id, refForm);
      onUpdated(res.candidate);
      setRefForm({
        empresaAnterior: '',
        personaReferencia: '',
        cargoReferencia: '',
        telefono: '',
        correo: '',
        relacionLaboral: '',
        desempenoInformado: '',
        motivoSalida: '',
        fortalezas: '',
        aspectosMejorar: '',
        observaciones: '',
        resultado: 'Favorable',
      });
      setMsg('Referencia laboral registrada.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al registrar referencia.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePsych(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.updatePsych(candidate.id, psychForm);
      onUpdated(res.candidate);
      setMsg('Evaluación psicológica confidencial guardada.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al guardar evaluación psicológica.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTech(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.updateTech(candidate.id, {
        ...techForm,
        conocimientosEvaluar: techForm.conocimientosTexto
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      onUpdated(res.candidate);
      setMsg('Evaluación técnica guardada.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al guardar entrevista técnica.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDecision(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.updateFinalDecision(candidate.id, decisionForm);
      onUpdated(res.candidate);
      if (res.candidate.contratacion) {
        setHiringForm({
          cargoContratar: res.candidate.contratacion.cargoContratar,
          areaDepartamento: res.candidate.contratacion.areaDepartamento,
          centroCosto: res.candidate.contratacion.centroCosto,
          supervisorDirecto: res.candidate.contratacion.supervisorDirecto,
          rentaAcordada: res.candidate.contratacion.rentaAcordada,
          fechaIngreso: res.candidate.contratacion.fechaIngreso,
          tipoContrato: res.candidate.contratacion.tipoContrato,
          jornadaLaboral: res.candidate.contratacion.jornadaLaboral,
          estado: res.candidate.contratacion.estado,
          documentos: res.candidate.contratacion.documentos,
        });
      }
      setMsg('Decisión final registrada.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al registrar decisión.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveHiring(e: FormEvent) {
    e.preventDefault();
    clearStatus();
    setBusy(true);
    try {
      const res = await api.updateHiring(candidate.id, hiringForm);
      onUpdated(res.candidate);
      setMsg('Proceso de contratación actualizado.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al actualizar contratación.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReapply() {
    clearStatus();
    setBusy(true);
    try {
      const res = await api.reapplyCandidate(candidate.id, reapplyCargoId);
      onUpdated(res.candidate);
      setMsg('Nueva postulación registrada manteniendo el historial completo.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al re-postular.');
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ id: DossierTab; label: string }> = [
    { id: 'ficha', label: '1. Ficha y CV' },
    { id: 'contacto', label: '2. Contacto' },
    { id: 'referencias', label: '3. Referencias' },
    { id: 'psicologico', label: '4. Psicológico' },
    { id: 'tecnico', label: '5. Técnica' },
    { id: 'decision', label: '6. Decisión Final' },
    { id: 'contratacion', label: '7. Contratación' },
    { id: 'historial', label: 'Historial' },
  ];

  const cvFile = candidate.documentosAdicionales.find((f) => f.id === candidate.cvArchivoId);

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-[#D4E2D9] rounded-xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-4 bg-[#0C291B] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-200">
              <span>{candidate.cargoTitulo}</span>
              <span aria-hidden="true">·</span>
              <span>{candidate.area}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-white">Etapa: {currentStageName}</span>
            </div>
            <h2 className="text-lg font-bold truncate mt-0.5">{candidate.nombreCompleto}</h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isRRHHOrAdmin && (
              <select
                value={candidate.etapaActual}
                onChange={async (e) => {
                  clearStatus();
                  const res = await api.moveStage(candidate.id, e.target.value, 'Cambio manual desde ficha');
                  onUpdated(res.candidate);
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-emerald-950 border border-emerald-700 text-white"
              >
                {stages
                  .filter((s) => s.activa)
                  .sort((a, b) => a.orden - b.orden)
                  .map((s) => (
                    <option key={s.key} value={s.key}>
                      Mover a: {s.nombre}
                    </option>
                  ))}
              </select>
            )}
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-emerald-900 text-emerald-100 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Stage Tabs */}
        <div className="px-6 pt-3 bg-[#F6FAF7] border-b border-[#D4E2D9] flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                clearStatus();
                setTab(t.id);
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id
                  ? 'border-[#15803D] bg-white text-[#15803D]'
                  : 'border-transparent text-[#4A6355] hover:text-[#0F1F17]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Status banners */}
        {(msg || err) && (
          <div className="px-6 pt-3">
            {msg && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                <span>{msg}</span>
              </div>
            )}
            {err && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600" />
                <span>{err}</span>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* TAB 1: FICHA Y CV */}
          {tab === 'ficha' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handleSaveGeneral} className="lg:col-span-7 space-y-4">
                <h3 className="text-sm font-bold text-[#0F1F17]">Antecedentes personales y laborales</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Nombre completo</label>
                    <input
                      type="text"
                      disabled={!isRRHHOrAdmin}
                      value={editData.nombreCompleto}
                      onChange={(e) => setEditData({ ...editData, nombreCompleto: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">RUT</label>
                    <input
                      type="text"
                      disabled={!isRRHHOrAdmin}
                      value={editData.rut}
                      onChange={(e) => setEditData({ ...editData, rut: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Teléfono</label>
                    <input
                      type="text"
                      disabled={!isRRHHOrAdmin}
                      value={editData.telefono}
                      onChange={(e) => setEditData({ ...editData, telefono: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Correo electrónico</label>
                    <input
                      type="email"
                      disabled={!isRRHHOrAdmin}
                      value={editData.correo}
                      onChange={(e) => setEditData({ ...editData, correo: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Domicilio</label>
                    <input
                      type="text"
                      disabled={!isRRHHOrAdmin}
                      value={editData.domicilio}
                      onChange={(e) => setEditData({ ...editData, domicilio: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Profesión</label>
                    <input
                      type="text"
                      disabled={!isRRHHOrAdmin}
                      value={editData.profesion}
                      onChange={(e) => setEditData({ ...editData, profesion: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Pretensión de renta ($)</label>
                    <input
                      type="number"
                      disabled={!isRRHHOrAdmin}
                      value={editData.pretensionRenta}
                      onChange={(e) => setEditData({ ...editData, pretensionRenta: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Disponibilidad</label>
                    <input
                      type="text"
                      disabled={!isRRHHOrAdmin}
                      value={editData.disponibilidad}
                      onChange={(e) => setEditData({ ...editData, disponibilidad: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Próxima actividad pendiente</label>
                  <input
                    type="text"
                    disabled={!isRRHHOrAdmin}
                    value={editData.proximaActividad}
                    onChange={(e) => setEditData({ ...editData, proximaActividad: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Formación académica</label>
                  <textarea
                    rows={2}
                    disabled={!isRRHHOrAdmin}
                    value={editData.formacionAcademica}
                    onChange={(e) => setEditData({ ...editData, formacionAcademica: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Experiencia laboral</label>
                  <textarea
                    rows={3}
                    disabled={!isRRHHOrAdmin}
                    value={editData.experienciaLaboral}
                    onChange={(e) => setEditData({ ...editData, experienciaLaboral: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg disabled:bg-slate-50"
                  />
                </div>
                {isRRHHOrAdmin && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                  >
                    Guardar cambios de ficha
                  </button>
                )}
              </form>

              {/* Right Column: CV & AI Profile Match */}
              <div className="lg:col-span-5 space-y-5">
                <div className="p-4 rounded-xl border border-[#D4E2D9] bg-[#F8FBF9] space-y-3">
                  <h4 className="text-sm font-bold text-[#0F1F17]">Currículum y documentos adjuntos</h4>
                  {candidate.cvArchivoId ? (
                    <div className="p-3 bg-white border border-[#D4E2D9] rounded-lg flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#0F1F17] truncate flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#15803D] shrink-0" />
                        <span className="truncate">{cvFile?.nombreOriginal || 'Currículum original'}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePreviewFile(candidate.cvArchivoId!)}
                          className="p-1.5 text-xs text-[#15803D] hover:bg-emerald-50 rounded cursor-pointer"
                          title="Visualizar"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthorizedFile(
                              `/api/files/${candidate.cvArchivoId}`,
                              cvFile?.nombreOriginal || 'curriculum.pdf'
                            )
                          }
                          className="p-1.5 text-xs text-[#15803D] hover:bg-emerald-50 rounded cursor-pointer"
                          title="Descargar"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#5B7566]">Sin currículum adjunto aún.</p>
                  )}

                  {isRRHHOrAdmin && (
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#CBDAD0] bg-white hover:bg-emerald-50 rounded-lg cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#15803D]" />
                        <span>Subir / Reemplazar CV</span>
                        <input
                          type="file"
                          className="hidden"
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.txt"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadAttachment(f, 'cv');
                          }}
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#CBDAD0] bg-white hover:bg-emerald-50 rounded-lg cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#15803D]" />
                        <span>Adjuntar documento adicional</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadAttachment(f, 'adicional');
                          }}
                        />
                      </label>
                    </div>
                  )}

                  {candidate.documentosAdicionales.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[#E5EEE8]">
                      <p className="text-[11px] font-semibold text-[#4A6355]">Todos los documentos ({candidate.documentosAdicionales.length})</p>
                      {candidate.documentosAdicionales.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between text-xs py-1">
                          <span className="truncate text-[#2E4739]">
                            [{doc.categoria}] {doc.nombreOriginal}
                          </span>
                          <button
                            type="button"
                            onClick={() => downloadAuthorizedFile(`/api/files/${doc.id}`, doc.nombreOriginal)}
                            className="text-[#15803D] hover:underline ml-2 shrink-0 cursor-pointer"
                          >
                            Descargar
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* AI Profile Match */}
                <div className="p-4 rounded-xl border border-[#C6DDD0] bg-[#F4F9F6] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#0F1F17] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#15803D]" />
                      <span>Análisis de ajuste IA</span>
                    </h4>
                    {(isRRHHOrAdmin || userRole === 'SUPERVISOR') && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleAnalyzeAI}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#15803D] text-white rounded-lg hover:bg-[#166534] cursor-pointer"
                      >
                        {busy ? 'Analizando...' : 'Evaluar con IA'}
                      </button>
                    )}
                  </div>

                  {candidate.analisisIA ? (
                    <div className="space-y-2 text-xs text-[#2E4739]">
                      {candidate.analisisIA.perfilMatchPorcentaje !== undefined && (
                        <p className="font-semibold text-[#15803D]">
                          Afinidad orientativa con el cargo: {candidate.analisisIA.perfilMatchPorcentaje}%
                        </p>
                      )}
                      {candidate.analisisIA.resumenCV && <p>{candidate.analisisIA.resumenCV}</p>}
                      {candidate.analisisIA.fortalezasMatch && candidate.analisisIA.fortalezasMatch.length > 0 && (
                        <div>
                          <p className="font-semibold text-[#0F1F17]">Fortalezas detectadas:</p>
                          <ul className="list-disc pl-4">
                            {candidate.analisisIA.fortalezasMatch.map((x, i) => (
                              <li key={i}>{x}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {candidate.analisisIA.brechasDetectadas && candidate.analisisIA.brechasDetectadas.length > 0 && (
                        <div>
                          <p className="font-semibold text-amber-800">Brechas o puntos a validar:</p>
                          <ul className="list-disc pl-4">
                            {candidate.analisisIA.brechasDetectadas.map((x, i) => (
                              <li key={i}>{x}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {candidate.analisisIA.preguntasSugeridas && candidate.analisisIA.preguntasSugeridas.length > 0 && (
                        <div>
                          <p className="font-semibold text-[#0F1F17]">Preguntas sugeridas:</p>
                          <ul className="list-disc pl-4">
                            {candidate.analisisIA.preguntasSugeridas.map((x, i) => (
                              <li key={i}>{x}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <p className="text-[11px] text-[#5B7566] italic">
                        Nota: La IA apoya al equipo evaluador y nunca decide contrataciones ni rechazos autónomos.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#5B7566]">
                      Presione "Evaluar con IA" para comparar el perfil del candidato contra los requisitos del cargo.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ETAPA 2 CONTACTO */}
          {tab === 'contacto' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {isRRHHOrAdmin && (
                <form onSubmit={handleAddContact} className="lg:col-span-5 space-y-3.5 border border-[#D4E2D9] rounded-xl p-5 bg-[#F8FBF9]">
                  <h3 className="text-sm font-bold text-[#0F1F17]">Registrar gestión de contacto</h3>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Fecha y hora</label>
                    <input
                      type="datetime-local"
                      required
                      value={contactForm.fechaHora}
                      onChange={(e) => setContactForm({ ...contactForm, fechaHora: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Medio de contacto</label>
                      <select
                        value={contactForm.medio}
                        onChange={(e) => setContactForm({ ...contactForm, medio: e.target.value as ContactChannel })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Teléfono">Teléfono</option>
                        <option value="Correo electrónico">Correo electrónico</option>
                        <option value="WhatsApp">WhatsApp</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Estado</label>
                      <select
                        value={contactForm.estado}
                        onChange={(e) => setContactForm({ ...contactForm, estado: e.target.value as ContactStatus })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Pendiente">Pendiente</option>
                        <option value="Contactado">Contactado</option>
                        <option value="Sin respuesta">Sin respuesta</option>
                        <option value="No interesado">No interesado</option>
                        <option value="Descartado">Descartado</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Resultado del contacto</label>
                    <input
                      type="text"
                      required
                      value={contactForm.resultado}
                      onChange={(e) => setContactForm({ ...contactForm, resultado: e.target.value })}
                      placeholder="Ej. Confirma interés y disponibilidad"
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Observaciones</label>
                    <textarea
                      rows={3}
                      value={contactForm.observaciones}
                      onChange={(e) => setContactForm({ ...contactForm, observaciones: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                  >
                    Registrar contacto
                  </button>
                </form>
              )}

              <div className={isRRHHOrAdmin ? 'lg:col-span-7 space-y-3' : 'lg:col-span-12 space-y-3'}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0F1F17]">Historial de contactos</h3>
                  <span className="text-xs font-semibold text-[#15803D]">Estado actual: {candidate.estadoContacto}</span>
                </div>
                {candidate.contactos.length === 0 ? (
                  <p className="text-xs text-[#5B7566] p-6 border border-[#D4E2D9] rounded-xl text-center">
                    No existen contactos registrados aún.
                  </p>
                ) : (
                  candidate.contactos.map((ct) => (
                    <div key={ct.id} className="p-4 border border-[#D4E2D9] rounded-xl bg-white space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F1F17]">
                          {ct.medio} · {ct.estado}
                        </span>
                        <span className="font-mono tabular-nums text-[#5B7566]">
                          {new Date(ct.fechaHora).toLocaleString('es-CL')}
                        </span>
                      </div>
                      <p className="text-sm text-[#2E4739]">{ct.resultado}</p>
                      {ct.observaciones && <p className="text-xs text-[#5B7566]">{ct.observaciones}</p>}
                      <p className="text-[11px] text-[#6B8475]">Registrado por: {ct.registradoPor}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ETAPA 3 REFERENCIAS */}
          {tab === 'referencias' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {isRRHHOrAdmin && (
                <form onSubmit={handleAddReference} className="lg:col-span-6 space-y-3 border border-[#D4E2D9] rounded-xl p-5 bg-[#F8FBF9]">
                  <h3 className="text-sm font-bold text-[#0F1F17]">Verificar referencia laboral</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Empresa anterior *</label>
                      <input
                        type="text"
                        required
                        value={refForm.empresaAnterior}
                        onChange={(e) => setRefForm({ ...refForm, empresaAnterior: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Persona que entrega referencia *</label>
                      <input
                        type="text"
                        required
                        value={refForm.personaReferencia}
                        onChange={(e) => setRefForm({ ...refForm, personaReferencia: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Cargo del referenciador</label>
                      <input
                        type="text"
                        value={refForm.cargoReferencia}
                        onChange={(e) => setRefForm({ ...refForm, cargoReferencia: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Relación laboral</label>
                      <input
                        type="text"
                        value={refForm.relacionLaboral}
                        onChange={(e) => setRefForm({ ...refForm, relacionLaboral: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Teléfono</label>
                      <input
                        type="text"
                        value={refForm.telefono}
                        onChange={(e) => setRefForm({ ...refForm, telefono: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Correo electrónico</label>
                      <input
                        type="email"
                        value={refForm.correo}
                        onChange={(e) => setRefForm({ ...refForm, correo: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Desempeño laboral informado</label>
                    <textarea
                      rows={2}
                      value={refForm.desempenoInformado}
                      onChange={(e) => setRefForm({ ...refForm, desempenoInformado: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Motivo de salida</label>
                      <input
                        type="text"
                        value={refForm.motivoSalida}
                        onChange={(e) => setRefForm({ ...refForm, motivoSalida: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Resultado de referencia *</label>
                      <select
                        value={refForm.resultado}
                        onChange={(e) => setRefForm({ ...refForm, resultado: e.target.value as ReferenceResult })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Favorable">Favorable</option>
                        <option value="Favorable con observaciones">Favorable con observaciones</option>
                        <option value="Desfavorable">Desfavorable</option>
                        <option value="Pendiente">Pendiente</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Fortalezas</label>
                      <input
                        type="text"
                        value={refForm.fortalezas}
                        onChange={(e) => setRefForm({ ...refForm, fortalezas: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Aspectos por mejorar</label>
                      <input
                        type="text"
                        value={refForm.aspectosMejorar}
                        onChange={(e) => setRefForm({ ...refForm, aspectosMejorar: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Observaciones generales</label>
                    <textarea
                      rows={2}
                      value={refForm.observaciones}
                      onChange={(e) => setRefForm({ ...refForm, observaciones: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#CBDAD0] bg-white rounded-lg cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>Adjuntar respaldo</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadAttachment(f, 'referencia');
                        }}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                    >
                      Guardar referencia
                    </button>
                  </div>
                </form>
              )}

              <div className={isRRHHOrAdmin ? 'lg:col-span-6 space-y-3' : 'lg:col-span-12 space-y-3'}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0F1F17]">Referencias registradas</h3>
                  <span className="text-xs font-semibold text-[#15803D]">
                    Resultado global: {candidate.resultadoReferencias}
                  </span>
                </div>
                {candidate.referencias.length === 0 ? (
                  <p className="text-xs text-[#5B7566] p-6 border border-[#D4E2D9] rounded-xl text-center">
                    Sin referencias laborales registradas aún.
                  </p>
                ) : (
                  candidate.referencias.map((r) => (
                    <div key={r.id} className="p-4 border border-[#D4E2D9] rounded-xl bg-white space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-[#0F1F17]">{r.empresaAnterior}</span>
                        <span className="font-semibold text-[#15803D]">{r.resultado}</span>
                      </div>
                      <p className="text-[#385243]">
                        Contacto: <strong>{r.personaReferencia}</strong> ({r.cargoReferencia}) · {r.telefono} · {r.correo}
                      </p>
                      <p className="text-[#2E4739]">
                        <strong>Desempeño:</strong> {r.desempenoInformado}
                      </p>
                      <p className="text-[#2E4739]">
                        <strong>Motivo salida:</strong> {r.motivoSalida} | <strong>Fortalezas:</strong> {r.fortalezas}
                      </p>
                      {r.aspectosMejorar && (
                        <p className="text-[#4A6355]">
                          <strong>Por mejorar:</strong> {r.aspectosMejorar}
                        </p>
                      )}
                      {r.observaciones && <p className="text-[#5B7566]">{r.observaciones}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ETAPA 4 EXAMEN PSICOLÓGICO (CONFIDENCIAL) */}
          {tab === 'psicologico' && (
            <div>
              {!canAccessPsych ? (
                <div className="p-8 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9] text-center space-y-2 max-w-xl mx-auto">
                  <Lock className="w-8 h-8 text-[#15803D] mx-auto" />
                  <h3 className="text-base font-bold text-[#0F1F17]">Información Psicológica Confidencial</h3>
                  <p className="text-xs text-[#4A6355]">
                    Los informes y conclusiones psicolaborales están restringidos únicamente a Psicología, Recursos Humanos y Administración.
                  </p>
                  <p className="text-sm font-semibold text-[#0F1F17] pt-2">
                    Estado general: {candidate.evaluacionPsicologica.resultado}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSavePsych} className="space-y-4 max-w-4xl">
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#15803D] shrink-0" />
                    <span>Módulo confidencial: solo visible para Psicólogo Evaluador, Recursos Humanos y Administrador.</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Fecha y hora examen</label>
                      <input
                        type="datetime-local"
                        value={psychForm.fechaAgendada}
                        onChange={(e) => setPsychForm({ ...psychForm, fechaAgendada: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Psicólogo evaluador</label>
                      <input
                        type="text"
                        value={psychForm.psicologoNombre}
                        onChange={(e) => setPsychForm({ ...psychForm, psicologoNombre: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Modalidad</label>
                      <select
                        value={psychForm.modalidad}
                        onChange={(e) => setPsychForm({ ...psychForm, modalidad: e.target.value as PsychModality })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Presencial">Presencial</option>
                        <option value="Remota">Remota</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Asistencia</label>
                      <select
                        value={psychForm.asistencia}
                        onChange={(e) =>
                          setPsychForm({ ...psychForm, asistencia: e.target.value as 'Pendiente' | 'Asistió' | 'No asistió' })
                        }
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Pendiente">Pendiente</option>
                        <option value="Asistió">Asistió</option>
                        <option value="No asistió">No asistió</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Resultado evaluación psicológica</label>
                      <select
                        value={psychForm.resultado}
                        onChange={(e) => setPsychForm({ ...psychForm, resultado: e.target.value as PsychResult })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Pendiente de evaluación">Pendiente de evaluación</option>
                        <option value="Recomendable">Recomendable</option>
                        <option value="Recomendable con observaciones">Recomendable con observaciones</option>
                        <option value="No recomendable">No recomendable</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Conclusiones del profesional</label>
                    <textarea
                      rows={3}
                      value={psychForm.conclusiones}
                      onChange={(e) => setPsychForm({ ...psychForm, conclusiones: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Observaciones relevantes</label>
                    <textarea
                      rows={2}
                      value={psychForm.observaciones}
                      onChange={(e) => setPsychForm({ ...psychForm, observaciones: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Recomendación del evaluador</label>
                    <input
                      type="text"
                      value={psychForm.recomendacion}
                      onChange={(e) => setPsychForm({ ...psychForm, recomendacion: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-[#CBDAD0] rounded-lg bg-white hover:bg-emerald-50 cursor-pointer">
                        <Upload className="w-4 h-4 text-[#15803D]" />
                        <span>Cargar informe psicológico (PDF / Word)</span>
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadAttachment(f, 'psicologico');
                          }}
                        />
                      </label>
                      {candidate.evaluacionPsicologica.informeArchivoId && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthorizedFile(
                              `/api/files/${candidate.evaluacionPsicologica.informeArchivoId}`,
                              `Informe_Psicologico_${candidate.nombreCompleto}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>Descargar informe adjunto</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                    >
                      Guardar evaluación psicológica
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 5: ETAPA 5 ENTREVISTA TÉCNICA */}
          {tab === 'tecnico' && (
            <form onSubmit={handleSaveTech} className="space-y-4 max-w-4xl">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Fecha y hora entrevista</label>
                  <input
                    type="datetime-local"
                    disabled={!canEditTech}
                    value={techForm.fechaAgendada}
                    onChange={(e) => setTechForm({ ...techForm, fechaAgendada: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Supervisor responsable</label>
                  <input
                    type="text"
                    disabled={!canEditTech}
                    value={techForm.supervisorNombre}
                    onChange={(e) => setTechForm({ ...techForm, supervisorNombre: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Área técnica</label>
                  <input
                    type="text"
                    disabled={!canEditTech}
                    value={techForm.areaTecnica}
                    onChange={(e) => setTechForm({ ...techForm, areaTecnica: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Asistencia</label>
                  <select
                    disabled={!canEditTech}
                    value={techForm.asistencia}
                    onChange={(e) =>
                      setTechForm({ ...techForm, asistencia: e.target.value as 'Pendiente' | 'Asistió' | 'No asistió' })
                    }
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                  >
                    <option value="Pendiente">Pendiente</option>
                    <option value="Asistió">Asistió</option>
                    <option value="No asistió">No asistió</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Resultado evaluación técnica</label>
                  <select
                    disabled={!canEditTech}
                    value={techForm.resultado}
                    onChange={(e) => setTechForm({ ...techForm, resultado: e.target.value as TechResult })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                  >
                    <option value="Pendiente de evaluación">Pendiente de evaluación</option>
                    <option value="Cumple con los conocimientos requeridos">Cumple con los conocimientos requeridos</option>
                    <option value="Cumple parcialmente">Cumple parcialmente</option>
                    <option value="No cumple con los conocimientos requeridos">No cumple con los conocimientos requeridos</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">
                  Conocimientos y competencias a evaluar (separados por coma)
                </label>
                <input
                  type="text"
                  disabled={!canEditTech}
                  value={techForm.conocimientosTexto}
                  onChange={(e) => setTechForm({ ...techForm, conocimientosTexto: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Evaluación de conocimientos técnicos</label>
                  <textarea
                    rows={2}
                    disabled={!canEditTech}
                    value={techForm.evaluacionConocimientos}
                    onChange={(e) => setTechForm({ ...techForm, evaluacionConocimientos: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Experiencia relacionada con el cargo</label>
                  <textarea
                    rows={2}
                    disabled={!canEditTech}
                    value={techForm.experienciaRelacionada}
                    onChange={(e) => setTechForm({ ...techForm, experienciaRelacionada: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Fortalezas</label>
                  <input
                    type="text"
                    disabled={!canEditTech}
                    value={techForm.fortalezas}
                    onChange={(e) => setTechForm({ ...techForm, fortalezas: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Debilidades</label>
                  <input
                    type="text"
                    disabled={!canEditTech}
                    value={techForm.debilidades}
                    onChange={(e) => setTechForm({ ...techForm, debilidades: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Evaluación de competencias específicas</label>
                <input
                  type="text"
                  disabled={!canEditTech}
                  value={techForm.evaluacionCompetencias}
                  onChange={(e) => setTechForm({ ...techForm, evaluacionCompetencias: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Comentarios del supervisor</label>
                  <textarea
                    rows={2}
                    disabled={!canEditTech}
                    value={techForm.comentariosSupervisor}
                    onChange={(e) => setTechForm({ ...techForm, comentariosSupervisor: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Recomendación del supervisor</label>
                  <textarea
                    rows={2}
                    disabled={!canEditTech}
                    value={techForm.recomendacionSupervisor}
                    onChange={(e) => setTechForm({ ...techForm, recomendacionSupervisor: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-3">
                  {canEditTech && (
                    <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-[#CBDAD0] rounded-lg bg-white hover:bg-emerald-50 cursor-pointer">
                      <Upload className="w-4 h-4 text-[#15803D]" />
                      <span>Cargar informe entrevista técnica</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadAttachment(f, 'tecnico');
                        }}
                      />
                    </label>
                  )}
                  {candidate.entrevistaTecnica.informeArchivoId && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthorizedFile(
                          `/api/files/${candidate.entrevistaTecnica.informeArchivoId}`,
                          `Informe_Tecnico_${candidate.nombreCompleto}.pdf`
                        )
                      }
                      className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                    >
                      Descargar informe técnico
                    </button>
                  )}
                </div>

                {canEditTech && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                  >
                    Guardar entrevista técnica
                  </button>
                )}
              </div>
            </form>
          )}

          {/* TAB 6: ETAPA 6 EVALUACIÓN Y DECISIÓN FINAL */}
          {tab === 'decision' && (
            <div className="space-y-6 max-w-4xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9]">
                  <p className="text-xs text-[#5B7566]">Resultado contacto</p>
                  <p className="mt-1 text-sm font-bold text-[#0F1F17]">{candidate.estadoContacto}</p>
                </div>
                <div className="p-4 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9]">
                  <p className="text-xs text-[#5B7566]">Verificación referencias</p>
                  <p className="mt-1 text-sm font-bold text-[#0F1F17]">{candidate.resultadoReferencias}</p>
                </div>
                <div className="p-4 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9]">
                  <p className="text-xs text-[#5B7566]">Resultado psicológico</p>
                  <p className="mt-1 text-sm font-bold text-[#0F1F17]">{candidate.evaluacionPsicologica.resultado}</p>
                </div>
                <div className="p-4 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9]">
                  <p className="text-xs text-[#5B7566]">Resultado entrevista técnica</p>
                  <p className="mt-1 text-sm font-bold text-[#0F1F17]">{candidate.entrevistaTecnica.resultado}</p>
                </div>
              </div>

              <form onSubmit={handleSaveDecision} className="p-5 border border-[#D4E2D9] rounded-xl bg-white space-y-4">
                <h3 className="text-sm font-bold text-[#0F1F17]">Resolución de Recursos Humanos</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Decisión</label>
                    <select
                      disabled={!isRRHHOrAdmin}
                      value={decisionForm.estado}
                      onChange={(e) => setDecisionForm({ ...decisionForm, estado: e.target.value as FinalDecisionStatus })}
                      className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                    >
                      <option value="Pendiente">Pendiente</option>
                      <option value="Avanza a contratación">Avanza a contratación</option>
                      <option value="Queda en espera">Queda en espera</option>
                      <option value="Requiere una nueva evaluación">Requiere una nueva evaluación</option>
                      <option value="Es descartado">Es descartado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#385243] mb-1">Autorizado por</label>
                    <input
                      type="text"
                      readOnly
                      value={candidate.decisionFinal.autorizadoPor || 'Se registrará al guardar'}
                      className="w-full px-3 py-2 text-sm border border-[#E5EEE8] rounded-lg bg-slate-50 text-[#5B7566]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#385243] mb-1">Motivo y respaldo de la decisión</label>
                  <textarea
                    rows={3}
                    disabled={!isRRHHOrAdmin}
                    value={decisionForm.motivo}
                    onChange={(e) => setDecisionForm({ ...decisionForm, motivo: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                {isRRHHOrAdmin && (
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-[#5B7566]">
                      Al seleccionar "Avanza a contratación", el candidato pasará automáticamente a la Etapa 7.
                    </p>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-5 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                    >
                      Registrar decisión final
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* TAB 7: ETAPA 7 CONTRATACIÓN */}
          {tab === 'contratacion' && (
            <div className="space-y-5 max-w-4xl">
              {!candidate.contratacion && candidate.etapaActual !== 'contratacion' && candidate.etapaActual !== 'contratado' ? (
                <div className="p-6 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9] text-sm text-[#4A6355]">
                  El candidato aún no ha avanzado a la etapa de contratación. Registra la aprobación en la pestaña "6. Decisión Final" para habilitar automáticamente el flujo contractual.
                </div>
              ) : (
                <form onSubmit={handleSaveHiring} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Cargo a contratar</label>
                      <input
                        type="text"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.cargoContratar}
                        onChange={(e) => setHiringForm({ ...hiringForm, cargoContratar: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Área o departamento</label>
                      <input
                        type="text"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.areaDepartamento}
                        onChange={(e) => setHiringForm({ ...hiringForm, areaDepartamento: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Centro de costo</label>
                      <input
                        type="text"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.centroCosto}
                        onChange={(e) => setHiringForm({ ...hiringForm, centroCosto: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Supervisor directo</label>
                      <input
                        type="text"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.supervisorDirecto}
                        onChange={(e) => setHiringForm({ ...hiringForm, supervisorDirecto: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Renta acordada ($ CLP)</label>
                      <input
                        type="number"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.rentaAcordada}
                        onChange={(e) => setHiringForm({ ...hiringForm, rentaAcordada: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Fecha de ingreso</label>
                      <input
                        type="date"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.fechaIngreso}
                        onChange={(e) => setHiringForm({ ...hiringForm, fechaIngreso: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Tipo de contrato</label>
                      <select
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.tipoContrato}
                        onChange={(e) =>
                          setHiringForm({
                            ...hiringForm,
                            tipoContrato: e.target.value as 'Plazo Fijo' | 'Indefinido' | 'Por Obra o Faena' | 'Honorarios',
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Plazo Fijo">Plazo Fijo</option>
                        <option value="Indefinido">Indefinido</option>
                        <option value="Por Obra o Faena">Por Obra o Faena</option>
                        <option value="Honorarios">Honorarios</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Jornada laboral</label>
                      <input
                        type="text"
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.jornadaLaboral}
                        onChange={(e) => setHiringForm({ ...hiringForm, jornadaLaboral: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#385243] mb-1">Estado de contratación</label>
                      <select
                        disabled={!isRRHHOrAdmin}
                        value={hiringForm.estado}
                        onChange={(e) => setHiringForm({ ...hiringForm, estado: e.target.value as HiringStatus })}
                        className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        <option value="Pendiente de documentación">Pendiente de documentación</option>
                        <option value="Documentación completa">Documentación completa</option>
                        <option value="Contrato en preparación">Contrato en preparación</option>
                        <option value="Contrato enviado">Contrato enviado</option>
                        <option value="Contrato firmado">Contrato firmado</option>
                        <option value="Contratado">Contratado</option>
                      </select>
                    </div>
                  </div>

                  {/* Checklist de Documentación Requerida */}
                  <div className="border border-[#D4E2D9] rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-[#F6FAF7] border-b border-[#D4E2D9] flex items-center justify-between">
                      <h4 className="text-xs font-bold text-[#0F1F17]">Documentación requerida de ingreso</h4>
                      <span className="text-xs font-mono tabular-nums text-[#15803D]">
                        {hiringForm.documentos.filter((d) => d.recibido).length}/{hiringForm.documentos.length} recibidos
                      </span>
                    </div>
                    <div className="divide-y divide-[#EEF4F0]">
                      {hiringForm.documentos.map((doc, idx) => (
                        <label
                          key={doc.id}
                          className="flex items-center justify-between px-4 py-2.5 text-sm hover:bg-[#F8FBF9] cursor-pointer"
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              disabled={!isRRHHOrAdmin}
                              checked={doc.recibido}
                              onChange={(e) => {
                                const updated = [...hiringForm.documentos];
                                updated[idx] = {
                                  ...doc,
                                  recibido: e.target.checked,
                                  fechaRecepcion: e.target.checked ? new Date().toISOString() : undefined,
                                };
                                setHiringForm({ ...hiringForm, documentos: updated });
                              }}
                              className="rounded border-[#CBDAD0] text-[#15803D]"
                            />
                            <span className="text-[#0F1F17]">{doc.nombre}</span>
                            {doc.requerido && <span className="text-[11px] text-[#5B7566]">(Obligatorio)</span>}
                          </div>
                          <span className={`text-xs font-medium ${doc.recibido ? 'text-[#15803D]' : 'text-amber-700'}`}>
                            {doc.recibido ? 'Recibido' : 'Pendiente'}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {isRRHHOrAdmin && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                      >
                        Guardar proceso de contratación
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* TAB 8: HISTORIAL COMPLETO Y RE-POSTULACIÓN */}
          {tab === 'historial' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-3">
                <h3 className="text-sm font-bold text-[#0F1F17] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#15803D]" />
                  <span>Trazabilidad completa del proceso</span>
                </h3>
                <div className="border border-[#D4E2D9] rounded-xl divide-y divide-[#EEF4F0]">
                  {candidate.historialActividades.map((act) => (
                    <div key={act.id} className="p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#0F1F17]">
                          [{act.etapa}] {act.accion}
                        </span>
                        <span className="font-mono tabular-nums text-[#5B7566]">
                          {new Date(act.fecha).toLocaleString('es-CL')}
                        </span>
                      </div>
                      <p className="text-[#2E4739] mt-1">{act.detalle}</p>
                      <p className="text-[11px] text-[#6B8475] mt-0.5">Usuario: {act.usuario}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 border border-[#D4E2D9] rounded-xl bg-[#F8FBF9] space-y-3">
                  <h4 className="text-sm font-bold text-[#0F1F17]">Historial de postulaciones</h4>
                  {candidate.historialPostulaciones.map((hp) => (
                    <div key={hp.id} className="p-3 bg-white border border-[#D4E2D9] rounded-lg text-xs space-y-1">
                      <p className="font-bold text-[#0F1F17]">{hp.cargoTitulo}</p>
                      <p className="text-[#4A6355]">
                        {hp.area} · {hp.fechaPostulacion.slice(0, 10)}
                      </p>
                      <p className="font-semibold text-[#15803D]">Estado: {hp.estadoFinal}</p>
                    </div>
                  ))}

                  {isRRHHOrAdmin && (
                    <div className="pt-3 border-t border-[#D4E2D9] space-y-2">
                      <p className="text-xs font-semibold text-[#0F1F17]">Postular a otro cargo (re-postulación)</p>
                      <select
                        value={reapplyCargoId}
                        onChange={(e) => setReapplyCargoId(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-[#CBDAD0] rounded-lg bg-white"
                      >
                        {positions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.titulo} ({p.area})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleReapply}
                        className="w-full py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
                      >
                        Registrar nueva postulación
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Inline File Preview Overlay */}
        {previewUrl && (
          <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-[#D4E2D9] flex items-center justify-between">
                <span className="text-sm font-bold text-[#0F1F17]">Vista previa de documento</span>
                <button
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 bg-slate-100 p-2 overflow-auto flex items-center justify-center">
                {previewMime.startsWith('image/') ? (
                  <img src={previewUrl} alt="Documento" className="max-h-full max-w-full object-contain" />
                ) : (
                  <iframe src={previewUrl} title="Visor de documento" className="w-full h-full bg-white rounded" />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
