import {
  LayoutDashboard,
  Users,
  Kanban,
  CalendarDays,
  Bell,
  FileSpreadsheet,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { PublicUser } from '../../shared/types.ts';

export type NavSection =
  | 'dashboard'
  | 'candidates'
  | 'kanban'
  | 'calendar'
  | 'alerts'
  | 'reports'
  | 'settings';

interface SidebarProps {
  active: NavSection;
  onSelect: (s: NavSection) => void;
  user: PublicUser;
  alertCount: number;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ROLE_LABELS: Record<PublicUser['role'], string> = {
  ADMIN: 'Administrador',
  RRHH: 'Recursos Humanos',
  PSICOLOGO: 'Psicólogo Evaluador',
  SUPERVISOR: 'Supervisor Técnico',
};

export function Sidebar({
  active,
  onSelect,
  user,
  alertCount,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard; badge?: number; roles?: PublicUser['role'][] }> = [
    { id: 'dashboard', label: 'Panel Ejecutivo', icon: LayoutDashboard },
    { id: 'candidates', label: 'Candidatos', icon: Users },
    { id: 'kanban', label: 'Tablero Kanban', icon: Kanban },
    { id: 'calendar', label: 'Agenda y Calendario', icon: CalendarDays },
    { id: 'alerts', label: 'Alertas', icon: Bell, badge: alertCount > 0 ? alertCount : undefined },
    { id: 'reports', label: 'Reportes y Exportar', icon: FileSpreadsheet },
    { id: 'settings', label: 'Sistema y Seguridad', icon: Settings, roles: ['ADMIN', 'RRHH'] },
  ];

  const visibleItems = navItems.filter((item) => !item.roles || item.roles.includes(user.role));

  const sidebarContent = (
    <aside className="w-[260px] bg-[#0C291B] text-white flex flex-col h-full shrink-0 border-r border-emerald-950">
      <div className="p-4 border-b border-emerald-900/70">
        <div className="bg-white rounded-lg p-2.5 flex items-center justify-center">
          <img
            src="/assets/aistudio/LOGO_MECHARV_con_fondo_856d16d9.png"
            alt="MECHARV S.A."
            className="h-11 w-auto object-contain"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="mt-3 px-1">
          <p className="text-xs font-semibold text-emerald-200 tracking-tight truncate">SIRS · Reclutamiento y Selección</p>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#15803D] text-white'
                  : 'text-emerald-100/80 hover:bg-emerald-900/50 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="ml-2 text-xs font-mono tabular-nums px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-emerald-900/70">
        <div className="mb-3">
          <p className="text-sm font-semibold text-white truncate">{user.nombre}</p>
          <p className="text-xs text-emerald-200/75 truncate">{ROLE_LABELS[user.role]}</p>
        </div>
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-emerald-100 bg-emerald-950/70 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-screen sticky top-0">{sidebarContent}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={onCloseMobile} />
          <div className="relative z-10 h-full flex">
            {sidebarContent}
            <button
              onClick={onCloseMobile}
              aria-label="Cerrar menú"
              className="ml-2 mt-3 h-9 w-9 rounded-lg bg-white text-[#0F1F17] flex items-center justify-center shadow"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function MobileMenuButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      aria-label="Abrir menú"
      className="lg:hidden p-2 rounded-lg border border-[#D4E2D9] bg-white text-[#0F1F17] hover:bg-emerald-50"
    >
      <Menu className="w-5 h-5" />
    </button>
  );
}
