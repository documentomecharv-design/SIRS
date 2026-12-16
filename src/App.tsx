import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { api, setAuthToken } from './lib/api.ts';
import type {
  CalendarEvent,
  Candidate,
  EmailDispatchLog,
  JobPosition,
  NotificationSettings,
  PublicUser,
  SystemAlert,
  WorkflowStage,
} from '../shared/types.ts';
import { AuthView } from './components/AuthView.tsx';
import { Sidebar, MobileMenuButton, type NavSection } from './components/Sidebar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { CandidatesView } from './components/CandidatesView.tsx';
import { KanbanView } from './components/KanbanView.tsx';
import { CalendarView } from './components/CalendarView.tsx';
import { AlertsView } from './components/AlertsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { CandidateDossierModal } from './components/CandidateDossierModal.tsx';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [stages, setStages] = useState<WorkflowStage[]>([]);
  const [positions, setPositions] = useState<JobPosition[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [notifSettings, setNotifSettings] = useState<NotificationSettings | null>(null);
  const [dispatchLogs, setDispatchLogs] = useState<EmailDispatchLog[]>([]);

  const [activeCandidateId, setActiveCandidateId] = useState<string | null>(null);
  const [globalQuery, setGlobalQuery] = useState('');

  useEffect(() => {
    api
      .authStatus()
      .then((res) => {
        setInitialized(res.initialized);
      })
      .finally(() => setBooting(false));
  }, []);

  const refreshAll = useCallback(async () => {
    const [candRes, stgRes, posRes, usrRes, calRes, altRes] = await Promise.all([
      api.getCandidates(),
      api.getStages(),
      api.getPositions(),
      api.getUsers(),
      api.getCalendar(),
      api.getAlerts(),
    ]);
    setCandidates(candRes.candidates);
    setStages(stgRes.stages);
    setPositions(posRes.positions);
    setUsers(usrRes.users);
    setCalendarEvents(calRes.events);
    setAlerts(altRes.alerts);
    setNotifSettings(altRes.settings);
    setDispatchLogs(altRes.dispatchLogs);
  }, []);

  useEffect(() => {
    if (currentUser) {
      refreshAll().catch(console.error);
    }
  }, [currentUser, refreshAll]);

  const activeCandidate = useMemo(
    () => candidates.find((c) => c.id === activeCandidateId) || null,
    [candidates, activeCandidateId]
  );

  const quickSearchResults = useMemo(() => {
    if (!globalQuery.trim()) return [];
    const q = globalQuery.toLowerCase();
    return candidates
      .filter(
        (c) =>
          !c.archivado &&
          (c.nombreCompleto.toLowerCase().includes(q) ||
            c.rut.toLowerCase().includes(q) ||
            c.cargoTitulo.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [candidates, globalQuery]);

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F3F7F4] flex items-center justify-center text-sm text-[#385243]">
        Cargando SIRS MECHARV S.A...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthView
        initialized={initialized}
        onInitialized={() => setInitialized(true)}
        onAuthenticated={(u) => setCurrentUser(u)}
      />
    );
  }

  const sectionTitles: Record<NavSection, string> = {
    dashboard: 'Panel Ejecutivo',
    candidates: 'Gestión de Candidatos',
    kanban: 'Tablero Visual Kanban',
    calendar: 'Agenda y Calendario',
    alerts: 'Notificaciones y Alertas',
    reports: 'Reportes y Exportación',
    settings: 'Configuración, Seguridad y Respaldo Local',
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0F1F17] flex">
      <Sidebar
        active={section}
        onSelect={setSection}
        user={currentUser}
        alertCount={alerts.length}
        onLogout={() => {
          setAuthToken(null);
          setCurrentUser(null);
          setActiveCandidateId(null);
        }}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-[#D4E2D9] px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <MobileMenuButton onOpen={() => setMobileOpen(true)} />
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#0F1F17] truncate">{sectionTitles[section]}</h1>
            </div>
          </div>

          <div className="relative w-full max-w-xs sm:max-w-sm">
            <Search className="w-4 h-4 text-[#6B8475] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Buscador general de postulantes..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBDAD0] rounded-lg bg-[#F8FBF9] focus:bg-white focus:outline-none focus:border-emerald-700"
            />
            {quickSearchResults.length > 0 && (
              <div className="absolute right-0 left-0 mt-1 bg-white border border-[#D4E2D9] rounded-xl shadow-lg overflow-hidden z-40">
                {quickSearchResults.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setActiveCandidateId(c.id);
                      setGlobalQuery('');
                    }}
                    className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-emerald-50 border-b border-[#EEF4F0] last:border-b-0 cursor-pointer"
                  >
                    <p className="font-bold text-[#0F1F17]">{c.nombreCompleto}</p>
                    <p className="text-[#4A6355]">
                      {c.cargoTitulo} · {c.rut || 'Sin RUT'}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              candidates={candidates}
              stages={stages}
              positions={positions}
              onOpenCandidate={(id) => setActiveCandidateId(id)}
              onNavigate={(s) => setSection(s)}
            />
          )}

          {section === 'candidates' && (
            <CandidatesView
              candidates={candidates}
              positions={positions}
              stages={stages}
              users={users}
              userRole={currentUser.role}
              onCreated={(c) => {
                setCandidates((prev) => [c, ...prev]);
                setActiveCandidateId(c.id);
                refreshAll().catch(() => {});
              }}
              onOpenCandidate={(id) => setActiveCandidateId(id)}
            />
          )}

          {section === 'kanban' && (
            <KanbanView
              candidates={candidates}
              stages={stages}
              positions={positions}
              userRole={currentUser.role}
              onMoveStage={async (candidateId, targetStageKey) => {
                const res = await api.moveStage(candidateId, targetStageKey);
                setCandidates((prev) => prev.map((x) => (x.id === candidateId ? res.candidate : x)));
                refreshAll().catch(() => {});
              }}
              onOpenCandidate={(id) => setActiveCandidateId(id)}
            />
          )}

          {section === 'calendar' && (
            <CalendarView
              events={calendarEvents}
              candidates={candidates}
              users={users}
              userRole={currentUser.role}
              onRefresh={refreshAll}
              onOpenCandidate={(id) => setActiveCandidateId(id)}
            />
          )}

          {section === 'alerts' && (
            <AlertsView
              alerts={alerts}
              settings={notifSettings}
              dispatchLogs={dispatchLogs}
              userRole={currentUser.role}
              onRefresh={refreshAll}
              onOpenCandidate={(id) => setActiveCandidateId(id)}
            />
          )}

          {section === 'reports' && (
            <ReportsView
              candidates={candidates}
              stages={stages}
              userRole={currentUser.role}
            />
          )}

          {section === 'settings' && (
            <SettingsView
              userRole={currentUser.role}
              users={users}
              stages={stages}
              positions={positions}
              onRefreshAll={refreshAll}
            />
          )}
        </main>
      </div>

      {activeCandidate && (
        <CandidateDossierModal
          key={activeCandidate.id}
          candidate={activeCandidate}
          positions={positions}
          stages={stages}
          userRole={currentUser.role}
          onUpdated={(updated) => {
            setCandidates((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
            refreshAll().catch(() => {});
          }}
          onClose={() => setActiveCandidateId(null)}
        />
      )}
    </div>
  );
}
