import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Candidate, PublicUser, SirsDatabase, UserAccount, UserRole } from '../shared/types.ts';
import { loadDatabase } from './db.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const a = Buffer.from(input, 'utf-8');
  const b = Buffer.from(envPasscode, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function toPublicUser(u: UserAccount): PublicUser {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = u;
  return pub;
}

export function isSystemInitialized(db: SirsDatabase): boolean {
  const hasAdminUser = db.users.some((u) => u.role === 'ADMIN' && u.activo);
  const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
  return hasAdminUser || hasEnvPasscode;
}

interface TokenPayload {
  userId: string;
  role: UserRole;
  exp: number;
}

export function signAuthToken(userId: string, role: UserRole): string {
  const payload: TokenPayload = {
    userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 horas
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(sig, 'utf-8');
    const b = Buffer.from(expectedSig, 'utf-8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!payload.userId || !payload.role || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida. Por favor inicie sesión.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesión expirada o inválida.' });
    return;
  }
  const db = loadDatabase();
  const user = db.users.find((u) => u.id === payload.userId && u.activo);
  if (!user) {
    res.status(401).json({ error: 'Usuario no encontrado o inactivo.' });
    return;
  }
  req.user = toPublicUser(user);
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'No cuenta con permisos suficientes para esta acción.' });
      return;
    }
    next();
  };
}

export function canAccessPsychDetails(role: UserRole): boolean {
  return role === 'ADMIN' || role === 'RRHH' || role === 'PSICOLOGO';
}

export function sanitizeCandidateForRole(candidate: Candidate, role: UserRole): Candidate {
  if (canAccessPsychDetails(role)) {
    return candidate;
  }
  // Supervisor Técnico cannot view confidential psychological report details or files
  return {
    ...candidate,
    evaluacionPsicologica: {
      fechaAgendada: candidate.evaluacionPsicologica.fechaAgendada,
      psicologoNombre: 'Confidencial',
      modalidad: candidate.evaluacionPsicologica.modalidad,
      asistencia: candidate.evaluacionPsicologica.asistencia,
      conclusiones: 'Información confidencial restringida a RRHH y Psicología.',
      observaciones: '',
      recomendacion: 'Acceso restringido.',
      resultado: candidate.evaluacionPsicologica.resultado,
    },
    documentosAdicionales: candidate.documentosAdicionales.filter((f) => !f.confidencial && f.categoria !== 'psicologico'),
  };
}
