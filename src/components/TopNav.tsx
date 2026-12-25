import { useState } from 'react';
import type { RouteId } from '../types';

interface TopNavProps {
  activeRoute: RouteId;
  onNavigate: (route: RouteId) => void;
  byokReady: boolean;
}

const NAV_ITEMS: Array<{ route: RouteId; label: string }> = [
  { route: 'dashboard', label: 'Dashboard' },
  { route: 'reconcile', label: 'Reconcile' },
  { route: 'exceptions', label: 'Exceptions' },
  { route: 'logs', label: 'Audit Logs' },
  { route: 'settings', label: 'Settings' },
];

export function TopNav({ activeRoute, onNavigate, byokReady }: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const effectiveActive: RouteId =
    activeRoute === 'results' ? 'dashboard' : activeRoute;

  const handleNav = (route: RouteId) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="bg-light-surface border-b border-light-outline-variant sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-gutter-lg sm:px-gutter-xl h-16 flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-xl min-w-0">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="flex items-center gap-gutter-sm shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-sm"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-sm bg-light-primary text-light-on-primary">
              <span
                className="material-symbols-outlined text-title-lg"
                aria-hidden="true"
              >
                fact_check
              </span>
            </span>
            <span className="font-headline text-title-lg text-light-on-surface tracking-tight">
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
                  className={`px-gutter-md py-gutter-sm rounded-sm transition-colors duration-120 ease-out font-label text-label-lg ${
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
                : 'Sample Demo Mode active — click to configure BYOK key'
            }
            className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant transition-colors duration-120 ease-out ${
              byokReady
                ? 'bg-status-success-container text-on-status-success-container hover:bg-light-surface-container-low'
                : 'bg-status-info-container text-on-status-info-container hover:bg-light-primary-container'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                byokReady ? 'bg-status-success' : 'bg-status-info'
              }`}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm">
              {byokReady ? 'BYOK Ready' : 'Demo Mode'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNav('settings')}
            aria-label="Workspace settings"
            className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-120 ease-out"
          >
            <span
              className="material-symbols-outlined text-title-lg"
              aria-hidden="true"
            >
              settings
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle navigation"
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low"
          >
            <span
              className="material-symbols-outlined text-title-lg"
              aria-hidden="true"
            >
              {mobileOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-light-outline-variant bg-light-surface px-gutter-lg py-gutter-md flex flex-col gap-gutter-xs"
        >
          {NAV_ITEMS.map((item) => {
            const isCurrent = effectiveActive === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNav(item.route)}
                aria-current={isCurrent ? 'page' : undefined}
                className={`w-full text-left px-gutter-md py-gutter-sm rounded-sm font-label text-label-lg ${
                  isCurrent
                    ? 'bg-light-primary-container text-light-on-primary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}
    </header>
  );
}
