import type { RouteId } from '../types';

interface TopNavProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  byokReady: boolean;
  demoMode: boolean;
}

const NAV_ITEMS: Array<{ route: RouteId; label: string; icon: string }> = [
  { route: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { route: 'reconcile', label: 'Reconcile', icon: 'upload_file' },
  { route: 'exceptions', label: 'Exceptions', icon: 'flag' },
  { route: 'logs', label: 'Audit Logs', icon: 'history' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
];

export function TopNav({
  activeRoute,
  onNavigate,
  byokReady,
  demoMode,
}: TopNavProps) {
  const effectiveActive: RouteId =
    activeRoute === 'results' ? 'dashboard' : activeRoute;

  const handleNav = (route: RouteId) => {
    onNavigate(route);
  };

  return (
    <header className="no-print bg-light-surface border-b border-light-outline-variant sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-gutter-lg sm:px-gutter-xl h-16 flex items-center justify-between gap-gutter-sm sm:gap-gutter-md">
        <div className="flex items-center gap-gutter-xl min-w-0">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-gutter-sm shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-sm"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-sm bg-light-primary text-light-on-primary shrink-0">
              <span
                className="material-symbols-outlined text-title-lg"
                aria-hidden="true"
              >
                fact_check
              </span>
            </span>
            <span className="font-headline text-title-lg text-light-on-surface tracking-tight whitespace-nowrap">
              ReconAuditor AI
            </span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-gutter-xs"
          >
            {NAV_ITEMS.map((item) => {
              const isCurrent = effectiveActive === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNav(item.route)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`px-gutter-md py-gutter-sm rounded-sm transition-colors duration-120 ease-out font-label text-label-lg whitespace-nowrap ${
                    isCurrent
                      ? 'bg-light-primary-container text-light-on-primary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => handleNav('settings')}
            role="status"
            title={
              byokReady
                ? 'Browser-local Gemini API key configured'
                : demoMode
                ? 'Demo Mode active — click to configure BYOK key'
                : 'No API key configured — click to enter key or enable Demo Mode'
            }
            className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant transition-colors duration-120 ease-out whitespace-nowrap ${
              byokReady
                ? 'bg-status-success-container text-on-status-success-container hover:bg-light-surface-container-low'
                : demoMode
                ? 'bg-status-info-container text-on-status-info-container hover:bg-light-primary-container'
                : 'bg-status-warning-container text-on-status-warning-container hover:bg-light-surface-container-low'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                byokReady
                  ? 'bg-status-success'
                  : demoMode
                  ? 'bg-status-info'
                  : 'bg-status-warning'
              }`}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm">
              {byokReady ? 'BYOK Ready' : demoMode ? 'Demo Mode' : 'No API Key'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav('settings')}
            aria-label="Workspace settings"
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-120 ease-out"
          >
            <span
              className="material-symbols-outlined text-title-lg"
              aria-hidden="true"
            >
              settings
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}

interface MobileBottomNavProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
}

export function MobileBottomNav({ activeRoute, onNavigate }: MobileBottomNavProps) {
  const effectiveActive: RouteId =
    activeRoute === 'results' ? 'dashboard' : activeRoute;

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-light-surface border-t border-light-outline-variant shadow-[0_-4px_16px_rgba(15,23,42,0.06)] pb-[max(0.25rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-5 h-16">
        {NAV_ITEMS.map((item) => {
          const isCurrent = effectiveActive === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 px-0.5 min-w-0 transition-colors duration-120 ease-out ${
                isCurrent
                  ? 'text-light-primary bg-light-primary-container/50'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {isCurrent && (
                <span
                  className="absolute top-0 inset-x-2 h-[2px] rounded-b-full bg-light-primary"
                  aria-hidden="true"
                />
              )}
              <span
                className="material-symbols-outlined text-[20px] shrink-0"
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span
                className={`font-label text-[10.5px] leading-tight whitespace-nowrap tracking-tight ${
                  isCurrent ? 'font-semibold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
