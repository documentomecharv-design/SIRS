import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import multer from 'multer';
import type {
  Candidate,
  CalendarEvent,
  ContactRecord,
  HiringRecord,
  JobPosition,
  ReferenceRecord,
  SirsDatabase,
  StoredFileRef,
  SystemAlert,
  UserRole,
  WorkflowStage,
} from '../shared/types.ts';
import {
  UPLOADS_DIR,
  DB_FILE_PATH,
  DATABASE_DIR,
  BACKUPS_DIR,
  appendAuditLog,
  createDatabaseBackup,
  ensureLocalDirectories,
  loadDatabase,
  saveDatabase,
} from './db.ts';
import {
  type AuthenticatedRequest,
  canAccessPsychDetails,
  hashPassword,
  isSystemInitialized,
  requireAuth,
  requireRoles,
  sanitizeCandidateForRole,
  signAuthToken,
  toPublicUser,
  verifyEnvPasscode,
  verifyPassword,
} from './auth.ts';
import {
  analyzeCandidateAgainstPosition,
  compareCandidatesWithAI,
  extractResumeWithAI,
} from './ai.ts';

ensureLocalDirectories();

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.webp', '.txt']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureLocalDirectories();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error(`Formato de archivo no permitido (${ext}). Use PDF, DOC, DOCX, JPG, PNG o TXT.`));
      return;
    }
    cb(null, true);
  },
});

function resolveUploadFile(storedName: string): string {
  const cleanName = path.basename(storedName);
  const resolved = path.resolve(UPLOADS_DIR, cleanName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Ruta de archivo fuera del directorio permitido.');
  }
  return resolved;
}

function daysBetween(isoFrom: string, toDate = new Date()): number {
  const from = new Date(isoFrom).getTime();
  if (Number.isNaN(from)) return 0;
  return Math.max(0, Math.floor((toDate.getTime() - from) / (1000 * 60 * 60 * 24)));
}

function buildInitialHiring(candidate: Candidate, position?: JobPosition): HiringRecord {
  return {
    cargoContratado: position?.titulo || candidate.cargoTitulo,
    area: position?.area || candidate.area,
    centroCosto: position?.centroCosto || 'CC-100 General',
    fechaIngresoEstimada: '',
    tipoContrato: 'Plazo fijo',
    rentaAcordada: candidate.pretensionRenta || position?.rentaReferencia || 0,
    estadoProceso: 'Pendiente documentación',
    documentos: [
      { id: 'doc-1', nombre: 'Cédula de identidad vigente', requerido: true, recibido: false },
      { id: 'doc-2', nombre: 'Certificado de antecedentes', requerido: true, recibido: false },
      { id: 'doc-3', nombre: 'Examen preocupacional / aptitud laboral', requerido: true, recibido: false },
      { id: 'doc-4', nombre: 'Certificado AFP y Salud (Fonasa/Isapre)', requerido: true, recibido: false },
      { id: 'doc-5', nombre: 'Datos bancarios para remuneraciones', requerido: true, recibido: false },
    ],
    observaciones: '',
  } as unknown as HiringRecord;
}

