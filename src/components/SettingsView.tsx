import { useEffect, useState, type FormEvent } from 'react';
import {
  Users,
  GitBranch,
  Briefcase,
  Shield,
  HardDrive,
  Download,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api, downloadAuthorizedFile } from '../lib/api.ts';
import type {
  AuditLogEntry,
  JobPosition,
  PublicUser,
  RetentionPolicy,
  UserRole,
  WorkflowStage,
} from '../../shared/types.ts';

interface SettingsViewProps {
  userRole: UserRole;
  users: PublicUser[];
  stages: WorkflowStage[];
  positions: JobPosition[];
  onRefreshAll: () => Promise<void>;
}

type SettingsTab = 'cargos' | 'etapas' | 'usuarios' | 'auditoria' | 'local_respaldo';

export function SettingsView({
  userRole,
  users,
  stages,
  positions,
  onRefreshAll,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('cargos');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // New Position
  const [posForm, setPosForm] = useState({
    titulo: '',
    area: '',
    centroCosto: '',
    supervisorNombre: '',
    rentaReferencia: '',
    vacantes: 1,
    requisitosTexto: '',
    competenciasTexto: '',
  });

  // New Stage
  const [stageForm, setStageForm] = useState({ nombre: '', descripcion: '', color: '#15803D' });

  // New User
  const [userForm, setUserForm] = useState({
    nombre: '',
    email: '',
    role: 'RRHH' as UserRole,
    area: '',
    password: '',
  });

  // Audit, Retention & System Info
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [retention, setRetention] = useState<RetentionPolicy>({ mesesConservacion: 24, requerirConsentimiento: true });
  const [expiredCount, setExpiredCount] = useState(0);
  const [sysInfo, setSysInfo] = useState<{
    databasePath: string;
    databaseDir: string;
    uploadsDir: string;
    totalFiles: number;
    totalCandidates: number;
    backups: string[];
  } | null>(null);

  const isAdmin = userRole === 'ADMIN';

  useEffect(() => {
    if (tab === 'auditoria') {
      api.getAuditLogs().then((r) => setAuditLogs(r.logs)).catch(() => {});
      api.getRetention().then((r) => {
        setRetention(r.policy);
        setExpiredCount(r.expiredCount);
      }).catch(() => {});
    }
    if (tab === 'local_respaldo') {
      api.getSystemInfo().then(setSysInfo).catch(() => {});
    }
  }, [tab]);

  function clearNotice() {
    setMsg('');
    setErr('');
  }

  async function handleCreatePosition(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    try {
      await api.createPosition({
        titulo: posForm.titulo,
        area: posForm.area,
        centroCosto: posForm.centroCosto,
        supervisorNombre: posForm.supervisorNombre,
        rentaReferencia: Number(posForm.rentaReferencia) || 0,
        vacantes: Number(posForm.vacantes) || 1,
        requisitos: posForm.requisitosTexto.split(',').map((s) => s.trim()).filter(Boolean),
        competencias: posForm.competenciasTexto.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setPosForm({
        titulo: '',
        area: '',
        centroCosto: '',
        supervisorNombre: '',
        rentaReferencia: '',
        vacantes: 1,
        requisitosTexto: '',
        competenciasTexto: '',
      });
      await onRefreshAll();
      setMsg('Cargo creado correctamente.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al crear cargo.');
    }
  }

  async function handleCreateStage(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    try {
      await api.createStage(stageForm);
      setStageForm({ nombre: '', descripcion: '', color: '#15803D' });
      await onRefreshAll();
      setMsg('Etapa agregada al flujo de selección.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al agregar etapa.');
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    clearNotice();
    try {
      await api.createUser(userForm);
      setUserForm({ nombre: '', email: '', role: 'RRHH', area: '', password: '' });
      await onRefreshAll();
      setMsg('Usuario creado correctamente.');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Error al crear usuario.');
    }
  }

  async function handleRestoreFile(file: File) {
    clearNotice();
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.restoreBackup(parsed);
      await onRefreshAll();
      setMsg(`Base de datos restaurada con éxito (${res.totalCandidates} candidatos).`);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Archivo de respaldo inválido.');
    }
  }

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof Briefcase; adminOnly?: boolean }> = [
    { id: 'cargos', label: 'Cargos y Perfiles', icon: Briefcase },
    { id: 'etapas', label: 'Flujo Configurable', icon: GitBranch, adminOnly: true },
    { id: 'usuarios', label: 'Usuarios y Roles', icon: Users, adminOnly: true },
    { id: 'auditoria', label: 'Auditoría y Retención', icon: Shield },
    { id: 'local_respaldo', label: 'Instalación C:\\ (.vbs) y Respaldo', icon: HardDrive },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#D4E2D9] rounded-xl p-2 flex flex-wrap gap-1.5">
        {tabs
          .filter((t) => !t.adminOnly || isAdmin)
          .map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => {
                  clearNotice();
                  setTab(t.id);
                }}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  tab === t.id ? 'bg-[#15803D] text-white' : 'text-[#385243] hover:bg-emerald-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600" />
          <span>{err}</span>
        </div>
      )}

      {/* TAB: CARGOS */}
      {tab === 'cargos' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form onSubmit={handleCreatePosition} className="xl:col-span-5 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[#0F1F17]">Crear nuevo cargo / proceso</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#385243] mb-1">Título del cargo *</label>
                <input
                  type="text"
                  required
                  value={posForm.titulo}
                  onChange={(e) => setPosForm({ ...posForm, titulo: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Área / Gerencia *</label>
                <input
                  type="text"
                  required
                  value={posForm.area}
                  onChange={(e) => setPosForm({ ...posForm, area: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Centro de costo</label>
                <input
                  type="text"
                  value={posForm.centroCosto}
                  onChange={(e) => setPosForm({ ...posForm, centroCosto: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Supervisor responsable</label>
                <input
                  type="text"
                  value={posForm.supervisorNombre}
                  onChange={(e) => setPosForm({ ...posForm, supervisorNombre: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Renta referencia ($ CLP)</label>
                <input
                  type="number"
                  value={posForm.rentaReferencia}
                  onChange={(e) => setPosForm({ ...posForm, rentaReferencia: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Requisitos del perfil (separados por coma)</label>
              <textarea
                rows={2}
                value={posForm.requisitosTexto}
                onChange={(e) => setPosForm({ ...posForm, requisitosTexto: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Competencias clave (separadas por coma)</label>
              <input
                type="text"
                value={posForm.competenciasTexto}
                onChange={(e) => setPosForm({ ...posForm, competenciasTexto: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Crear cargo</span>
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F1F17]">Cargos registrados ({positions.length})</h3>
            <div className="divide-y divide-[#EEF4F0]">
              {positions.map((p) => (
                <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#0F1F17]">{p.titulo}</p>
                    <p className="text-xs text-[#4A6355]">
                      {p.area} · {p.centroCosto} · Supervisor: {p.supervisorNombre}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <span className="font-mono tabular-nums font-semibold text-[#15803D]">
                      ${p.rentaReferencia.toLocaleString('es-CL')}
                    </span>
                    <button
                      onClick={async () => {
                        await api.updatePosition(p.id, { activa: !p.activa });
                        await onRefreshAll();
                      }}
                      className="px-2.5 py-1 border border-[#CBDAD0] rounded text-xs cursor-pointer"
                    >
                      {p.activa ? 'Activo' : 'Inactivo'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: ETAPAS CONFIGURABLES */}
      {tab === 'etapas' && isAdmin && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form onSubmit={handleCreateStage} className="xl:col-span-4 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3.5 h-fit">
            <h3 className="text-sm font-bold text-[#0F1F17]">Agregar etapa personalizada</h3>
            <p className="text-xs text-[#4A6355]">
              Configure nuevas etapas sin modificar código. Aparecerán automáticamente en el tablero Kanban y en los selectores.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Nombre de la etapa *</label>
              <input
                type="text"
                required
                value={stageForm.nombre}
                onChange={(e) => setStageForm({ ...stageForm, nombre: e.target.value })}
                placeholder="Ej. Entrevista Gerencia"
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Descripción</label>
              <input
                type="text"
                value={stageForm.descripcion}
                onChange={(e) => setStageForm({ ...stageForm, descripcion: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
            >
              Agregar etapa al flujo
            </button>
          </form>

          <div className="xl:col-span-8 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F1F17]">Etapas del proceso de selección</h3>
            <div className="divide-y divide-[#EEF4F0]">
              {[...stages]
                .sort((a, b) => a.orden - b.orden)
                .map((st) => (
                  <div key={st.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#0F1F17]">
                        {st.orden}. {st.nombre}
                      </p>
                      <p className="text-xs text-[#4A6355]">{st.descripcion}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={async () => {
                          await api.updateStage(st.id, { orden: Math.max(1, st.orden - 1) });
                          await onRefreshAll();
                        }}
                        className="px-2 py-1 text-xs border border-[#CBDAD0] rounded hover:bg-emerald-50 cursor-pointer"
                      >
                        Subir
                      </button>
                      <button
                        onClick={async () => {
                          await api.updateStage(st.id, { activa: !st.activa });
                          await onRefreshAll();
                        }}
                        className="px-2.5 py-1 text-xs border border-[#CBDAD0] rounded hover:bg-emerald-50 cursor-pointer"
                      >
                        {st.activa ? 'Activa' : 'Oculta'}
                      </button>
                      {!st.esSistema && (
                        <button
                          onClick={async () => {
                            try {
                              await api.deleteStage(st.id);
                              await onRefreshAll();
                            } catch (e2) {
                              setErr(e2 instanceof Error ? e2.message : 'Error al eliminar etapa.');
                            }
                          }}
                          className="p-1.5 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          title="Eliminar etapa"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: USUARIOS Y ROLES */}
      {tab === 'usuarios' && isAdmin && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form onSubmit={handleCreateUser} className="xl:col-span-5 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3.5 h-fit">
            <h3 className="text-sm font-bold text-[#0F1F17]">Crear cuenta de usuario</h3>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Nombre completo *</label>
              <input
                type="text"
                required
                value={userForm.nombre}
                onChange={(e) => setUserForm({ ...userForm, nombre: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Correo electrónico *</label>
              <input
                type="email"
                required
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Perfil de acceso *</label>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg bg-white"
                >
                  <option value="ADMIN">Administrador</option>
                  <option value="RRHH">Recursos Humanos</option>
                  <option value="PSICOLOGO">Psicólogo</option>
                  <option value="SUPERVISOR">Supervisor Técnico</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#385243] mb-1">Área</label>
                <input
                  type="text"
                  value={userForm.area}
                  onChange={(e) => setUserForm({ ...userForm, area: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">Contraseña inicial *</label>
              <input
                type="password"
                required
                minLength={6}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
            >
              Crear usuario
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0F1F17]">Usuarios autorizados ({users.length})</h3>
            <div className="divide-y divide-[#EEF4F0]">
              {users.map((u) => (
                <div key={u.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="text-sm font-bold text-[#0F1F17]">{u.nombre}</p>
                    <p className="text-[#4A6355]">
                      {u.email} · Rol: <strong>{u.role}</strong> {u.area ? `· ${u.area}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        await api.updateUser(u.id, { activo: !u.activo });
                        await onRefreshAll();
                      }}
                      className={`px-3 py-1 rounded border cursor-pointer ${
                        u.activo
                          ? 'border-emerald-300 text-[#15803D] bg-emerald-50'
                          : 'border-red-200 text-red-700 bg-red-50'
                      }`}
                    >
                      {u.activo ? 'Activo' : 'Suspendido'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: AUDITORÍA Y RETENCIÓN */}
      {tab === 'auditoria' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-4 bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-4 h-fit">
            <h3 className="text-sm font-bold text-[#0F1F17]">Políticas de conservación y datos personales</h3>
            <div>
              <label className="block text-xs font-semibold text-[#385243] mb-1">
                Meses de conservación de postulantes descartados
              </label>
              <input
                type="number"
                min={1}
                disabled={!isAdmin}
                value={retention.mesesConservacion}
                onChange={(e) => setRetention({ ...retention, mesesConservacion: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-[#CBDAD0] rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#2E4739]">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={retention.requerirConsentimiento}
                onChange={(e) => setRetention({ ...retention, requerirConsentimiento: e.target.checked })}
              />
              <span>Exigir consentimiento explícito al ingresar candidatos</span>
            </label>
            {isAdmin && (
              <div className="space-y-2 pt-2">
                <button
                  onClick={async () => {
                    await api.updateRetention(retention);
                    setMsg('Política de conservación actualizada.');
                  }}
                  className="w-full py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg cursor-pointer"
                >
                  Guardar política
                </button>
                <button
                  onClick={async () => {
                    const res = await api.purgeExpired();
                    setMsg(`Registros vencidos anonimizados: ${res.archivedCount}`);
                  }}
                  className="w-full py-2 text-xs font-semibold border border-[#CBDAD0] hover:bg-emerald-50 rounded-lg cursor-pointer"
                >
                  Ejecutar depuración de vencidos ({expiredCount})
                </button>
              </div>
            )}
          </div>

          <div className="xl:col-span-8 bg-white border border-[#D4E2D9] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5EEE8] bg-[#F6FAF7]">
              <h3 className="text-sm font-bold text-[#0F1F17]">Registro de auditoría de acciones</h3>
            </div>
            <div className="max-h-[480px] overflow-y-auto divide-y divide-[#EEF4F0]">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-5 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0F1F17]">
                      {log.accion} · {log.entidad}
                    </span>
                    <span className="font-mono tabular-nums text-[#5B7566]">
                      {new Date(log.fecha).toLocaleString('es-CL')}
                    </span>
                  </div>
                  <p className="text-[#2E4739] mt-0.5">{log.detalle}</p>
                  <p className="text-[11px] text-[#6B8475]">
                    {log.usuarioNombre} ({log.rol})
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: INSTALACIÓN LOCAL C:\ (.VBS) Y RESPALDO */}
      {tab === 'local_respaldo' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-[#0F1F17]">Base de datos local y respaldos</h3>
            {sysInfo && (
              <div className="p-3.5 rounded-lg bg-[#F6FAF7] border border-[#D4E2D9] text-xs space-y-1.5 font-mono">
                <p>
                  <strong>Carpeta BD local:</strong> {sysInfo.databaseDir}
                </p>
                <p>
                  <strong>Archivo principal:</strong> {sysInfo.databasePath}
                </p>
                <p>
                  <strong>Carpeta adjuntos:</strong> {sysInfo.uploadsDir}
                </p>
                <p>
                  <strong>Registros:</strong> {sysInfo.totalCandidates} candidatos · {sysInfo.totalFiles} archivos
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() =>
                  downloadAuthorizedFile('/api/system/backup', `SIRS_MECHARV_Respaldo_${new Date().toISOString().slice(0, 10)}.json`)
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Descargar respaldo completo (.json)</span>
              </button>

              {isAdmin && (
                <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-[#CBDAD0] hover:bg-emerald-50 rounded-lg cursor-pointer">
                  <Upload className="w-4 h-4 text-[#15803D]" />
                  <span>Restaurar respaldo</span>
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleRestoreFile(f);
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#D4E2D9] rounded-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-[#0F1F17]">Instalación en disco C:\ y arranque automático (.vbs)</h3>
            <p className="text-xs text-[#4A6355] leading-relaxed">
              Para ejecutar SIRS MECHARV S.A. directamente en su computador Windows dentro de <strong>C:\SIRS_MECHARV\</strong> con base de datos local en la carpeta adjunta <strong>./database/</strong> e inicio automático silencioso mediante <strong>.vbs</strong>, descargue los scripts listos incluidos en el proyecto:
            </p>
            <div className="space-y-2">
              <button
                onClick={() => downloadAuthorizedFile('/api/system/launcher/vbs', 'Iniciar_SIRS_MECHARV.vbs')}
                className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold border border-[#D4E2D9] hover:border-[#15803D] rounded-lg bg-[#F8FBF9] cursor-pointer"
              >
                <span>1. Iniciar_SIRS_MECHARV.vbs (Iniciador silencioso y apertura de navegador)</span>
                <Download className="w-4 h-4 text-[#15803D]" />
              </button>
              <button
                onClick={() => downloadAuthorizedFile('/api/system/launcher/bat', 'Instalar_AutoInicio_Windows.bat')}
                className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold border border-[#D4E2D9] hover:border-[#15803D] rounded-lg bg-[#F8FBF9] cursor-pointer"
              >
                <span>2. Instalar_AutoInicio_Windows.bat (Registra inicio automático en Windows)</span>
                <Download className="w-4 h-4 text-[#15803D]" />
              </button>
              <button
                onClick={() => downloadAuthorizedFile('/api/system/launcher/readme', 'LEEME_INSTALACION_C.txt')}
                className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold border border-[#D4E2D9] hover:border-[#15803D] rounded-lg bg-[#F8FBF9] cursor-pointer"
              >
                <span>3. LEEME_INSTALACION_C.txt (Guía paso a paso)</span>
                <Download className="w-4 h-4 text-[#15803D]" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
