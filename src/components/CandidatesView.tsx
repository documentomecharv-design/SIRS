import { useMemo, useState, type FormEvent } from 'react';
import {
  Search,
  UserPlus,
  Upload,
  Sparkles,
  FileText,
  GitCompare,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import type { Candidate, JobPosition, PublicUser, UserRole, WorkflowStage } from '../../shared/types.ts';

interface CandidatesViewProps {
  candidates: Candidate[];
  positions: JobPosition[];
  stages: WorkflowStage[];
  users: PublicUser[];
  userRole: UserRole;
  onCreated: (c: Candidate) => void;
  onOpenCandidate: (id: string) => void;
}

export function CandidatesView({
  candidates,
  positions,
  stages,
  users,
  userRole,
  onCreated,
  onOpenCandidate,
}: CandidatesViewProps) {
  const [search, setSearch] = useState('');
  const [filterCargo, setFilterCargo] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);

  // Multi-select for AI comparison
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [comparisonResult, setComparisonResult] = useState<{
    resumenComparativo: string;
    criterios: Array<{
      candidatoId: string;
      nombreCompleto: string;
      afinidadEstimada: number;
      puntosFuertes: string;
      riesgosOBrechas: string;
      focoEntrevista: string;
    }>;
  } | null>(null);
  const [compareError, setCompareError] = useState('');

  // New Candidate Form state
  const [nombreCompleto, setNombreCompleto] = useState('');
  const [rut, setRut] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [domicilio, setDomicilio] = useState('');
  const [profesion, setProfesion] = useState('');
  const [formacionAcademica, setFormacionAcademica] = useState('');
  const [experienciaLaboral, setExperienciaLaboral] = useState('');
  const [cargoId, setCargoId] = useState(positions[0]?.id || '');
  const [pretensionRenta, setPretensionRenta] = useState('');
  const [disponibilidad, setDisponibilidad] = useState('Inmediata');
  const [responsableNombre, setResponsableNombre] = useState('');
  const [consentimientoDatos, setConsentimientoDatos] = useState(true);
  const [cvArchivoId, setCvArchivoId] = useState<string | undefined>(undefined);
  const [cvFileName, setCvFileName] = useState('');
  const [aiMissingInfo, setAiMissingInfo] = useState<string[]>([]);
  const [aiResumen, setAiResumen] = useState('');
  const [extractingAI, setExtractingAI] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const canCreate = userRole === 'ADMIN' || userRole === 'RRHH';

  const filtered = useMemo(() => {
    return candidates.filter((c) => {
      if (c.archivado) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          c.nombreCompleto.toLowerCase().includes(q) ||
          c.rut.toLowerCase().includes(q) ||
          c.profesion.toLowerCase().includes(q) ||
          c.cargoTitulo.toLowerCase().includes(q) ||
          c.correo.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (filterCargo && c.cargoId !== filterCargo) return false;
      if (filterStage && c.etapaActual !== filterStage) return false;
      return true;
    });
  }, [candidates, search, filterCargo, filterStage]);

  function resetForm() {
    setNombreCompleto('');
    setRut('');
    setTelefono('');
    setCorreo('');
    setDomicilio('');
    setProfesion('');
    setFormacionAcademica('');
    setExperienciaLaboral('');
    setCargoId(positions[0]?.id || '');
    setPretensionRenta('');
    setDisponibilidad('Inmediata');
    setResponsableNombre('');
    setConsentimientoDatos(true);
    setCvArchivoId(undefined);
    setCvFileName('');
    setAiMissingInfo([]);
    setAiResumen('');
    setFormError('');
  }

  async function handleCVUploadAndExtract(file: File, useAI: boolean) {
    setFormError('');
    if (useAI) {
      setExtractingAI(true);
      try {
        const res = await api.extractCVWithAI(file);
        setCvArchivoId(res.file.id);
        setCvFileName(res.file.nombreOriginal);
        if (res.extracted.nombreCompleto) setNombreCompleto(res.extracted.nombreCompleto);
        if (res.extracted.rut) setRut(res.extracted.rut);
        if (res.extracted.telefono) setTelefono(res.extracted.telefono);
        if (res.extracted.correo) setCorreo(res.extracted.correo);
        if (res.extracted.domicilio) setDomicilio(res.extracted.domicilio);
        if (res.extracted.profesion) setProfesion(res.extracted.profesion);
        if (res.extracted.formacionAcademica) setFormacionAcademica(res.extracted.formacionAcademica);
        if (res.extracted.experienciaLaboral) setExperienciaLaboral(res.extracted.experienciaLaboral);
        setAiMissingInfo(res.extracted.informacionFaltante || []);
        setAiResumen(res.extracted.resumenIA || '');
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Error en extracción IA del currículum.');
      } finally {
        setExtractingAI(false);
      }
    } else {
      try {
        const res = await api.uploadFile(file, 'cv');
        setCvArchivoId(res.file.id);
        setCvFileName(res.file.nombreOriginal);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Error al subir el archivo.');
      }
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const res = await api.createCandidate({
        nombreCompleto,
        rut,
        telefono,
        correo,
        domicilio,
        profesion,
        formacionAcademica,
        experienciaLaboral,
        cargoId,
        pretensionRenta: Number(pretensionRenta) || 0,
        disponibilidad,
        responsableNombre: responsableNombre || undefined,
        consentimientoDatos,
        cvArchivoId,
        analisisIA: aiResumen
          ? {
              resumenCV: aiResumen,
              informacionFaltante: aiMissingInfo,
              analizadoEn: new Date().toISOString(),
            }
          : undefined,
      });
      onCreated(res.candidate);
      resetForm();
      setShowNewModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el candidato.');
    } finally {
      setSaving(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleCompareSelected() {
    if (selectedIds.length < 2) return;
    setComparing(true);
    setCompareError('');
    try {
      const firstCand = candidates.find((c) => c.id === selectedIds[0]);
      const res = await api.compareCandidatesAI(selectedIds, firstCand?.cargoTitulo || 'Cargo seleccionado');
      setComparisonResult(res.comparison);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Error al generar ficha comparativa.');
    } finally {
      setComparing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F1F17]">Módulo de Candidatos</h2>
          <p className="text-xs text-[#4A6355] mt-0.5">
            Registro manual o carga automática de currículums (PDF, Word, JPG, PNG) con OCR e inteligencia artificial.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreate && selectedIds.length >= 2 && (
            <button
              onClick={handleCompareSelected}
              disabled={comparing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-[#15803D] text-[#15803D] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <GitCompare className="w-4 h-4" />
              <span>{comparing ? 'Comparando...' : `Comparativa IA (${selectedIds.length})`}</span>
            </button>
          )}

          {canCreate && (
            <button
              onClick={() => {
                resetForm();
                setShowNewModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>Ingresar candidato / Cargar CV</span>
            </button>
          )}
        </div>
      </div>

      {compareError && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{compareError}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2">
          <Search className="w-4 h-4 text-[#6B8475] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, RUT, profesión, cargo o correo..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBDAD0] rounded-lg focus:outline-none focus:border-emerald-700"
          />
        </div>

        <select
          value={filterCargo}
          onChange={(e) => setFilterCargo(e.target.value)}
          className="px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
        >
          <option value="">Todos los cargos</option>
          {positions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.titulo}
            </option>
          ))}
        </select>

        <select
          value={filterStage}
          onChange={(e) => setFilterStage(e.target.value)}
          className="px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
        >
          <option value="">Todas las etapas</option>
          {stages.map((s) => (
            <option key={s.key} value={s.key}>
              {s.nombre}
            </option>
          ))}
        </select>
      </div>

      {/* Candidates Table */}
      <div className="bg-white border border-[#D4E2D9] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#F6FAF7] text-xs text-[#4A6355] border-b border-[#E5EEE8]">
              <tr>
                {canCreate && <th className="px-4 py-3 text-left w-10">Comp.</th>}
                <th className="px-4 py-3 text-left font-semibold">Postulante</th>
                <th className="px-4 py-3 text-left font-semibold">RUT</th>
                <th className="px-4 py-3 text-left font-semibold">Cargo al que postula</th>
                <th className="px-4 py-3 text-left font-semibold">Etapa actual</th>
                <th className="px-4 py-3 text-right font-semibold">Pretensión renta</th>
                <th className="px-4 py-3 text-left font-semibold">Ingreso</th>
                <th className="px-4 py-3 text-right font-semibold">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF4F0]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-[#5B7566]">
                    No se encontraron candidatos con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const stageName = stages.find((s) => s.key === c.etapaActual)?.nombre || c.etapaActual;
                  const checked = selectedIds.includes(c.id);
                  return (
                    <tr key={c.id} className="hover:bg-[#F5FAF7] transition-colors">
                      {canCreate && (
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(c.id)}
                            aria-label={`Seleccionar ${c.nombreCompleto} para comparativa`}
                            className="rounded border-[#CBDAD0] text-[#15803D] focus:ring-emerald-600"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#0F1F17]">{c.nombreCompleto}</p>
                        <p className="text-xs text-[#5B7566]">
                          {c.profesion || 'Sin profesión'} · {c.correo || c.telefono}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#385243] whitespace-nowrap">
                        {c.rut || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-[#0F1F17] font-medium">{c.cargoTitulo}</p>
                        <p className="text-xs text-[#5B7566]">{c.area}</p>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#15803D] whitespace-nowrap">{stageName}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#0F1F17] whitespace-nowrap">
                        {c.pretensionRenta ? `$${c.pretensionRenta.toLocaleString('es-CL')}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#4A6355] whitespace-nowrap">
                        {c.fechaIngresoSistema.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => onOpenCandidate(c.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-emerald-50 border border-[#CBDAD0] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Abrir ficha
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Candidate + AI OCR Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#D4E2D9] rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5EEE8] flex items-center justify-between bg-[#F6FAF7]">
              <div>
                <h3 className="text-base font-bold text-[#0F1F17]">Registrar nuevo candidato</h3>
                <p className="text-xs text-[#4A6355]">
                  Suba el currículum para extraer datos automáticamente con IA o complete los campos manualmente.
                </p>
              </div>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg hover:bg-emerald-100/60 text-[#385243]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 overflow-y-auto space-y-5">
              {/* CV Upload + AI Extraction Box */}
              <div className="p-4 rounded-xl bg-[#F4F9F6] border border-[#C6DDD0]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#0F1F17] flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#15803D]" />
                      <span>Carga de Currículum y Análisis IA (OCR Documental)</span>
                    </p>
                    <p className="text-xs text-[#4A6355] mt-0.5">
                      Formatos soportados: PDF, Word (.doc, .docx), JPG, PNG o TXT. La IA apoya al evaluador extrayendo antecedentes.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                    <Upload className="w-4 h-4" />
                    <span>{extractingAI ? 'Analizando CV...' : 'Subir y extraer con IA'}</span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.txt"
                      disabled={extractingAI}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleCVUploadAndExtract(f, true);
                      }}
                    />
                  </label>
                </div>

                {cvFileName && (
                  <p className="mt-3 text-xs text-[#15803D] font-medium flex items-center gap-1.5">
                    <FileText className="w-4 h-4" />
                    <span>Archivo adjunto: {cvFileName}</span>
                  </p>
                )}

                {aiResumen && (
                  <div className="mt-3 pt-3 border-t border-[#D4E2D9] text-xs text-[#2E4739] space-y-1">
                    <p>
                      <span className="font-semibold">Resumen IA:</span> {aiResumen}
                    </p>
                    {aiMissingInfo.length > 0 && (
                      <p className="text-amber-800">
                        <span className="font-semibold">Información faltante detectada:</span> {aiMissingInfo.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Nombre completo *</label>
                  <input
                    type="text"
                    required
                    value={nombreCompleto}
                    onChange={(e) => setNombreCompleto(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">RUT</label>
                  <input
                    type="text"
                    value={rut}
                    onChange={(e) => setRut(e.target.value)}
                    placeholder="Ej. 18.452.910-4"
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    value={correo}
                    onChange={(e) => setCorreo(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Domicilio</label>
                  <input
                    type="text"
                    value={domicilio}
                    onChange={(e) => setDomicilio(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Profesión</label>
                  <input
                    type="text"
                    value={profesion}
                    onChange={(e) => setProfesion(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Cargo al que postula *</label>
                  <select
                    required
                    value={cargoId}
                    onChange={(e) => setCargoId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titulo} ({p.area})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Pretensión de renta ($ CLP)</label>
                  <input
                    type="number"
                    value={pretensionRenta}
                    onChange={(e) => setPretensionRenta(e.target.value)}
                    placeholder="Ej. 1800000"
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Disponibilidad para incorporarse</label>
                  <input
                    type="text"
                    value={disponibilidad}
                    onChange={(e) => setDisponibilidad(e.target.value)}
                    placeholder="Inmediata / 15 días / 30 días"
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E4739] mb-1">Responsable del proceso</label>
                  <select
                    value={responsableNombre}
                    onChange={(e) => setResponsableNombre(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                  >
                    <option value="">Usuario actual</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.nombre}>
                        {u.nombre} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2E4739] mb-1">Formación académica</label>
                <textarea
                  rows={2}
                  value={formacionAcademica}
                  onChange={(e) => setFormacionAcademica(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#2E4739] mb-1">Experiencia laboral</label>
                <textarea
                  rows={3}
                  value={experienciaLaboral}
                  onChange={(e) => setExperienciaLaboral(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F6FAF7] border border-[#D4E2D9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentimientoDatos}
                  onChange={(e) => setConsentimientoDatos(e.target.checked)}
                  className="mt-0.5 rounded border-[#CBDAD0] text-[#15803D]"
                />
                <span className="text-xs text-[#2E4739]">
                  <strong>Consentimiento de tratamiento de datos personales:</strong> Confirmo que el postulante autoriza el almacenamiento y evaluación de sus antecedentes laborales para procesos de selección en MECHARV S.A.
                </span>
              </label>

              <div className="pt-2 flex justify-end gap-3 border-t border-[#E5EEE8]">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-sm font-medium border border-[#CBDAD0] rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'Guardando...' : 'Guardar candidato'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Comparative Modal */}
      {comparisonResult && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D4E2D9] rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5EEE8] flex items-center justify-between bg-[#F6FAF7]">
              <div>
                <h3 className="text-base font-bold text-[#0F1F17]">Ficha Comparativa de Candidatos (Apoyo IA)</h3>
                <p className="text-xs text-[#4A6355]">
                  Herramienta informativa de apoyo para evaluadores. La decisión final corresponde siempre a Recursos Humanos.
                </p>
              </div>
              <button onClick={() => setComparisonResult(null)} className="p-1.5 rounded-lg hover:bg-emerald-100/60">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5">
              <div className="p-4 rounded-lg bg-[#F4F9F6] border border-[#D4E2D9] text-sm text-[#0F1F17]">
                <p className="font-semibold text-[#15803D] mb-1">Síntesis comparativa</p>
                <p>{comparisonResult.resumenComparativo}</p>
              </div>
              <div className="overflow-x-auto border border-[#D4E2D9] rounded-lg">
                <table className="w-full text-sm">
                  <thead className="bg-[#F6FAF7] text-xs text-[#4A6355] border-b border-[#D4E2D9]">
                    <tr>
                      <th className="text-left px-4 py-3 font-semibold">Candidato</th>
                      <th className="text-right px-4 py-3 font-semibold">Afinidad</th>
                      <th className="text-left px-4 py-3 font-semibold">Puntos fuertes</th>
                      <th className="text-left px-4 py-3 font-semibold">Riesgos / Brechas</th>
                      <th className="text-left px-4 py-3 font-semibold">Foco entrevista</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF4F0]">
                    {comparisonResult.criterios.map((item) => (
                      <tr key={item.candidatoId}>
                        <td className="px-4 py-3 font-semibold text-[#0F1F17]">{item.nombreCompleto}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#15803D]">
                          {item.afinidadEstimada}%
                        </td>
                        <td className="px-4 py-3 text-xs text-[#2E4739]">{item.puntosFuertes}</td>
                        <td className="px-4 py-3 text-xs text-[#2E4739]">{item.riesgosOBrechas}</td>
                        <td className="px-4 py-3 text-xs text-[#2E4739]">{item.focoEntrevista}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
