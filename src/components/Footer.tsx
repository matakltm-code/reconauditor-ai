import type { RouteId } from '../types';

interface FooterProps {
  onNavigate: (route: RouteId) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="no-print border-t border-light-outline-variant bg-light-surface mt-auto">
      <div className="max-w-7xl mx-auto px-gutter-lg sm:px-gutter-xl pt-gutter-xl pb-24 lg:pb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg">
        <div className="flex flex-col gap-gutter-xs">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="font-headline text-title-md text-light-on-surface">
              ReconAuditor AI
            </span>
            <span className="font-label text-label-sm px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant">
              MIT License · v1.0.0
            </span>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Maintained by{' '}
            <span className="text-light-on-surface font-medium">
              Micheal Ataklt
            </span>{' '}
            ·{' '}
            <a
              href="mailto:matakltm.code@gmail.com"
              className="text-light-primary hover:underline"
            >
              matakltm.code@gmail.com
            </a>{' '}
            ·{' '}
            <a
              href="tel:0913833334"
              className="text-light-on-surface-variant hover:text-light-primary hover:underline tabular-nums"
            >
              0913833334
            </a>
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-gutter-lg font-label text-label-md text-light-on-surface-variant"
        >
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="hover:text-light-primary transition-colors duration-120 ease-out"
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reconcile')}
            className="hover:text-light-primary transition-colors duration-120 ease-out"
          >
            Reconcile
          </button>
          <button
            type="button"
            onClick={() => onNavigate('exceptions')}
            className="hover:text-light-primary transition-colors duration-120 ease-out"
          >
            Exceptions
          </button>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="hover:text-light-primary transition-colors duration-120 ease-out"
          >
            Audit Logs
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="hover:text-light-primary transition-colors duration-120 ease-out"
          >
            Settings
          </button>
        </nav>
      </div>
    </footer>
  );
}
