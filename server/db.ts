import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  SirsDatabase,
  WorkflowStage,
  JobPosition,
  Candidate,
  CalendarEvent,
  AuditLogEntry,
  UserRole,
} from '../shared/types.ts';

const IS_VERCEL = Boolean(process.env.VERCEL || process.cwd().startsWith('/var/task'));
export const APP_ROOT = IS_VERCEL ? '/tmp/sirs-runtime' : process.cwd();
export const DATABASE_DIR = path.resolve(APP_ROOT, 'database');
export const BACKUPS_DIR = path.resolve(DATABASE_DIR, 'backups');
export const UPLOADS_DIR = path.resolve(APP_ROOT, 'uploads');
export const DB_FILE_PATH = path.resolve(DATABASE_DIR, 'sirs_data.json');

export function ensureLocalDirectories(): void {
  for (const dir of [DATABASE_DIR, BACKUPS_DIR, UPLOADS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function daysAgoIso(days: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function daysFromNowIso(days: number, hour = 10): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

const DEFAULT_STAGES: WorkflowStage[] = [
  { id: 'stg-1', key: 'ingresado', nombre: 'Ingresados', orden: 1, descripcion: 'Registro del candidato y carga inicial de currículum.', color: '#15803D', esSistema: true, activa: true },
  { id: 'stg-2', key: 'contacto', nombre: 'Contacto', orden: 2, descripcion: 'Primer contacto telefónico, correo o WhatsApp.', color: '#0E7490', esSistema: true, activa: true },
  { id: 'stg-3', key: 'referencias', nombre: 'Referencias', orden: 3, descripcion: 'Verificación de referencias laborales con empleadores previos.', color: '#047857', esSistema: true, activa: true },
  { id: 'stg-4', key: 'psicologico', nombre: 'Examen Psicológico', orden: 4, descripcion: 'Evaluación psicolaboral confidencial y carga de informe.', color: '#6D28D9', esSistema: true, activa: true },
  { id: 'stg-5', key: 'tecnico', nombre: 'Entrevista Técnica', orden: 5, descripcion: 'Evaluación de competencias técnicas con supervisor del área.', color: '#B45309', esSistema: true, activa: true },
  { id: 'stg-6', key: 'evaluacion_final', nombre: 'Evaluación Final', orden: 6, descripcion: 'Consolidado de etapas y decisión de Recursos Humanos.', color: '#0369A1', esSistema: true, activa: true },
  { id: 'stg-7', key: 'contratacion', nombre: 'Contratación', orden: 7, descripcion: 'Recopilación documental, confección y firma de contrato.', color: '#16A34A', esSistema: true, activa: true },
  { id: 'stg-8', key: 'contratado', nombre: 'Contratados', orden: 8, descripcion: 'Candidatos contratados con historial completo.', color: '#14532D', esTerminal: true, esSistema: true, activa: true },
  { id: 'stg-9', key: 'descartado', nombre: 'Descartados', orden: 9, descripcion: 'Candidatos no seleccionados o que desistieron.', color: '#991B1B', esTerminal: true, esSistema: true, activa: true },
];

const DEFAULT_POSITIONS: JobPosition[] = [
  {
    id: 'pos-1',
    titulo: 'Ingeniero de Mantenimiento Industrial',
    area: 'Operaciones y Planta',
    centroCosto: 'CC-210 Operaciones',
    supervisorNombre: 'Carlos Mendoza',
    requisitos: [
      'Título en Ingeniería Mecánica o Industrial',
      'Mínimo 4 años en mantenimiento preventivo y predictivo',
      'Licencia de conducir clase B',
      'Manejo de ERP de mantenimiento y análisis de vibraciones',
    ],
    competencias: ['Planificación operacional', 'Liderazgo en terreno', 'Seguridad industrial', 'Resolución de fallas críticas'],
    rentaReferencia: 2100000,
    vacantes: 2,
    activa: true,
    creadoEn: daysAgoIso(30),
  },
  {
    id: 'pos-2',
    titulo: 'Analista de Gestión Ambiental y Sustentabilidad',
    area: 'Medio Ambiente y Calidad',
    centroCosto: 'CC-140 Sustentabilidad',
    supervisorNombre: 'Patricia Valdivia',
    requisitos: [
      'Ingeniería Ambiental, Forestal o afín',
      'Experiencia en normativa ambiental chilena (RCA, D.S. 148)',
      'Elaboración de reportes de huella de carbono',
    ],
    competencias: ['Rigor normativo', 'Auditoría ambiental', 'Comunicación ejecutiva', 'Trabajo multidisciplinario'],
    rentaReferencia: 1650000,
    vacantes: 1,
    activa: true,
    creadoEn: daysAgoIso(25),
  },
  {
    id: 'pos-3',
    titulo: 'Técnico Electromecánico Senior',
    area: 'Mantenimiento Terreno',
    centroCosto: 'CC-220 Terreno',
    supervisorNombre: 'Carlos Mendoza',
    requisitos: [
      'Técnico Nivel Superior en Electromecánica o Automatización',
      '3+ años en tableros de fuerza, PLC y motores trifásicos',
      'Disponibilidad para turnos rotativos',
    ],
    competencias: ['Diagnóstico eléctrico', 'Cumplimiento de protocolos LOTO', 'Trabajo en equipo'],
    rentaReferencia: 1350000,
    vacantes: 2,
    activa: true,
    creadoEn: daysAgoIso(20),
  },
  {
    id: 'pos-4',
    titulo: 'Especialista de Logística y Abastecimiento',
    area: 'Cadena de Suministro',
    centroCosto: 'CC-310 Logística',
    supervisorNombre: 'Rodrigo Fuentes',
    requisitos: [
      'Ingeniería en Logística, Administración o Comercio Exterior',
      'Control de inventarios críticos y compras técnicas',
      'Excel avanzado y ERP',
    ],
    competencias: ['Negociación con proveedores', 'Control presupuestario', 'Orientación al detalle'],
    rentaReferencia: 1450000,
    vacantes: 1,
    activa: true,
    creadoEn: daysAgoIso(18),
  },
];

function buildSeedCandidates(): Candidate[] {
  return [
    {
      id: 'cand-101',
      nombreCompleto: 'Matías Ignacio Rojas Herrera',
      rut: '18.452.910-4',
      telefono: '+56 9 8412 3390',
      correo: 'matias.rojas@ejemplo.cl',
      domicilio: 'Av. Los Carrera 1420, Concepción',
      profesion: 'Ingeniero Civil Mecánico',
      formacionAcademica: 'Ingeniería Civil Mecánica — Universidad de Concepción (2018). Diplomado en Confiabilidad Operacional (2022).',
      experienciaLaboral: '5 años como Ingeniero de Confiabilidad en Planta Celulosa Sur (2020-2025); 2 años como Supervisor Junior en Maestranza BioBío.',
      cargoId: 'pos-1',
      cargoTitulo: 'Ingeniero de Mantenimiento Industrial',
      area: 'Operaciones y Planta',
      pretensionRenta: 2150000,
      disponibilidad: 'Inmediata',
      responsableId: 'rrhh-seed',
      responsableNombre: 'Equipo RRHH MECHARV',
      etapaActual: 'contratacion',
      fechaIngresoSistema: daysAgoIso(18),
      fechaUltimoCambioEtapa: daysAgoIso(2),
      proximaActividad: 'Recepción de examen preocupacional y firma de contrato',
      consentimientoDatos: true,
      fechaConsentimiento: daysAgoIso(18),
      documentosAdicionales: [],
      contactos: [
        {
          id: 'cnt-1',
          fechaHora: daysAgoIso(17, 11),
          medio: 'Teléfono',
          resultado: 'Candidato confirma interés y disponibilidad inmediata.',
          observaciones: 'Excelente disposición y claridad respecto a renta.',
          estado: 'Contactado',
          registradoPor: 'Equipo RRHH MECHARV',
          registradoEn: daysAgoIso(17, 11),
        },
      ],
      estadoContacto: 'Contactado',
      referencias: [
        {
          id: 'ref-1',
          empresaAnterior: 'Planta Celulosa Sur S.A.',
          personaReferencia: 'Jorge Salgado',
          cargoReferencia: 'Jefe de Mantenimiento',
          telefono: '+56 9 9123 4401',
          correo: 'jsalgado@celulosasur.cl',
          relacionLaboral: 'Jefatura directa durante 4 años',
          desempenoInformado: 'Sobresaliente en planificación de paradas de planta y liderazgo de cuadrillas.',
          motivoSalida: 'Búsqueda de nuevos desafíos profesionales',
          fortalezas: 'Metódico, riguroso en seguridad y proactivo.',
          aspectosMejorar: 'Delegación de tareas administrativas menores.',
          observaciones: 'Totalmente recontratable.',
          resultado: 'Favorable',
          registradoPor: 'Equipo RRHH MECHARV',
          registradoEn: daysAgoIso(14),
        },
      ],
      resultadoReferencias: 'Favorable',
      evaluacionPsicologica: {
        fechaAgendada: daysAgoIso(11, 15),
        psicologoNombre: 'Dra. Camila Aravena',
        modalidad: 'Remota',
        asistencia: 'Asistió',
        conclusiones: 'Perfil altamente orientado a resultados, estabilidad emocional bajo presión operativa y liderazgo colaborativo.',
        observaciones: 'Adecuada tolerancia a la frustración y comunicación asertiva.',
        recomendacion: 'Recomendable para jefatura técnica de mantenimiento.',
        resultado: 'Recomendable',
        actualizadoPor: 'Dra. Camila Aravena',
        actualizadoEn: daysAgoIso(10),
      },
      entrevistaTecnica: {
        fechaAgendada: daysAgoIso(7, 10),
        supervisorNombre: 'Carlos Mendoza',
        areaTecnica: 'Operaciones y Planta',
        conocimientosEvaluar: ['Mantenimiento predictivo', 'Análisis de vibraciones', 'Gestión de repuestos críticos'],
        asistencia: 'Asistió',
        evaluacionConocimientos: 'Dominio sólido en TPM, análisis de causa raíz y lectura de planos oleohidráulicos.',
        experienciaRelacionada: '5 años directos en planta continua de alto tonelaje.',
        evaluacionCompetencias: 'Liderazgo en terreno sobresaliente.',
        fortalezas: 'Experiencia comprobada en paradas programadas.',
        debilidades: 'Menor uso del módulo SAP PM avanzado, nivelable en inducción.',
        comentariosSupervisor: 'Candidato idóneo para liderar la línea de mantenimiento norte.',
        recomendacionSupervisor: 'Aprobar contratación.',
        resultado: 'Cumple con los conocimientos requeridos',
        actualizadoPor: 'Carlos Mendoza',
        actualizadoEn: daysAgoIso(6),
      },
      decisionFinal: {
        estado: 'Avanza a contratación',
        motivo: 'Cumple transversalmente con evaluación psicológica, referencias favorables y aprobación técnica.',
        autorizadoPor: 'Dirección RRHH MECHARV',
        fechaDecision: daysAgoIso(2),
      },
      historialEtapas: [],
    },
  ] as unknown as Candidate[];
}

export function createDefaultDatabase(): SirsDatabase {
  const now = new Date().toISOString();
  const events: CalendarEvent[] = [
    {
      id: 'evt-1',
      titulo: 'Revisión documental y firma contrato — Matías Rojas',
      tipo: 'Contratación',
      fechaInicio: daysFromNowIso(1, 10),
      fechaFin: daysFromNowIso(1, 11),
      candidatoId: 'cand-101',
      candidatoNombre: 'Matías Ignacio Rojas Herrera',
      responsable: 'Equipo RRHH MECHARV',
      ubicacion: 'Oficina RRHH MECHARV',
      estado: 'Programado',
      notas: 'Verificar examen preocupacional y datos bancarios.',
      creadoEn: now,
    } as CalendarEvent,
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: `aud-${crypto.randomUUID()}`,
      fechaHora: now,
      usuarioId: 'system',
      usuarioNombre: 'Sistema SIRS',
      rol: 'administrador' as UserRole,
      accion: 'SEED_DATABASE',
      entidad: 'database',
      entidadId: 'sirs_data.json',
      detalle: 'Base de datos inicializada en runtime.',
    } as AuditLogEntry,
  ];

  return {
    version: 1,
    updatedAt: now,
    users: [],
    stages: DEFAULT_STAGES,
    positions: DEFAULT_POSITIONS,
    candidates: buildSeedCandidates(),
    events,
    auditLogs,
  } as unknown as SirsDatabase;
}

export function loadDatabase(): SirsDatabase {
  ensureLocalDirectories();
  if (!fs.existsSync(DB_FILE_PATH)) {
    const initial = createDefaultDatabase();
    saveDatabase(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as SirsDatabase;
    return parsed;
  } catch {
    const fallback = createDefaultDatabase();
    saveDatabase(fallback);
    return fallback;
  }
}

export function saveDatabase(db: SirsDatabase): void {
  ensureLocalDirectories();
  db.updatedAt = new Date().toISOString();
  const tmpPath = `${DB_FILE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_FILE_PATH);
}

export function createDatabaseBackup(reason = 'manual'): string {
  return createBackup(reason);
}

export function appendAuditLog(
  db: SirsDatabase,
  entry: Omit<AuditLogEntry, 'id' | 'fechaHora'> & { fechaHora?: string }
): AuditLogEntry {
  const record = {
    id: `aud-${crypto.randomUUID()}`,
    fechaHora: entry.fechaHora ?? new Date().toISOString(),
    ...entry,
  } as AuditLogEntry;

  if (!Array.isArray(db.auditLogs)) {
    db.auditLogs = [];
  }
  db.auditLogs.unshift(record);
  return record;
}

export function resetDatabaseSeed(): SirsDatabase {
  createBackup('pre_reset');
  const fresh = createDefaultDatabase();
  saveDatabase(fresh);
  return fresh;
}
