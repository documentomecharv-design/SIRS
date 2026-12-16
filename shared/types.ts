export type UserRole = 'ADMIN' | 'RRHH' | 'PSICOLOGO' | 'SUPERVISOR';

export type ContactChannel = 'Teléfono' | 'Correo electrónico' | 'WhatsApp';
export type ContactStatus = 'Pendiente' | 'Contactado' | 'Sin respuesta' | 'No interesado' | 'Descartado';
export type ReferenceResult = 'Favorable' | 'Favorable con observaciones' | 'Desfavorable' | 'Pendiente';
export type PsychModality = 'Presencial' | 'Remota';
export type AttendanceStatus = 'Pendiente' | 'Asistió' | 'No asistió';
export type PsychResult = 'Recomendable' | 'Recomendable con observaciones' | 'No recomendable' | 'Pendiente de evaluación';
export type TechResult = 'Cumple con los conocimientos requeridos' | 'Cumple parcialmente' | 'No cumple con los conocimientos requeridos' | 'Pendiente de evaluación';
export type FinalDecisionStatus = 'Pendiente' | 'Avanza a contratación' | 'Queda en espera' | 'Requiere una nueva evaluación' | 'Es descartado';
export type HiringStatus =
  | 'Pendiente de documentación'
  | 'Documentación completa'
  | 'Contrato en preparación'
  | 'Contrato enviado'
  | 'Contrato firmado'
  | 'Contratado';

export interface UserAccount {
  id: string;
  nombre: string;
  email: string;
  role: UserRole;
  area?: string;
  activo: boolean;
  passwordHash: string;
  passwordSalt: string;
  creadoEn: string;
  ultimoAcceso?: string;
}

export type PublicUser = Omit<UserAccount, 'passwordHash' | 'passwordSalt'>;

export interface WorkflowStage {
  id: string;
  key: string;
  nombre: string;
  orden: number;
  descripcion: string;
  color: string;
  esTerminal?: boolean;
  esSistema?: boolean;
  activa: boolean;
}

export interface JobPosition {
  id: string;
  titulo: string;
  area: string;
  centroCosto: string;
  supervisorId?: string;
  supervisorNombre: string;
  requisitos: string[];
  competencias: string[];
  rentaReferencia: number;
  vacantes: number;
  activa: boolean;
  creadoEn: string;
}

export interface StoredFileRef {
  id: string;
  nombreOriginal: string;
  nombreAlmacenado: string;
  mimeType: string;
  sizeBytes: number;
  subidoPor: string;
  subidoEn: string;
  confidencial: boolean;
  categoria: 'cv' | 'referencia' | 'psicologico' | 'tecnico' | 'contratacion' | 'adicional';
}

export interface ContactRecord {
  id: string;
  fechaHora: string;
  medio: ContactChannel;
  resultado: string;
  observaciones: string;
  estado: ContactStatus;
  registradoPor: string;
  registradoEn: string;
}

export interface ReferenceRecord {
  id: string;
  empresaAnterior: string;
  personaReferencia: string;
  cargoReferencia: string;
  telefono: string;
  correo: string;
  relacionLaboral: string;
  desempenoInformado: string;
  motivoSalida: string;
  fortalezas: string;
  aspectosMejorar: string;
  observaciones: string;
  resultado: ReferenceResult;
  archivoId?: string;
  registradoPor: string;
  registradoEn: string;
}

export interface PsychEvaluation {
  fechaAgendada: string;
  psicologoNombre: string;
  psicologoId?: string;
  modalidad: PsychModality;
  asistencia: AttendanceStatus;
  informeArchivoId?: string;
  conclusiones: string;
  observaciones: string;
  recomendacion: string;
  resultado: PsychResult;
  actualizadoPor?: string;
  actualizadoEn?: string;
}

export interface TechEvaluation {
  fechaAgendada: string;
  supervisorNombre: string;
  supervisorId?: string;
  areaTecnica: string;
  conocimientosEvaluar: string[];
  asistencia: AttendanceStatus;
  evaluacionConocimientos: string;
  experienciaRelacionada: string;
  evaluacionCompetencias: string;
  fortalezas: string;
  debilidades: string;
  comentariosSupervisor: string;
  recomendacionSupervisor: string;
  informeArchivoId?: string;
  resultado: TechResult;
  actualizadoPor?: string;
  actualizadoEn?: string;
}

export interface FinalDecision {
  estado: FinalDecisionStatus;
  motivo: string;
  autorizadoPor: string;
  fechaDecision: string;
}

export interface HiringDocumentItem {
  id: string;
  nombre: string;
  requerido: boolean;
  recibido: boolean;
  fechaRecepcion?: string;
  archivoId?: string;
}

