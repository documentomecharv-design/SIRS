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

function computeAlerts(db: SirsDatabase): SystemAlert[] {
  const alerts: SystemAlert[] = [];
  const now = new Date();
  const settings = db.notificationSettings;

  for (const c of db.candidates) {
    if (c.archivado || c.etapaActual === 'contratado' || c.etapaActual === 'descartado') continue;

    // 1. Candidatos sin contactar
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

    // 2. Referencias pendientes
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
        descripcion: `Falta cerrar resultado favorable/desfavorable de referencias laborales.`,
        candidatoId: c.id,
        candidatoNombre: c.nombreCompleto,
        cargoTitulo: c.cargoTitulo,
        etapa: c.etapaActual,
        fechaGenerada: now.toISOString(),
      });
    }

    // 3. Examen psicológico pendiente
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

    // 4. Entrevista técnica pendiente / sin resultado
    if (
      c.etapaActual === 'tecnico' &&
      c.entrevistaTecnica.resultado === 'Pendiente de evaluación'
    ) {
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

    // 5. Detenido en una etapa demasiado tiempo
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

    // 6. Contratación pendiente de documentación
    if (
      settings.alertarDocumentacionPendiente &&
      c.etapaActual === 'contratacion' &&
      c.contratacion
    ) {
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

  // 7. Entrevistas/exámenes próximos (próximas 48 horas)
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

    // Support env ADMIN_PASSCODE override for admin login
    if (envPass && verifyEnvPasscode(password, envPass)) {
      if (!user) {
        const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
        user = {
          id: `usr-admin-env`,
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
    } else {
      if (!user || !user.activo || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
        res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
        return;
      }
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

  // ---------------- USERS (ADMIN) ----------------
  router.get('/users', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    if (req.user!.role === 'ADMIN' || req.user!.role === 'RRHH') {
      res.json({ users: db.users.map(toPublicUser) });
      return;
    }
    // Non-admin roles only see minimal directory for responsible dropdowns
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

  // ---------------- STAGES (CONFIGURABLE WORKFLOW) ----------------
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

  // ---------------- POSITIONS / CARGOS ----------------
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

  // ETAPA 2: Contactar candidato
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

  // ETAPA 3: Referencias laborales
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
      archivoId: b.archivoId,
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
      accion: 'Referencia laboral verificada',
      detalle: `${ref.empresaAnterior} (${ref.personaReferencia}): ${ref.resultado}`,
    });
    appendAuditLog(db, req.user!, 'REGISTRAR_REFERENCIA', 'Candidato', `Referencia ${ref.resultado} para ${candidate.nombreCompleto}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  // ETAPA 4: Examen Psicológico (Confidencial: ADMIN, RRHH, PSICOLOGO)
  router.put('/candidates/:id/psych', requireAuth, requireRoles('ADMIN', 'RRHH', 'PSICOLOGO'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const b = req.body as Partial<Candidate['evaluacionPsicologica']> & { agendarEnCalendario?: boolean };
    const now = new Date().toISOString();
    candidate.evaluacionPsicologica = {
      ...candidate.evaluacionPsicologica,
      fechaAgendada: b.fechaAgendada ?? candidate.evaluacionPsicologica.fechaAgendada,
      psicologoNombre: b.psicologoNombre ?? (candidate.evaluacionPsicologica.psicologoNombre || req.user!.nombre),
      psicologoId: b.psicologoId ?? candidate.evaluacionPsicologica.psicologoId,
      modalidad: b.modalidad ?? candidate.evaluacionPsicologica.modalidad,
      asistencia: b.asistencia ?? candidate.evaluacionPsicologica.asistencia,
      informeArchivoId: b.informeArchivoId ?? candidate.evaluacionPsicologica.informeArchivoId,
      conclusiones: b.conclusiones ?? candidate.evaluacionPsicologica.conclusiones,
      observaciones: b.observaciones ?? candidate.evaluacionPsicologica.observaciones,
      recomendacion: b.recomendacion ?? candidate.evaluacionPsicologica.recomendacion,
      resultado: b.resultado ?? candidate.evaluacionPsicologica.resultado,
      actualizadoPor: req.user!.nombre,
      actualizadoEn: now,
    };

    if (b.agendarEnCalendario && candidate.evaluacionPsicologica.fechaAgendada) {
      upsertCalendarEvent(db, {
        candidatoId: candidate.id,
        candidatoNombre: candidate.nombreCompleto,
        cargoTitulo: candidate.cargoTitulo,
        tipo: 'Examen Psicológico',
        fechaHora: candidate.evaluacionPsicologica.fechaAgendada,
        responsableNombre: candidate.evaluacionPsicologica.psicologoNombre || req.user!.nombre,
        modalidad: candidate.evaluacionPsicologica.modalidad,
      });
    }

    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Examen Psicológico',
      accion: 'Evaluación psicológica actualizada',
      detalle: `Resultado: ${candidate.evaluacionPsicologica.resultado}. Asistencia: ${candidate.evaluacionPsicologica.asistencia}`,
    });
    appendAuditLog(db, req.user!, 'ACTUALIZAR_PSICOLOGICO', 'Evaluación Confidencial', `Actualización psicológica de ${candidate.nombreCompleto} (${candidate.evaluacionPsicologica.resultado})`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  // ETAPA 5: Entrevista Técnica (ADMIN, RRHH, SUPERVISOR)
  router.put('/candidates/:id/tech', requireAuth, requireRoles('ADMIN', 'RRHH', 'SUPERVISOR'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const b = req.body as Partial<Candidate['entrevistaTecnica']> & { agendarEnCalendario?: boolean };
    const now = new Date().toISOString();
    candidate.entrevistaTecnica = {
      ...candidate.entrevistaTecnica,
      fechaAgendada: b.fechaAgendada ?? candidate.entrevistaTecnica.fechaAgendada,
      supervisorNombre: b.supervisorNombre ?? (candidate.entrevistaTecnica.supervisorNombre || req.user!.nombre),
      supervisorId: b.supervisorId ?? candidate.entrevistaTecnica.supervisorId,
      areaTecnica: b.areaTecnica ?? candidate.entrevistaTecnica.areaTecnica,
      conocimientosEvaluar: Array.isArray(b.conocimientosEvaluar) ? b.conocimientosEvaluar : candidate.entrevistaTecnica.conocimientosEvaluar,
      asistencia: b.asistencia ?? candidate.entrevistaTecnica.asistencia,
      evaluacionConocimientos: b.evaluacionConocimientos ?? candidate.entrevistaTecnica.evaluacionConocimientos,
      experienciaRelacionada: b.experienciaRelacionada ?? candidate.entrevistaTecnica.experienciaRelacionada,
      evaluacionCompetencias: b.evaluacionCompetencias ?? candidate.entrevistaTecnica.evaluacionCompetencias,
      fortalezas: b.fortalezas ?? candidate.entrevistaTecnica.fortalezas,
      debilidades: b.debilidades ?? candidate.entrevistaTecnica.debilidades,
      comentariosSupervisor: b.comentariosSupervisor ?? candidate.entrevistaTecnica.comentariosSupervisor,
      recomendacionSupervisor: b.recomendacionSupervisor ?? candidate.entrevistaTecnica.recomendacionSupervisor,
      informeArchivoId: b.informeArchivoId ?? candidate.entrevistaTecnica.informeArchivoId,
      resultado: b.resultado ?? candidate.entrevistaTecnica.resultado,
      actualizadoPor: req.user!.nombre,
      actualizadoEn: now,
    };

    if (b.agendarEnCalendario && candidate.entrevistaTecnica.fechaAgendada) {
      upsertCalendarEvent(db, {
        candidatoId: candidate.id,
        candidatoNombre: candidate.nombreCompleto,
        cargoTitulo: candidate.cargoTitulo,
        tipo: 'Entrevista Técnica',
        fechaHora: candidate.entrevistaTecnica.fechaAgendada,
        responsableNombre: candidate.entrevistaTecnica.supervisorNombre || req.user!.nombre,
        modalidad: 'Presencial',
      });
    }

    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Entrevista Técnica',
      accion: 'Evaluación técnica actualizada',
      detalle: `Resultado: ${candidate.entrevistaTecnica.resultado}. Supervisor: ${candidate.entrevistaTecnica.supervisorNombre}`,
    });
    appendAuditLog(db, req.user!, 'ACTUALIZAR_TECNICA', 'Entrevista Técnica', `Evaluación técnica de ${candidate.nombreCompleto}: ${candidate.entrevistaTecnica.resultado}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  // ETAPA 6: Evaluación y Decisión Final (ADMIN, RRHH)
  router.put('/candidates/:id/final-decision', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const { estado, motivo } = req.body as { estado?: Candidate['decisionFinal']['estado']; motivo?: string };
    if (!estado) {
      res.status(400).json({ error: 'Debe seleccionar una decisión final.' });
      return;
    }
    const now = new Date().toISOString();
    candidate.decisionFinal = {
      estado,
      motivo: motivo?.trim() || '',
      autorizadoPor: req.user!.nombre,
      fechaDecision: now,
    };

    if (estado === 'Avanza a contratación') {
      candidate.etapaActual = 'contratacion';
      candidate.fechaUltimoCambioEtapa = now;
      candidate.proximaActividad = 'Gestionar documentación y contrato';
      if (!candidate.contratacion) {
        const pos = db.positions.find((p) => p.id === candidate.cargoId);
        candidate.contratacion = buildInitialHiring(candidate, pos);
      }
    } else if (estado === 'Es descartado') {
      candidate.etapaActual = 'descartado';
      candidate.fechaUltimoCambioEtapa = now;
      candidate.proximaActividad = 'Proceso cerrado';
      if (candidate.historialPostulaciones[0]) {
        candidate.historialPostulaciones[0].estadoFinal = 'Descartado';
      }
    }

    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Evaluación Final',
      accion: `Decisión: ${estado}`,
      detalle: motivo?.trim() || 'Decisión registrada por RRHH.',
    });
    appendAuditLog(db, req.user!, 'DECISION_FINAL', 'Candidato', `${candidate.nombreCompleto}: ${estado}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  // ETAPA 7: Proceso de Contratación (ADMIN, RRHH)
  router.put('/candidates/:id/hiring', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const b = req.body as Partial<HiringRecord>;
    const now = new Date().toISOString();
    const pos = db.positions.find((p) => p.id === candidate.cargoId);
    const existing = candidate.contratacion || buildInitialHiring(candidate, pos);

    candidate.contratacion = {
      ...existing,
      cargoContratar: b.cargoContratar ?? existing.cargoContratar,
      areaDepartamento: b.areaDepartamento ?? existing.areaDepartamento,
      centroCosto: b.centroCosto ?? existing.centroCosto,
      supervisorDirecto: b.supervisorDirecto ?? existing.supervisorDirecto,
      rentaAcordada: typeof b.rentaAcordada === 'number' ? b.rentaAcordada : existing.rentaAcordada,
      fechaIngreso: b.fechaIngreso ?? existing.fechaIngreso,
      tipoContrato: b.tipoContrato ?? existing.tipoContrato,
      jornadaLaboral: b.jornadaLaboral ?? existing.jornadaLaboral,
      documentos: Array.isArray(b.documentos) ? b.documentos : existing.documentos,
      estado: b.estado ?? existing.estado,
      actualizadoPor: req.user!.nombre,
      actualizadoEn: now,
    };

    if (candidate.contratacion.estado === 'Contratado') {
      candidate.etapaActual = 'contratado';
      candidate.fechaUltimoCambioEtapa = now;
      candidate.proximaActividad = 'Contratación completada';
      if (candidate.historialPostulaciones[0]) {
        candidate.historialPostulaciones[0].estadoFinal = 'Contratado';
      }
    }

    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Contratación',
      accion: `Estado: ${candidate.contratacion.estado}`,
      detalle: `Renta acordada $${candidate.contratacion.rentaAcordada.toLocaleString('es-CL')} · Ingreso: ${candidate.contratacion.fechaIngreso}`,
    });
    appendAuditLog(db, req.user!, 'ACTUALIZAR_CONTRATACION', 'Contratación', `${candidate.nombreCompleto}: ${candidate.contratacion.estado}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  // Re-postulación a nuevo cargo manteniendo historial
  router.post('/candidates/:id/reapply', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.id);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const { cargoId } = req.body as { cargoId?: string };
    const pos = db.positions.find((p) => p.id === cargoId);
    if (!pos) {
      res.status(400).json({ error: 'Debe seleccionar un cargo válido.' });
      return;
    }
    const now = new Date().toISOString();
    candidate.cargoId = pos.id;
    candidate.cargoTitulo = pos.titulo;
    candidate.area = pos.area;
    candidate.etapaActual = 'ingresado';
    candidate.fechaUltimoCambioEtapa = now;
    candidate.proximaActividad = 'Nueva postulación — Contactar candidato';
    candidate.historialPostulaciones.unshift({
      id: `hist-${crypto.randomUUID().slice(0, 6)}`,
      cargoTitulo: pos.titulo,
      area: pos.area,
      fechaPostulacion: now,
      estadoFinal: 'En Proceso',
      responsable: req.user!.nombre,
      observaciones: 'Re-postulación manteniendo ficha e historial previo.',
    });
    candidate.historialActividades.unshift({
      id: `act-${crypto.randomUUID().slice(0, 6)}`,
      fecha: now,
      usuario: req.user!.nombre,
      etapa: 'Ingresados',
      accion: 'Nueva postulación registrada',
      detalle: `Postula al cargo ${pos.titulo}`,
    });
    appendAuditLog(db, req.user!, 'REPOSTULACION', 'Candidato', `${candidate.nombreCompleto} postula a ${pos.titulo}`, candidate.id);
    saveDatabase(db);
    res.json({ candidate: sanitizeCandidateForRole(candidate, req.user!.role) });
  });

  // ---------------- FILE UPLOADS & PROTECTED DOWNLOADS ----------------
  router.post('/files/upload', requireAuth, upload.single('file'), (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No se recibió ningún archivo.' });
      return;
    }
    const db = loadDatabase();
    const categoria = (req.body.categoria || 'adicional') as StoredFileRef['categoria'];
    const candidateId = req.body.candidateId as string | undefined;

    if (categoria === 'psicologico' && !canAccessPsychDetails(req.user!.role)) {
      fs.unlinkSync(req.file.path);
      res.status(403).json({ error: 'No autorizado para subir informes psicológicos confidenciales.' });
      return;
    }

    const fileRef: StoredFileRef = {
      id: `fil-${crypto.randomUUID().slice(0, 8)}`,
      nombreOriginal: req.file.originalname,
      nombreAlmacenado: req.file.filename,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      subidoPor: req.user!.nombre,
      subidoEn: new Date().toISOString(),
      confidencial: categoria === 'psicologico',
      categoria,
    };

    db.files.push(fileRef);

    if (candidateId) {
      const candidate = db.candidates.find((c) => c.id === candidateId);
      if (candidate) {
        if (categoria === 'cv') {
          candidate.cvArchivoId = fileRef.id;
        } else if (categoria === 'psicologico') {
          candidate.evaluacionPsicologica.informeArchivoId = fileRef.id;
        } else if (categoria === 'tecnico') {
          candidate.entrevistaTecnica.informeArchivoId = fileRef.id;
        }
        candidate.documentosAdicionales.unshift(fileRef);
        candidate.historialActividades.unshift({
          id: `act-${crypto.randomUUID().slice(0, 6)}`,
          fecha: new Date().toISOString(),
          usuario: req.user!.nombre,
          etapa: candidate.etapaActual,
          accion: `Archivo adjunto (${categoria})`,
          detalle: fileRef.nombreOriginal,
        });
      }
    }

    appendAuditLog(db, req.user!, 'SUBIR_ARCHIVO', 'Documento', `Archivo ${fileRef.nombreOriginal} (${categoria})`, fileRef.id);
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
    if ((fileRef.confidencial || fileRef.categoria === 'psicologico') && !canAccessPsychDetails(req.user!.role)) {
      appendAuditLog(db, req.user!, 'ACCESO_DENEGADO_CONFIDENCIAL', 'Documento', `Intento bloqueado de acceder a informe psicológico ${fileRef.id}`, fileRef.id);
      saveDatabase(db);
      res.status(403).json({ error: 'Documento confidencial restringido a Usuarios Autorizados (Admin, RRHH y Psicólogo).' });
      return;
    }
    try {
      const fullPath = resolveUploadFile(fileRef.nombreAlmacenado);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Archivo físico no encontrado en ./uploads/.' });
        return;
      }
      const inline = req.query.inline === 'true';
      res.setHeader('Content-Type', fileRef.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(fileRef.nombreOriginal)}"`
      );
      fs.createReadStream(fullPath).pipe(res);
    } catch {
      res.status(400).json({ error: 'Ruta de archivo inválida.' });
    }
  });

  // ---------------- AI DOCUMENT EXTRACTION & COMPARISON ----------------
  router.post('/ai/extract-cv', requireAuth, requireRoles('ADMIN', 'RRHH'), upload.single('file'), async (req: AuthenticatedRequest, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Debe adjuntar un currículum (PDF, DOC, DOCX, JPG o PNG).' });
      return;
    }
    const db = loadDatabase();
    const fileRef: StoredFileRef = {
      id: `fil-${crypto.randomUUID().slice(0, 8)}`,
      nombreOriginal: req.file.originalname,
      nombreAlmacenado: req.file.filename,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      subidoPor: req.user!.nombre,
      subidoEn: new Date().toISOString(),
      confidencial: false,
      categoria: 'cv',
    };
    db.files.push(fileRef);
    saveDatabase(db);

    try {
      const fullPath = resolveUploadFile(fileRef.nombreAlmacenado);
      const extracted = await extractResumeWithAI(fullPath, fileRef.mimeType, fileRef.nombreOriginal);
      appendAuditLog(db, req.user!, 'IA_OCR_CV', 'IA Documental', `Extracción automática de CV: ${fileRef.nombreOriginal}`, fileRef.id);
      saveDatabase(db);
      res.json({ extracted, file: fileRef });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al analizar el currículum con IA.';
      res.status(500).json({ error: message, file: fileRef });
    }
  });

  router.post('/ai/analyze-profile/:candidateId', requireAuth, requireRoles('ADMIN', 'RRHH', 'SUPERVISOR'), async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const candidate = db.candidates.find((c) => c.id === req.params.candidateId);
    if (!candidate) {
      res.status(404).json({ error: 'Candidato no encontrado.' });
      return;
    }
    const position = db.positions.find((p) => p.id === candidate.cargoId);
    if (!position) {
      res.status(400).json({ error: 'El candidato no tiene un cargo válido asociado.' });
      return;
    }
    try {
      const analysis = await analyzeCandidateAgainstPosition(candidate, position);
      candidate.analisisIA = {
        ...analysis,
        analizadoEn: new Date().toISOString(),
      };
      appendAuditLog(db, req.user!, 'IA_ANALISIS_PERFIL', 'IA Documental', `Análisis de ajuste de perfil para ${candidate.nombreCompleto}`, candidate.id);
      saveDatabase(db);
      res.json({ analisisIA: candidate.analisisIA });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al ejecutar análisis de perfil con IA.';
      res.status(500).json({ error: message });
    }
  });

  router.post('/ai/compare-candidates', requireAuth, requireRoles('ADMIN', 'RRHH'), async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const { candidateIds, positionTitle } = req.body as { candidateIds?: string[]; positionTitle?: string };
    if (!Array.isArray(candidateIds) || candidateIds.length < 2) {
      res.status(400).json({ error: 'Seleccione al menos 2 candidatos para generar la ficha comparativa.' });
      return;
    }
    const selected = db.candidates.filter((c) => candidateIds.includes(c.id));
    if (selected.length < 2) {
      res.status(404).json({ error: 'No se encontraron los candidatos seleccionados.' });
      return;
    }
    try {
      const comparison = await compareCandidatesWithAI(selected, positionTitle || selected[0].cargoTitulo);
      appendAuditLog(db, req.user!, 'IA_COMPARATIVA', 'IA Documental', `Ficha comparativa generada para ${selected.length} candidatos`);
      saveDatabase(db);
      res.json({ comparison });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al generar ficha comparativa.';
      res.status(500).json({ error: message });
    }
  });

  // ---------------- CALENDAR ----------------
  router.get('/calendar', requireAuth, (_req, res) => {
    const db = loadDatabase();
    const events = [...db.calendarEvents].sort((a, b) => a.fechaHora.localeCompare(b.fechaHora));
    res.json({ events });
  });

  router.post('/calendar', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const b = req.body as Partial<CalendarEvent>;
    if (!b.titulo?.trim() || !b.fechaHora || !b.tipo) {
      res.status(400).json({ error: 'Título, tipo y fecha/hora son obligatorios.' });
      return;
    }
    const candidate = db.candidates.find((c) => c.id === b.candidatoId);
    const evt: CalendarEvent = {
      id: `evt-${crypto.randomUUID().slice(0, 6)}`,
      titulo: b.titulo.trim(),
      tipo: b.tipo,
      fechaHora: b.fechaHora,
      duracionMinutos: Number(b.duracionMinutos) || 45,
      candidatoId: b.candidatoId || '',
      candidatoNombre: candidate?.nombreCompleto || b.candidatoNombre || 'General',
      cargoTitulo: candidate?.cargoTitulo || b.cargoTitulo || '',
      responsableId: b.responsableId,
      responsableNombre: b.responsableNombre || req.user!.nombre,
      modalidad: b.modalidad || 'Presencial',
      notas: b.notas?.trim() || '',
      estado: b.estado || 'Programada',
    };
    db.calendarEvents.push(evt);
    appendAuditLog(db, req.user!, 'CREAR_EVENTO_AGENDA', 'Calendario', `${evt.titulo} (${evt.fechaHora})`, evt.id);
    saveDatabase(db);
    res.status(201).json({ event: evt });
  });

  router.put('/calendar/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const evt = db.calendarEvents.find((e) => e.id === req.params.id);
    if (!evt) {
      res.status(404).json({ error: 'Evento no encontrado.' });
      return;
    }
    const b = req.body as Partial<CalendarEvent>;
    if (b.titulo?.trim()) evt.titulo = b.titulo.trim();
    if (b.tipo) evt.tipo = b.tipo;
    if (b.fechaHora) evt.fechaHora = b.fechaHora;
    if (typeof b.duracionMinutos === 'number') evt.duracionMinutos = b.duracionMinutos;
    if (b.responsableNombre) evt.responsableNombre = b.responsableNombre;
    if (b.modalidad) evt.modalidad = b.modalidad;
    if (typeof b.notas === 'string') evt.notas = b.notas;
    if (b.estado) evt.estado = b.estado;
    appendAuditLog(db, req.user!, 'ACTUALIZAR_AGENDA', 'Calendario', `${evt.titulo} -> ${evt.estado} (${evt.fechaHora})`, evt.id);
    saveDatabase(db);
    res.json({ event: evt });
  });

  router.delete('/calendar/:id', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    db.calendarEvents = db.calendarEvents.filter((e) => e.id !== req.params.id);
    appendAuditLog(db, req.user!, 'ELIMINAR_EVENTO_AGENDA', 'Calendario', `Evento eliminado ${req.params.id}`, req.params.id);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // ---------------- ALERTS & NOTIFICATIONS ----------------
  router.get('/alerts', requireAuth, (_req, res) => {
    const db = loadDatabase();
    res.json({
      alerts: computeAlerts(db),
      settings: db.notificationSettings,
      dispatchLogs: db.emailDispatchLogs,
    });
  });

  router.put('/notifications/settings', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    db.notificationSettings = {
      ...db.notificationSettings,
      ...req.body,
    };
    appendAuditLog(db, req.user!, 'CONFIG_NOTIFICACIONES', 'Notificaciones', 'Reglas de alerta y correo actualizadas');
    saveDatabase(db);
    res.json({ settings: db.notificationSettings });
  });

  router.post('/notifications/dispatch', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const alerts = computeAlerts(db);
    const log = {
      id: `eml-${crypto.randomUUID().slice(0, 6)}`,
      fecha: new Date().toISOString(),
      destinatarios: db.notificationSettings.correosDestinatarios,
      asunto: `SIRS MECHARV S.A. — Resumen diario (${alerts.length} alertas activas)`,
      resumen: `${alerts.filter((a) => a.severidad === 'alta').length} críticas, ${alerts.filter((a) => a.severidad !== 'alta').length} informativas.`,
      estado: 'Registrado en cola local' as const,
    };
    db.emailDispatchLogs.unshift(log);
    if (db.emailDispatchLogs.length > 50) db.emailDispatchLogs = db.emailDispatchLogs.slice(0, 50);
    appendAuditLog(db, req.user!, 'DESPACHO_ALERTAS_EMAIL', 'Notificaciones', log.asunto);
    saveDatabase(db);
    res.json({ log });
  });

  // ---------------- SECURITY, AUDIT, RETENTION, BACKUP & WINDOWS LAUNCHER ----------------
  router.get('/audit-logs', requireAuth, requireRoles('ADMIN', 'RRHH'), (_req, res) => {
    const db = loadDatabase();
    res.json({ logs: db.auditLogs });
  });

  router.get('/retention', requireAuth, requireRoles('ADMIN', 'RRHH'), (_req, res) => {
    const db = loadDatabase();
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - db.retentionPolicy.mesesConservacion);
    const expiredCount = db.candidates.filter(
      (c) => !c.archivado && c.etapaActual === 'descartado' && new Date(c.fechaUltimoCambioEtapa) < cutoff
    ).length;
    res.json({ policy: db.retentionPolicy, expiredCount });
  });

  router.put('/retention', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const { mesesConservacion, requerirConsentimiento } = req.body as Partial<SirsDatabase['retentionPolicy']>;
    if (typeof mesesConservacion === 'number' && mesesConservacion >= 1) {
      db.retentionPolicy.mesesConservacion = mesesConservacion;
    }
    if (typeof requerirConsentimiento === 'boolean') {
      db.retentionPolicy.requerirConsentimiento = requerirConsentimiento;
    }
    db.retentionPolicy.ultimaRevision = new Date().toISOString();
    appendAuditLog(db, req.user!, 'POLITICA_RETENCION', 'Seguridad', `Conservación: ${db.retentionPolicy.mesesConservacion} meses`);
    saveDatabase(db);
    res.json({ policy: db.retentionPolicy });
  });

  router.post('/retention/purge-expired', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - db.retentionPolicy.mesesConservacion);
    let archivedCount = 0;
    for (const c of db.candidates) {
      if (!c.archivado && c.etapaActual === 'descartado' && new Date(c.fechaUltimoCambioEtapa) < cutoff) {
        c.archivado = true;
        c.rut = 'ANONIMIZADO';
        c.telefono = 'ANONIMIZADO';
        c.correo = 'anonimizado@retencion.local';
        c.domicilio = 'ANONIMIZADO';
        archivedCount++;
      }
    }
    appendAuditLog(db, req.user!, 'DEPURACION_DATOS', 'Seguridad', `${archivedCount} registros descartados vencidos anonimizados/archivados.`);
    saveDatabase(db);
    res.json({ archivedCount });
  });

  router.get('/system/info', requireAuth, (_req, res) => {
    const db = loadDatabase();
    const backups = fs.existsSync(BACKUPS_DIR)
      ? fs
          .readdirSync(BACKUPS_DIR)
          .filter((f) => f.endsWith('.json'))
          .sort()
          .reverse()
          .slice(0, 15)
      : [];
    res.json({
      databasePath: DB_FILE_PATH,
      databaseDir: DATABASE_DIR,
      uploadsDir: UPLOADS_DIR,
      totalFiles: db.files.length,
      totalCandidates: db.candidates.length,
      backups,
    });
  });

  router.get('/system/backup', requireAuth, requireRoles('ADMIN', 'RRHH'), (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const backup = createDatabaseBackup('descarga');
    appendAuditLog(db, req.user!, 'RESPALDO_DB', 'Sistema', `Respaldo generado: ${backup.filename}`);
    saveDatabase(db);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${backup.filename}"`);
    res.send(fs.readFileSync(backup.fullPath, 'utf-8'));
  });

  router.post('/system/restore', requireAuth, requireRoles('ADMIN'), (req: AuthenticatedRequest, res) => {
    const incoming = req.body as Partial<SirsDatabase>;
    if (!incoming || !Array.isArray(incoming.candidates) || !Array.isArray(incoming.stages) || !Array.isArray(incoming.positions)) {
      res.status(400).json({ error: 'Archivo de respaldo inválido. Debe contener candidatos, etapas y cargos.' });
      return;
    }
    createDatabaseBackup('pre_restauracion');
    const current = loadDatabase();
    const restored: SirsDatabase = {
      ...current,
      ...incoming,
      // Preserve current users if backup had none so Admin doesn't get locked out
      users: Array.isArray(incoming.users) && incoming.users.length > 0 ? incoming.users : current.users,
    } as SirsDatabase;
    appendAuditLog(restored, req.user!, 'RESTAURAR_DB', 'Sistema', `Base de datos restaurada (${restored.candidates.length} candidatos).`);
    saveDatabase(restored);
    res.json({ ok: true, totalCandidates: restored.candidates.length });
  });

  // Descarga directa de scripts para instalación en C:\SIRS_MECHARV y autoarranque .vbs
  router.get('/system/launcher/:type', requireAuth, (req, res) => {
    const type = req.params.type;
    const launcherDir = path.resolve(process.cwd(), 'local-launcher');
    const fileMap: Record<string, { file: string; mime: string }> = {
      vbs: { file: 'Iniciar_SIRS_MECHARV.vbs', mime: 'text/vbscript; charset=utf-8' },
      bat: { file: 'Instalar_AutoInicio_Windows.bat', mime: 'text/plain; charset=utf-8' },
      readme: { file: 'LEEME_INSTALACION_C.txt', mime: 'text/plain; charset=utf-8' },
    };
    const entry = fileMap[type];
    if (!entry) {
      res.status(404).json({ error: 'Archivo de lanzador no encontrado.' });
      return;
    }
    const targetPath = path.resolve(launcherDir, entry.file);
    if (!targetPath.startsWith(launcherDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Archivo no disponible.' });
      return;
    }
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${entry.file}"`);
    res.send(fs.readFileSync(targetPath, 'utf-8'));
  });

  return router;
}

