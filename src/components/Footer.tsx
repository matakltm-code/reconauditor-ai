interface FooterProps {
  onOpenAbout: () => void;
}

export function Footer({ onOpenAbout }: FooterProps) {
  return (
    <footer className="no-print border-t border-light-outline-variant bg-light-surface mt-auto">
      <div className="max-w-7xl mx-auto px-gutter-lg sm:px-gutter-xl pt-gutter-md pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:py-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span className="font-headline text-title-md text-light-on-surface whitespace-nowrap">
            ReconAuditor AI
          </span>
          <span className="font-label text-label-sm px-gutter-sm py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant whitespace-nowrap">
            v1.0.0 · MIT
          </span>
        </div>

        <div className="flex items-center gap-gutter-md shrink-0">
          <span className="hidden sm:inline font-body text-body-sm text-light-on-surface-variant">
            Browser-local · BYOK
          </span>
          <button
            type="button"
            onClick={onOpenAbout}
            className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline transition-colors duration-120 ease-out whitespace-nowrap"
          >
            <span
              className="material-symbols-outlined text-[16px]"
              aria-hidden="true"
            >
              info
            </span>
            <span>About</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