export interface HiringRecord {
  cargoContratar: string;
  areaDepartamento: string;
  centroCosto: string;
  supervisorDirecto: string;
  rentaAcordada: number;
  fechaIngreso: string;
  tipoContrato: 'Plazo Fijo' | 'Indefinido' | 'Por Obra o Faena' | 'Honorarios';
  jornadaLaboral: string;
  documentos: HiringDocumentItem[];
  estado: HiringStatus;
  actualizadoPor?: string;
  actualizadoEn?: string;
}

export interface ActivityLogItem {
  id: string;
  fecha: string;
  usuario: string;
  etapa: string;
  accion: string;
  detalle: string;
}

export interface ApplicationHistoryItem {
  id: string;
  cargoTitulo: string;
  area: string;
  fechaPostulacion: string;
  estadoFinal: string;
  responsable: string;
  observaciones?: string;
}

export interface AIAnalysisData {
  resumenCV?: string;
  perfilMatchPorcentaje?: number;
  fortalezasMatch?: string[];
  brechasDetectadas?: string[];
  informacionFaltante?: string[];
  preguntasSugeridas?: string[];
  analizadoEn?: string;
}

export interface Candidate {
  id: string;
  nombreCompleto: string;
  rut: string;
  telefono: string;
  correo: string;
  domicilio: string;
  profesion: string;
  formacionAcademica: string;
  experienciaLaboral: string;
  cargoId: string;
  cargoTitulo: string;
  area: string;
  pretensionRenta: number;
  disponibilidad: string;
  responsableId: string;
  responsableNombre: string;
  etapaActual: string;
  fechaIngresoSistema: string;
  fechaUltimoCambioEtapa: string;
  proximaActividad?: string;
  consentimientoDatos: boolean;
  fechaConsentimiento?: string;
  cvArchivoId?: string;
  documentosAdicionales: StoredFileRef[];
  contactos: ContactRecord[];
  estadoContacto: ContactStatus;
  referencias: ReferenceRecord[];
  resultadoReferencias: ReferenceResult;
  evaluacionPsicologica: PsychEvaluation;
  entrevistaTecnica: TechEvaluation;
  decisionFinal: FinalDecision;
  contratacion?: HiringRecord;
  historialActividades: ActivityLogItem[];
  historialPostulaciones: ApplicationHistoryItem[];
  analisisIA?: AIAnalysisData;
  archivado?: boolean;
}

export interface CalendarEvent {
  id: string;
  titulo: string;
  tipo: 'Contacto' | 'Examen Psicológico' | 'Entrevista Técnica' | 'Evaluación Final' | 'Ingreso Contratación';
  fechaHora: string;
  duracionMinutos: number;
  candidatoId: string;
  candidatoNombre: string;
  cargoTitulo: string;
  responsableId?: string;
  responsableNombre: string;
  modalidad: 'Presencial' | 'Remota' | 'Telefónica';
  notas: string;
  estado: 'Programada' | 'Completada' | 'Reprogramada' | 'Cancelada';
}

export interface AuditLogEntry {
  id: string;
  fecha: string;
  usuarioId: string;
  usuarioNombre: string;
  rol: UserRole;
  accion: string;
  entidad: string;
  entidadId?: string;
  detalle: string;
}

export interface NotificationSettings {
  habilitarEmail: boolean;
  correoRemitente: string;
  correosDestinatarios: string[];
  diasAlertaSinContacto: number;
  diasAlertaEstancado: number;
  alertarEntrevistasProximas: boolean;
  alertarPsicologicosPendientes: boolean;
  alertarReferenciasPendientes: boolean;
  alertarDocumentacionPendiente: boolean;
}

export interface EmailDispatchLog {
  id: string;
  fecha: string;
  destinatarios: string[];
  asunto: string;
  resumen: string;
  estado: 'Registrado en cola local' | 'Simulado';
}

export interface RetentionPolicy {
  mesesConservacion: number;
  ultimaRevision?: string;
  requerirConsentimiento: boolean;
}

export interface SystemAlert {
  id: string;
  tipo:
    | 'entrevista_proxima'
    | 'psicologico_pendiente'
    | 'sin_contactar'
    | 'referencias_pendientes'
    | 'evaluacion_sin_resultado'
    | 'etapa_estancada'
    | 'documentacion_pendiente';
  severidad: 'alta' | 'media' | 'baja';
  titulo: string;
  descripcion: string;
  candidatoId: string;
  candidatoNombre: string;
  cargoTitulo: string;
  etapa: string;
  fechaGenerada: string;
}

export interface SirsDatabase {
  version: number;
  empresa: string;
  users: UserAccount[];
  stages: WorkflowStage[];
  positions: JobPosition[];
  candidates: Candidate[];
  files: StoredFileRef[];
  calendarEvents: CalendarEvent[];
  auditLogs: AuditLogEntry[];
  notificationSettings: NotificationSettings;
  emailDispatchLogs: EmailDispatchLog[];
  retentionPolicy: RetentionPolicy;
}
