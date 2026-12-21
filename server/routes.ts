export function createDefaultDatabase(): SirsDatabase {
  const now = new Date().toISOString();
  return {
    version: 1,
    updatedAt: now,
    empresa: {
      nombre: 'MECHARV S.A.',
      rut: '76.000.000-0',
      direccion: 'Longitudinal Sur Km 500, Sector Los Tilos, Los Ángeles',
    },
    notificationSettings: {
      diasAlertaSinContacto: 3,
      diasAlertaEstancado: 7,
      alertarReferenciasPendientes: true,
      alertarPsicologicosPendientes: true,
      alertarDocumentacionPendiente: true,
      alertarEntrevistasProximas: true,
    },
    retentionPolicy: {
      diasRetencionDescartados: 180,
      requerirConsentimiento: true,
    },
    users: [],
    stages: DEFAULT_STAGES,
    positions: DEFAULT_POSITIONS,
    candidates: buildSeedCandidates(),
    calendarEvents: [],
    auditLogs: [],
  } as unknown as SirsDatabase;
}

export function appendAuditLog(
  db: SirsDatabase,
  user: { id: string; nombre: string; role: UserRole },
  accion: string,
  entidad: string,
  detalle: string,
  entidadId?: string
): AuditLogEntry {
  const record = {
    id: `aud-${crypto.randomUUID()}`,
    fechaHora: new Date().toISOString(),
    usuarioId: user.id,
    usuarioNombre: user.nombre,
    rol: user.role,
    accion,
    entidad,
    entidadId: entidadId || '',
    detalle,
  } as AuditLogEntry;

  if (!Array.isArray(db.auditLogs)) {
    db.auditLogs = [];
  }
  db.auditLogs.unshift(record);
  return record;
}
