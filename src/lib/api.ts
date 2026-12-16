import type {
  AuditLogEntry,
  CalendarEvent,
  Candidate,
  EmailDispatchLog,
  JobPosition,
  NotificationSettings,
  PublicUser,
  RetentionPolicy,
  StoredFileRef,
  SystemAlert,
  UserRole,
  WorkflowStage,
} from '../../shared/types.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg = (data as { error?: string })?.error || `Error HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function fetchAuthorizedBlobUrl(url: string): Promise<{ blobUrl: string; contentType: string }> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    let msg = `Error HTTP ${res.status}`;
    try {
      const json = await res.json();
      if (json.error) msg = json.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  return { blobUrl: URL.createObjectURL(blob), contentType: blob.type };
}

export async function downloadAuthorizedFile(url: string, filename: string): Promise<void> {
  const { blobUrl } = await fetchAuthorizedBlobUrl(url);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}

export const api = {
  authStatus: () => apiFetch<{ initialized: boolean; envPasscodeActive: boolean; empresa: string }>('/api/auth/status'),
  setupAdmin: (body: { nombre: string; email: string; password: string }) =>
    apiFetch<{ token: string; user: PublicUser }>('/api/auth/setup', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => apiFetch<{ user: PublicUser }>('/api/auth/me'),

  getUsers: () => apiFetch<{ users: PublicUser[] }>('/api/users'),
  createUser: (body: { nombre: string; email: string; role: UserRole; area?: string; password: string }) =>
    apiFetch<{ user: PublicUser }>('/api/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: string, body: Partial<{ nombre: string; role: UserRole; area: string; activo: boolean; password: string }>) =>
    apiFetch<{ user: PublicUser }>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),

  getStages: () => apiFetch<{ stages: WorkflowStage[] }>('/api/stages'),
  createStage: (body: { nombre: string; descripcion: string; color: string }) =>
    apiFetch<{ stage: WorkflowStage }>('/api/stages', { method: 'POST', body: JSON.stringify(body) }),
  updateStage: (id: string, body: Partial<WorkflowStage>) =>
    apiFetch<{ stage: WorkflowStage }>(`/api/stages/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteStage: (id: string) => apiFetch<{ ok: boolean }>(`/api/stages/${id}`, { method: 'DELETE' }),

  getPositions: () => apiFetch<{ positions: JobPosition[] }>('/api/positions'),
  createPosition: (body: Partial<JobPosition>) =>
    apiFetch<{ position: JobPosition }>('/api/positions', { method: 'POST', body: JSON.stringify(body) }),
  updatePosition: (id: string, body: Partial<JobPosition>) =>
    apiFetch<{ position: JobPosition }>(`/api/positions/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  getCandidates: (archived = false) => apiFetch<{ candidates: Candidate[] }>(`/api/candidates?archived=${archived}`),
  getCandidate: (id: string) => apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}`),
  createCandidate: (body: Partial<Candidate>) =>
    apiFetch<{ candidate: Candidate }>('/api/candidates', { method: 'POST', body: JSON.stringify(body) }),
  updateCandidate: (id: string, body: Partial<Candidate>) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  moveStage: (id: string, targetStageKey: string, motivo?: string) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/move-stage`, {
      method: 'POST',
      body: JSON.stringify({ targetStageKey, motivo }),
    }),
  addContact: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/contacts`, { method: 'POST', body: JSON.stringify(body) }),
  addReference: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/references`, { method: 'POST', body: JSON.stringify(body) }),
  updatePsych: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/psych`, { method: 'PUT', body: JSON.stringify(body) }),
  updateTech: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/tech`, { method: 'PUT', body: JSON.stringify(body) }),
  updateFinalDecision: (id: string, body: { estado: string; motivo: string }) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/final-decision`, { method: 'PUT', body: JSON.stringify(body) }),
  updateHiring: (id: string, body: Record<string, unknown>) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/hiring`, { method: 'PUT', body: JSON.stringify(body) }),
  reapplyCandidate: (id: string, cargoId: string) =>
    apiFetch<{ candidate: Candidate }>(`/api/candidates/${id}/reapply`, { method: 'POST', body: JSON.stringify({ cargoId }) }),

  uploadFile: (file: File, categoria: StoredFileRef['categoria'], candidateId?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('categoria', categoria);
    if (candidateId) fd.append('candidateId', candidateId);
    return apiFetch<{ file: StoredFileRef }>('/api/files/upload', { method: 'POST', body: fd });
  },

  extractCVWithAI: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiFetch<{
      extracted: {
        nombreCompleto: string;
        rut: string;
        telefono: string;
        correo: string;
        domicilio: string;
        profesion: string;
        formacionAcademica: string;
        experienciaLaboral: string;
        resumenIA: string;
        informacionFaltante: string[];
        competenciasDetectadas: string[];
      };
      file: StoredFileRef;
    }>('/api/ai/extract-cv', { method: 'POST', body: fd });
  },
  analyzeProfileAI: (candidateId: string) =>
    apiFetch<{ analisisIA: Candidate['analisisIA'] }>(`/api/ai/analyze-profile/${candidateId}`, { method: 'POST' }),
  compareCandidatesAI: (candidateIds: string[], positionTitle: string) =>
    apiFetch<{
      comparison: {
        resumenComparativo: string;
        criterios: Array<{
          candidatoId: string;
          nombreCompleto: string;
          afinidadEstimada: number;
          puntosFuertes: string;
          riesgosOBrechas: string;
          focoEntrevista: string;
        }>;
      };
    }>('/api/ai/compare-candidates', {
      method: 'POST',
      body: JSON.stringify({ candidateIds, positionTitle }),
    }),

  getCalendar: () => apiFetch<{ events: CalendarEvent[] }>('/api/calendar'),
  createCalendarEvent: (body: Partial<CalendarEvent>) =>
    apiFetch<{ event: CalendarEvent }>('/api/calendar', { method: 'POST', body: JSON.stringify(body) }),
  updateCalendarEvent: (id: string, body: Partial<CalendarEvent>) =>
    apiFetch<{ event: CalendarEvent }>(`/api/calendar/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteCalendarEvent: (id: string) => apiFetch<{ ok: boolean }>(`/api/calendar/${id}`, { method: 'DELETE' }),

  getAlerts: () =>
    apiFetch<{ alerts: SystemAlert[]; settings: NotificationSettings; dispatchLogs: EmailDispatchLog[] }>('/api/alerts'),
  updateNotificationSettings: (body: NotificationSettings) =>
    apiFetch<{ settings: NotificationSettings }>('/api/notifications/settings', { method: 'PUT', body: JSON.stringify(body) }),
  dispatchNotifications: () => apiFetch<{ log: EmailDispatchLog }>('/api/notifications/dispatch', { method: 'POST' }),

  getAuditLogs: () => apiFetch<{ logs: AuditLogEntry[] }>('/api/audit-logs'),
  getRetention: () => apiFetch<{ policy: RetentionPolicy; expiredCount: number }>('/api/retention'),
  updateRetention: (body: Partial<RetentionPolicy>) =>
    apiFetch<{ policy: RetentionPolicy }>('/api/retention', { method: 'PUT', body: JSON.stringify(body) }),
  purgeExpired: () => apiFetch<{ archivedCount: number }>('/api/retention/purge-expired', { method: 'POST' }),

  getSystemInfo: () =>
    apiFetch<{
      databasePath: string;
      databaseDir: string;
      uploadsDir: string;
      totalFiles: number;
      totalCandidates: number;
      backups: string[];
    }>('/api/system/info'),
  restoreBackup: (data: unknown) =>
    apiFetch<{ ok: boolean; totalCandidates: number }>('/api/system/restore', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