function buildInitialHiring(candidate: Candidate, pos?: JobPosition): HiringRecord {
  return {
    cargoContratar: pos?.titulo || candidate.cargoTitulo,
    areaDepartamento: pos?.area || candidate.area,
    centroCosto: pos?.centroCosto || 'CC-100 General',
    supervisorDirecto: pos?.supervisorNombre || candidate.entrevistaTecnica.supervisorNombre || 'Por asignar',
    rentaAcordada: candidate.pretensionRenta || pos?.rentaReferencia || 0,
    fechaIngreso: '',
    tipoContrato: 'Plazo Fijo',
    jornadaLaboral: 'Lunes a Viernes 08:30 - 18:00 (44 hrs)',
    estado: 'Pendiente de documentación',
    documentos: [
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Cédula de Identidad vigente', requerido: true, recibido: false },
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Certificado de Antecedentes', requerido: true, recibido: false },
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Certificado de Afiliación AFP', requerido: true, recibido: false },
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Certificado Salud (Fonasa / Isapre)', requerido: true, recibido: false },
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Certificado de Título / Estudios', requerido: true, recibido: false },
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Examen Preocupacional', requerido: true, recibido: false },
      { id: `doc-${crypto.randomUUID().slice(0, 5)}`, nombre: 'Finiquito empleador anterior', requerido: false, recibido: false },
    ],
  };
}

function upsertCalendarEvent(
  db: SirsDatabase,
  info: {
    candidatoId: string;
    candidatoNombre: string;
    cargoTitulo: string;
    tipo: CalendarEvent['tipo'];
    fechaHora: string;
    responsableNombre: string;
    modalidad: CalendarEvent['modalidad'];
  }
): void {
  const existing = db.calendarEvents.find(
    (e) => e.candidatoId === info.candidatoId && e.tipo === info.tipo && e.estado === 'Programada'
  );
  if (existing) {
    existing.fechaHora = info.fechaHora;
    existing.responsableNombre = info.responsableNombre;
    existing.modalidad = info.modalidad;
  } else {
    db.calendarEvents.push({
      id: `evt-${crypto.randomUUID().slice(0, 6)}`,
      titulo: `${info.tipo} — ${info.candidatoNombre}`,
      tipo: info.tipo,
      fechaHora: info.fechaHora,
      duracionMinutos: 45,
      candidatoId: info.candidatoId,
      candidatoNombre: info.candidatoNombre,
      cargoTitulo: info.cargoTitulo,
      responsableNombre: info.responsableNombre,
      modalidad: info.modalidad,
      notas: 'Agendado desde ficha de etapa.',
      estado: 'Programada',
    });
  }
}