function computeAlerts(db: SirsDatabase): SystemAlert[] {
  const alerts: SystemAlert[] = [];
  const now = new Date();
  const settings = db.notificationSettings;

  for (const c of db.candidates) {
    if (c.archivado || c.etapaActual === 'contratado' || c.etapaActual === 'descartado') continue;

    if (c.estadoContacto === 'Pendiente' && daysBetween(c.fechaIngresoSistema, now) >= settings.diasAlertaSinContacto) {
      alerts.push({
        id: `alt-cnt-${c.id}`,
        tipo: 'sin_contactar',
        severidad: 'alta',
        titulo: 'Candidato sin contactar',
        descripcion: `Ingresado hace ${daysBetween(c.fechaIngresoSistema, now)} días sin registro de contacto.`,
        candidatoId: c.id,
        candidatoNombre: c.nombreCompleto,
        cargoTitulo: c.cargoTitulo,
        etapa: c.etapaActual,
        fechaGenerada: now.toISOString(),
      });
    }

    if (
      settings.alertarReferenciasPendientes &&
      (c.etapaActual === 'referencias' || c.resultadoReferencias === 'Pendiente') &&
      c.etapaActual !== 'ingresado' &&
      c.etapaActual !== 'contacto'
    ) {
      alerts.push({
        id: `alt-ref-${c.id}`,
        tipo: 'referencias_pendientes',
        severidad: 'media',
        titulo: 'Verificación de referencias pendiente',
        descripcion: 'Falta cerrar resultado favorable/desfavorable de referencias laborales.',
        candidatoId: c.id,
        candidatoNombre: c.nombreCompleto,
        cargoTitulo: c.cargoTitulo,
        etapa: c.etapaActual,
        fechaGenerada: now.toISOString(),
      });
    }

    if (
      settings.alertarPsicologicosPendientes &&
      c.etapaActual === 'psicologico' &&
      c.evaluacionPsicologica.resultado === 'Pendiente de evaluación'
    ) {
      alerts.push({
        id: `alt-psy-${c.id}`,
        tipo: 'psicologico_pendiente',
        severidad: c.evaluacionPsicologica.fechaAgendada ? 'media' : 'alta',
        titulo: c.evaluacionPsicologica.fechaAgendada ? 'Evaluación psicológica pendiente de resultado' : 'Examen psicológico sin agendar',
        descripcion: c.evaluacionPsicologica.fechaAgendada
          ? `Agendado para ${new Date(c.evaluacionPsicologica.fechaAgendada).toLocaleString('es-CL')} sin resultado final.`
          : 'Candidato en etapa psicológica sin fecha agendada.',
        candidatoId: c.id,
        candidatoNombre: c.nombreCompleto,
        cargoTitulo: c.cargoTitulo,
        etapa: c.etapaActual,
        fechaGenerada: now.toISOString(),
      });
    }

    if (c.etapaActual === 'tecnico' && c.entrevistaTecnica.resultado === 'Pendiente de evaluación') {
      alerts.push({
        id: `alt-tec-${c.id}`,
        tipo: 'evaluacion_sin_resultado',
        severidad: 'media',
        titulo: 'Entrevista técnica sin resultado registrado',
        descripcion: `Supervisor asignado: ${c.entrevistaTecnica.supervisorNombre || 'Por asignar'}.`,
        candidatoId: c.id,
        candidatoNombre: c.nombreCompleto,
        cargoTitulo: c.cargoTitulo,
        etapa: c.etapaActual,
        fechaGenerada: now.toISOString(),
      });
    }

    const daysInStage = daysBetween(c.fechaUltimoCambioEtapa, now);
    if (daysInStage >= settings.diasAlertaEstancado) {
      alerts.push({
        id: `alt-stg-${c.id}`,
        tipo: 'etapa_estancada',
        severidad: 'alta',
        titulo: 'Candidato detenido en etapa actual',
        descripcion: `Lleva ${daysInStage} días en etapa "${c.etapaActual}" (umbral: ${settings.diasAlertaEstancado} días).`,
        candidatoId: c.id,
        candidatoNombre: c.nombreCompleto,
        cargoTitulo: c.cargoTitulo,
        etapa: c.etapaActual,
        fechaGenerada: now.toISOString(),
      });
    }

    if (settings.alertarDocumentacionPendiente && c.etapaActual === 'contratacion' && c.contratacion) {
      const missingDocs = c.contratacion.documentos.filter((d) => d.requerido && !d.recibido);
      if (missingDocs.length > 0) {
        alerts.push({
          id: `alt-doc-${c.id}`,
          tipo: 'documentacion_pendiente',
          severidad: 'media',
          titulo: 'Contratación pendiente de documentación',
          descripcion: `Faltan ${missingDocs.length} documento(s) requerido(s): ${missingDocs.map((d) => d.nombre).slice(0, 2).join(', ')}.`,
          candidatoId: c.id,
          candidatoNombre: c.nombreCompleto,
          cargoTitulo: c.cargoTitulo,
          etapa: c.etapaActual,
          fechaGenerada: now.toISOString(),
        });
      }
    }
  }

  if (settings.alertarEntrevistasProximas) {
    for (const evt of db.calendarEvents) {
      if (evt.estado !== 'Programada') continue;
      const diffHours = (new Date(evt.fechaHora).getTime() - now.getTime()) / (1000 * 60 * 60);
      if (diffHours >= -2 && diffHours <= 48) {
        alerts.push({
          id: `alt-evt-${evt.id}`,
          tipo: 'entrevista_proxima',
          severidad: diffHours <= 12 ? 'alta' : 'baja',
          titulo: `Actividad próxima: ${evt.tipo}`,
          descripcion: `${evt.candidatoNombre} — ${new Date(evt.fechaHora).toLocaleString('es-CL')} (${evt.responsableNombre}).`,
          candidatoId: evt.candidatoId,
          candidatoNombre: evt.candidatoNombre,
          cargoTitulo: evt.cargoTitulo,
          etapa: evt.tipo,
          fechaGenerada: now.toISOString(),
        });
      }
    }
  }

  return alerts;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // ---------------- AUTH ----------------
  router.get('/auth/status', (_req, res) => {
    const db = loadDatabase();
    res.json({
      initialized: isSystemInitialized(db),
      envPasscodeActive: Boolean(process.env.ADMIN_PASSCODE?.trim()),
      empresa: db.empresa,
    });
  });

  router.post('/auth/setup', (req, res) => {
    const db = loadDatabase();
    if (isSystemInitialized(db)) {
      res.status(409).json({ error: 'El sistema ya cuenta con un administrador configurado.' });
      return;
    }
    const { nombre, email, password } = req.body as { nombre?: string; email?: string; password?: string };
    if (!nombre?.trim() || !email?.trim() || !password || password.length < 6) {
      res.status(400).json({ error: 'Complete nombre, correo válido y contraseña de al menos 6 caracteres.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const adminUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      nombre: nombre.trim(),
      email: email.trim().toLowerCase(),
      role: 'ADMIN' as UserRole,
      area: 'Administración y RRHH',
      activo: true,
      passwordHash: hash,
      passwordSalt: salt,
      creadoEn: new Date().toISOString(),
      ultimoAcceso: new Date().toISOString(),
    };
    db.users.push(adminUser);
    appendAuditLog(db, adminUser, 'SETUP_ADMIN', 'Usuario', `Administrador inicial configurado: ${adminUser.email}`, adminUser.id);
    saveDatabase(db);
    const token = signAuthToken(adminUser.id, adminUser.role);
    res.json({ token, user: toPublicUser(adminUser) });
  });

  router.post('/auth/login', (req, res) => {
    const db = loadDatabase();
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'Ingrese correo electrónico y contraseña.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const envPass = process.env.ADMIN_PASSCODE?.trim();

    let user = db.users.find((u) => u.email.toLowerCase() === normalizedEmail);

    if (envPass && verifyEnvPasscode(password, envPass)) {
      if (!user) {
        const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
        user = {
          id: 'usr-admin-env',
          nombre: 'Administrador MECHARV',
          email: normalizedEmail,
          role: 'ADMIN',
          area: 'Dirección General',
          activo: true,
          passwordHash: hash,
          passwordSalt: salt,
          creadoEn: new Date().toISOString(),
        };
        db.users.push(user);
      }
      if (user.role !== 'ADMIN') {
        res.status(401).json({ error: 'Credenciales inválidas.' });
        return;
      }
    } else if (!user || !user.activo || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    user.ultimoAcceso = new Date().toISOString();
    appendAuditLog(db, user, 'LOGIN', 'Sesión', `Inicio de sesión exitoso (${user.role})`, user.id);
    saveDatabase(db);
    const token = signAuthToken(user.id, user.role);
    res.json({ token, user: toPublicUser(user) });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // ---------------- USERS ----------------
  router.get('/users', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    if (req.user!.role === 'ADMIN' || req.user!.role === 'RRHH') {
      res.json({ users: db.users.map(toPublicUser) });
      return;
    }
    res.json({
      users: db.users
        .filter((u) => u.activo)
        .map((u) => ({ id: u.id, nombre: u.nombre, email: u.email, role: u.role, area: u.area, activo: u.activo, creadoEn: u.creadoEn })),
    });
  });

  router.post('/users', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const { nombre, email, role, area, password } = req.body as {
      nombre?: string;
      email?: string;
      role?: UserRole;
      area?: string;
      password?: string;
    };
    if (!nombre?.trim() || !email?.trim() || !role || !password || password.length < 6) {
      res.status(400).json({ error: 'Todos los campos son obligatorios y la contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Ya existe un usuario con ese correo electrónico.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const newUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      nombre: nombre.trim(),
      email: cleanEmail,
      role,
      area: area?.trim() || '',
      activo: true,
      passwordHash: hash,
      passwordSalt: salt,
      creadoEn: new Date().toISOString(),
    };
    db.users.push(newUser);
    appendAuditLog(db, req.user!, 'CREAR_USUARIO', 'Usuario', `Creado usuario ${newUser.nombre} (${newUser.role})`, newUser.id);
    saveDatabase(db);
    res.status(201).json({ user: toPublicUser(newUser) });
  });

  router.patch('/users/:id', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    const { nombre, role, area, activo, password } = req.body as {
      nombre?: string;
      role?: UserRole;
      area?: string;
      activo?: boolean;
      password?: string;
    };
    if (nombre?.trim()) target.nombre = nombre.trim();
    if (role) target.role = role;
    if (typeof area === 'string') target.area = area.trim();
    if (typeof activo === 'boolean') target.activo = activo;
    if (password && password.length >= 6) {
      const { hash, salt } = hashPassword(password);
      target.passwordHash = hash;
      target.passwordSalt = salt;
    }
    appendAuditLog(db, req.user!, 'ACTUALIZAR_USUARIO', 'Usuario', `Actualizado usuario ${target.email}`, target.id);
    saveDatabase(db);
    res.json({ user: toPublicUser(target) });
  });

  // ---------------- STAGES ----------------
  router.get('/stages', requireAuth, (_req, res) => {
    const db = loadDatabase();
    res.json({ stages: [...db.stages].sort((a, b) => a.orden - b.orden) });
  });

  router.post('/stages', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const { nombre, descripcion, color } = req.body as { nombre?: string; descripcion?: string; color?: string };
    if (!nombre?.trim()) {
      res.status(400).json({ error: 'El nombre de la etapa es obligatorio.' });
      return;
    }
    const slug = nombre
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    const key = db.stages.some((s) => s.key === slug) ? `${slug}_${Date.now().toString().slice(-4)}` : slug;
    const maxOrder = db.stages.reduce((m, s) => Math.max(m, s.orden), 0);
    const stage: WorkflowStage = {
      id: `stg-${crypto.randomUUID().slice(0, 6)}`,
      key,
      nombre: nombre.trim(),
      orden: maxOrder + 1,
      descripcion: descripcion?.trim() || '',
      color: color || '#15803D',
      esTerminal: false,
      esSistema: false,
      activa: true,
    };
    db.stages.push(stage);
    appendAuditLog(db, req.user!, 'CREAR_ETAPA', 'Flujo', `Nueva etapa agregada: ${stage.nombre}`, stage.id);
    saveDatabase(db);
    res.status(201).json({ stage });
  });

  router.put('/stages/:id', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const stage = db.stages.find((s) => s.id === req.params.id);
    if (!stage) {
      res.status(404).json({ error: 'Etapa no encontrada.' });
      return;
    }
    const { nombre, descripcion, color, activa, orden } = req.body as Partial<WorkflowStage>;
    if (nombre?.trim()) stage.nombre = nombre.trim();
    if (typeof descripcion === 'string') stage.descripcion = descripcion.trim();
    if (color) stage.color = color;
    if (typeof activa === 'boolean') stage.activa = activa;
    if (typeof orden === 'number') stage.orden = orden;
    appendAuditLog(db, req.user!, 'MODIFICAR_ETAPA', 'Flujo', `Etapa modificada: ${stage.nombre}`, stage.id);
    saveDatabase(db);
    res.json({ stage });
  });

  router.delete('/stages/:id', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const stage = db.stages.find((s) => s.id === req.params.id);
    if (!stage) {
      res.status(404).json({ error: 'Etapa no encontrada.' });
      return;
    }
    if (stage.esSistema) {
      res.status(400).json({ error: 'Las etapas base del sistema no pueden eliminarse; puede desactivarlas o renombrarlas.' });
      return;
    }
    if (db.candidates.some((c) => c.etapaActual === stage.key && !c.archivado)) {
      res.status(400).json({ error: 'Mueva los candidatos de esta etapa antes de eliminarla.' });
      return;
    }
    db.stages = db.stages.filter((s) => s.id !== stage.id);
    appendAuditLog(db, req.user!, 'ELIMINAR_ETAPA', 'Flujo', `Etapa eliminada: ${stage.nombre}`, stage.id);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ---------------- POSITIONS ----------------
  router.get('/positions', requireAuth, (_req, res) => {
    const db = loadDatabase();
    res.json({ positions: db.positions });
  });

  router.post('/positions', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<JobPosition>;
    if (!body.titulo?.trim() || !body.area?.trim()) {
      res.status(400).json({ error: 'Título del cargo y área son obligatorios.' });
      return;
    }
    const pos: JobPosition = {
      id: `pos-${crypto.randomUUID().slice(0, 6)}`,
      titulo: body.titulo.trim(),
      area: body.area.trim(),
      centroCosto: body.centroCosto?.trim() || 'CC-100 General',
      supervisorId: body.supervisorId,
      supervisorNombre: body.supervisorNombre?.trim() || 'Por asignar',
      requisitos: Array.isArray(body.requisitos) ? body.requisitos : [],
      competencias: Array.isArray(body.competencias) ? body.competencias : [],
      rentaReferencia: Number(body.rentaReferencia) || 0,
      vacantes: Number(body.vacantes) || 1,
      activa: body.activa ?? true,
      creadoEn: new Date().toISOString(),
    };
    db.positions.unshift(pos);
    appendAuditLog(db, req.user!, 'CREAR_CARGO', 'Cargo', `Cargo creado: ${pos.titulo}`, pos.id);
    saveDatabase(db);
    res.status(201).json({ position: pos });
  });

  router.put('/positions/:id', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const pos = db.positions.find((p) => p.id === req.params.id);
    if (!pos) {
      res.status(404).json({ error: 'Cargo no encontrado.' });
      return;
    }
    const body = req.body as Partial<JobPosition>;
    if (body.titulo?.trim()) pos.titulo = body.titulo.trim();
    if (body.area?.trim()) pos.area = body.area.trim();
    if (typeof body.centroCosto === 'string') pos.centroCosto = body.centroCosto.trim();
    if (typeof body.supervisorNombre === 'string') pos.supervisorNombre = body.supervisorNombre.trim();
    if (Array.isArray(body.requisitos)) pos.requisitos = body.requisitos;
    if (Array.isArray(body.competencias)) pos.competencias = body.competencias;
    if (typeof body.rentaReferencia === 'number') pos.rentaReferencia = body.rentaReferencia;
    if (typeof body.vacantes === 'number') pos.vacantes = body.vacantes;
    if (typeof body.activa === 'boolean') pos.activa = body.activa;
    appendAuditLog(db, req.user!, 'ACTUALIZAR_CARGO', 'Cargo', `Cargo actualizado: ${pos.titulo}`, pos.id);
    saveDatabase(db);
    res.json({ position: pos });
  });

  // ---------------- CANDIDATES ----------------
  router.get('/candidates', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const includeArchived = req.query.archived === 'true';
    const list = db.candidates
      .filter((c) => (includeArchived ? true : !c.archivado))
      .map((c) => sanitizeCandidateForRole(c, req.user!.role));
    res.json({ candidates: list });
  });

  router.get('/candidates/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.post('/candidates', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as Partial<Candidate>;
    if (!body.nombreCompleto?.trim() || !body.cargoId) {
      res.status(400).json({ error: 'El nombre completo y el cargo al que postula son obligatorios.' });
      return;
    }
    if (db.retentionPolicy.requerirConsentimiento && !body.consentimientoDatos) {
      res.status(400).json({ error: 'Debe registrar el consentimiento de tratamiento de datos personales del postulante.' });
      return;
    }
    const position = db.positions.find((p) => p.id === body.cargoId);
    const now = new Date().toISOString();
    const candidate: Candidate = {
      id: `cand-${crypto.randomUUID().slice(0, 8)}`,
      nombreCompleto: body.nombreCompleto.trim(),
      rut: body.rut?.trim() || '',
      telefono: body.telefono?.trim() || '',
      correo: body.correo?.trim() || '',
      domicilio: body.domicilio?.trim() || '',
      profesion: body.profesion?.trim() || '',
      formacionAcademica: body.formacionAcademica?.trim() || '',
      experienciaLaboral: body.experienciaLaboral?.trim() || '',
      cargoId: body.cargoId,
      cargoTitulo: position?.titulo || body.cargoTitulo || 'Cargo no especificado',
      area: position?.area || body.area || 'General',
      pretensionRenta: Number(body.pretensionRenta) || 0,
      disponibilidad: body.disponibilidad?.trim() || 'Por confirmar',
      responsableId: body.responsableId || req.user!.id,
      responsableNombre: body.responsableNombre || req.user!.nombre,
      etapaActual: body.etapaActual || 'ingresado',
      fechaIngresoSistema: now,
      fechaUltimoCambioEtapa: now,
      proximaActividad: 'Realizar primer contacto al candidato',
      consentimientoDatos: Boolean(body.consentimientoDatos),
      fechaConsentimiento: body.consentimientoDatos ? now : undefined,
      cvArchivoId: body.cvArchivoId,
      documentosAdicionales: [],
      contactos: [],
      estadoContacto: 'Pendiente',
      referencias: [],
      resultadoReferencias: 'Pendiente',
      evaluacionPsicologica: {
        fechaAgendada: '',
        psicologoNombre: '',
        modalidad: 'Remota',
        asistencia: 'Pendiente',
        conclusiones: '',
        observaciones: '',
        recomendacion: '',
        resultado: 'Pendiente de evaluación',
      },
      entrevistaTecnica: {
        fechaAgendada: '',
        supervisorNombre: position?.supervisorNombre || '',
        areaTecnica: position?.area || '',
        conocimientosEvaluar: position?.requisitos || [],
        asistencia: 'Pendiente',
        evaluacionConocimientos: '',
        experienciaRelacionada: '',
        evaluacionCompetencias: '',
        fortalezas: '',
        debilidades: '',
        comentariosSupervisor: '',
        recomendacionSupervisor: '',
        resultado: 'Pendiente de evaluación',
      },
      decisionFinal: {
        estado: 'Pendiente',
        motivo: '',
        autorizadoPor: '',
        fechaDecision: '',
      },
      historialActividades: [
        {
          id: `act-${crypto.randomUUID().slice(0, 6)}`,
          fecha: now,
          usuario: req.user!.nombre,
          etapa: 'Ingresados',
          accion: 'Ingreso de candidato',
          detalle: `Registrado para el cargo ${position?.titulo || body.cargoTitulo || ''}`,
        },
      ],
      historialPostulaciones: [
        {
          id: `hist-${crypto.randomUUID().slice(0, 6)}`,
          cargoTitulo: position?.titulo || body.cargoTitulo || 'Cargo',
          area: position?.area || body.area || 'General',
          fechaPostulacion: now,
          estadoFinal: 'En Proceso',
          responsable: body.responsableNombre || req.user!.nombre,
        },
      ],
      analisisIA: body.analisisIA,
    };
    db.candidates.unshift(candidate);
    appendAuditLog(db, req.user!, 'CREAR_CANDIDATO', 'Candidato', `Ingresado ${candidate.nombreCompleto} a ${candidate.cargoTitulo}`, candidate.id);
    saveDatabase(db);
    res.status(201).json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.put('/candidates/:id', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const b = req.body as Partial<Candidate>;
    const fields: Array<keyof Candidate> = [
      'nombreCompleto',
      'rut',
      'telefono',
      'correo',
      'domicilio',
      'profesion',
      'formacionAcademica',
      'experienciaLaboral',
      'disponibilidad',
      'responsableNombre',
      'proximaActividad',
    ];
    for (const f of fields) {
      if (typeof b[f] === 'string') {
        (candidate as unknown as Record<string, unknown>)[f] = (b[f] as string).trim();
      }
    }
    if (typeof b.pretensionRenta === 'number') candidate.pretensionRenta = b.pretensionRenta;
    if (b.cargoId && b.cargoId !== candidate.cargoId) {
      const pos = db.positions.find((p) => p.id === b.cargoId);
      if (pos) {
        candidate.cargoId = pos.id;
        candidate.cargoTitulo = pos.titulo;
        candidate.area = pos.area;
      }
    }
    if (typeof b.consentimientoDatos === 'boolean') {
      candidate.consentimientoDatos = b.consentimientoDatos;
      if (b.consentimientoDatos && !candidate.fechaConsentimiento) {
        candidate.fechaConsentimiento = new Date().toISOString();
      }
    }
    if (b.cvArchivoId) candidate.cvArchivoId = b.cvArchivoId;
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: new Date().toISOString(),
      usuario: req.user!.nombre,
      etapa: candidate.etapaActual,
      accion: 'Actualización de ficha',
      detalle: 'Datos generales del candidato actualizados.',
    });
    appendAuditLog(db, req.user!, 'ACTUALIZAR_CANDIDATO', 'Candidato', `Ficha actualizada: ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.post('/candidates/:id/move-stage', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const { targetStageKey, motivo } = req.body as { targetStageKey?: string; motivo?: string };
    const stageObj = db.stages.find((s) => s.key === targetStageKey && s.activa);
    if (!stageObj) {
      res.status(400).json({ error: 'Etapa de destino inválida o inactiva.' });
      return;
    }
    const prevStage = candidate.etapaActual;
    candidate.etapaActual = stageObj.key;
    candidate.fechaUltimoCambioEtapa = new Date().toISOString();
    if (stageObj.key === 'contratacion' && !candidate.contratacion) {
      const pos = db.positions.find((p) => p.id === candidate.cargoId);
      candidate.contratacion = buildInitialHiring(candidate, pos);
    }
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: new Date().toISOString(),
      usuario: req.user!.nombre,
      etapa: stageObj.nombre,
      accion: 'Cambio de etapa',
      detalle: `Movido de "${prevStage}" a "${stageObj.nombre}". ${motivo || ''}`.trim(),
    });
    appendAuditLog(db, req.user!, 'MOVER_ETAPA', 'Candidato', `${candidate.nombreCompleto}: ${prevStage} -> ${stageObj.key}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.post('/candidates/:id/contacts', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const b = req.body as Partial<ContactRecord>;
    if (!b.medio || !b.estado) {
      res.status(400).json({ error: 'Medio de contacto y estado son obligatorios.' });
      return;
    }
    const now = new Date().toISOString();
    const record: ContactRecord = {
      id: `cnt-${crypto.randomUUID().slice(0, 6)}`,
      fechaHora: b.fechaHora || now,
      medio: b.medio,
      resultado: b.resultado?.trim() || '',
      observaciones: b.observaciones?.trim() || '',
      estado: b.estado,
      registradoPor: req.user!.nombre,
      registradoEn: now,
    };
    candidate.contactos.unshift(record);
    candidate.estadoContacto = record.estado;
    if (record.estado === 'Descartado' || record.estado === 'No interesado') {
      candidate.etapaActual = 'descartado';
      candidate.fechaUltimoCambioEtapa = now;
    } else if (candidate.etapaActual === 'ingresado' && record.estado === 'Contactado') {
      candidate.etapaActual = 'contacto';
      candidate.fechaUltimoCambioEtapa = now;
    }
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Contacto',
      accion: `Contacto (${record.medio})`,
      detalle: `Estado: ${record.estado}. ${record.resultado}`.trim(),
    });
    appendAuditLog(db, req.user!, 'REGISTRAR_CONTACTO', 'Candidato', `Contacto ${record.estado} para ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.post('/candidates/:id/references', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const b = req.body as Partial<ReferenceRecord>;
    if (!b.empresaAnterior?.trim() || !b.personaReferencia?.trim() || !b.resultado) {
      res.status(400).json({ error: 'Empresa anterior, persona que entrega la referencia y resultado son obligatorios.' });
      return;
    }
    const now = new Date().toISOString();
    const ref: ReferenceRecord = {
      id: `ref-${crypto.randomUUID().slice(0, 6)}`,
      empresaAnterior: b.empresaAnterior.trim(),
      personaReferencia: b.personaReferencia.trim(),
      cargoReferencia: b.cargoReferencia?.trim() || '',
      telefono: b.telefono?.trim() || '',
      correo: b.correo?.trim() || '',
      relacionLaboral: b.relacionLaboral?.trim() || '',
      desempenoInformado: b.desempenoInformado?.trim() || '',
      motivoSalida: b.motivoSalida?.trim() || '',
      fortalezas: b.fortalezas?.trim() || '',
      aspectosMejorar: b.aspectosMejorar?.trim() || '',
      observaciones: b.observaciones?.trim() || '',
      resultado: b.resultado,
      registradoPor: req.user!.nombre,
      registradoEn: now,
    };
    candidate.referencias.unshift(ref);
    candidate.resultadoReferencias = ref.resultado;
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Referencias',
      accion: 'Referencia laboral registrada',
      detalle: `${ref.empresaAnterior} — Resultado: ${ref.resultado}`,
    });
    appendAuditLog(db, req.user!, 'REGISTRAR_REFERENCIA', 'Candidato', `Referencia ${ref.resultado} para ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.put('/candidates/:id/psychological', requireAuth, requireRoles('ADMIN', 'RRHH', 'PSICOLOGO'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const now = new Date().toISOString();
    candidate.evaluacionPsicologica = {
      ...candidate.evaluacionPsicologica,
      ...(req.body as Partial<Candidate['evaluacionPsicologica']>),
      actualizadoPor: req.user!.nombre,
      actualizadoEn: now,
    };
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Examen Psicológico',
      accion: 'Evaluación psicológica actualizada',
      detalle: `Resultado: ${candidate.evaluacionPsicologica.resultado}`,
    });
    appendAuditLog(db, req.user!, 'EVALUACION_PSICOLOGICA', 'Candidato', `Psicológico (${candidate.evaluacionPsicologica.resultado}) — ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.put('/candidates/:id/technical', requireAuth, requireRoles('ADMIN', 'RRHH', 'SUPERVISOR'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const now = new Date().toISOString();
    candidate.entrevistaTecnica = {
      ...candidate.entrevistaTecnica,
      ...(req.body as Partial<Candidate['entrevistaTecnica']>),
      actualizadoPor: req.user!.nombre,
      actualizadoEn: now,
    };
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Entrevista Técnica',
      accion: 'Entrevista técnica actualizada',
      detalle: `Resultado: ${candidate.entrevistaTecnica.resultado}`,
    });
    appendAuditLog(db, req.user!, 'ENTREVISTA_TECNICA', 'Candidato', `Técnica (${candidate.entrevistaTecnica.resultado}) — ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.put('/candidates/:id/decision', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const now = new Date().toISOString();
    const body = req.body as Partial<Candidate['decisionFinal']>;
    candidate.decisionFinal = {
      ...candidate.decisionFinal,
      ...body,
      autorizadoPor: body.autorizadoPor || req.user!.nombre,
      fechaDecision: body.fechaDecision || now,
    };
    if (body.estado === 'Avanza a contratación') {
      candidate.etapaActual = 'contratacion';
      candidate.fechaUltimoCambioEtapa = now;
      if (!candidate.contratacion) {
        const pos = db.positions.find((p) => p.id === candidate.cargoId);
        candidate.contratacion = buildInitialHiring(candidate, pos);
      }
    } else if (body.estado === 'Descartado') {
      candidate.etapaActual = 'descartado';
      candidate.fechaUltimoCambioEtapa = now;
    }
    appendAuditLog(db, req.user!, 'DECISION_FINAL', 'Candidato', `Decisión ${candidate.decisionFinal.estado} — ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.put('/candidates/:id/hiring', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const pos = db.positions.find((p) => p.id === candidate.cargoId);
    const body = req.body as Partial<HiringRecord> & { marcarContratado?: boolean };
    candidate.contratacion = {
      ...(candidate.contratacion || buildInitialHiring(candidate, pos)),
      ...body,
    } as HiringRecord;

    const now = new Date().toISOString();
    if (body.marcarContratado) {
      candidate.etapaActual = 'contratado';
      candidate.fechaUltimoCambioEtapa = now;
    }
    appendAuditLog(db, req.user!, 'CONTRATACION', 'Candidato', `Contratación actualizada — ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  router.post('/candidates/:id/archive', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const { motivo } = req.body as { motivo?: string };
    candidate.archivado = true;
    candidate.fechaArchivado = new Date().toISOString();
    candidate.motivoArchivo = motivo?.trim() || 'Archivado por RRHH';
    appendAuditLog(db, req.user!, 'ARCHIVAR_CANDIDATO', 'Candidato', `Archivado ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ---------------- FILES / UPLOADS ----------------
  router.post('/uploads', requireAuth, requireRoles('ADMIN', 'RRHH', 'PSICOLOGO'), upload.single('file'), (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No se recibió ningún archivo.' });
      return;
    }
    const categoria = (req.body?.categoria as StoredFileRef['categoria']) || 'documento';
    if (categoria === 'psicologico' && !canAccessPsychDetails(req.user!.role)) {
      res.status(403).json({ error: 'Sin permisos para subir informes psicológicos.' });
      return;
    }
    const db = loadDatabase();
    const fileRef: StoredFileRef = {
      id: `file-${crypto.randomUUID().slice(0, 8)}`,
      nombreOriginal: req.file.originalname,
      nombreAlmacenado: req.file.filename,
      mimeType: req.file.mimetype,
      tamano: req.file.size,
      categoria,
      subidoPor: req.user!.nombre,
      subidoEn: new Date().toISOString(),
    };
    db.files.unshift(fileRef);
    appendAuditLog(db, req.user!, 'SUBIR_ARCHIVO', 'Archivo', `${fileRef.nombreOriginal} (${categoria})`, fileRef.id);
    saveDatabase(db);
    res.status(201).json({ file: fileRef });
  });

  router.get('/files/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const fileRef = db.files.find((f) => f.id === req.params.id);
    if (!fileRef) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    if (fileRef.categoria === 'psicologico' && !canAccessPsychDetails(req.user!.role)) {
      res.status(403).json({ error: 'Acceso restringido a informes psicológicos.' });
      return;
    }
    try {
      const fullPath = resolveUploadFile(fileRef.nombreAlmacenado);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'El archivo físico no existe en el almacenamiento actual.' });
        return;
        }
          }
