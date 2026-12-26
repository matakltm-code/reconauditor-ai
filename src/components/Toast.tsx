export type ToastTone = 'success' | 'info' | 'warning' | 'danger';

export interface ToastMessage {
  id: number;
  tone: ToastTone;
  text: string;
  title?: string;
}

const TOAST_STYLES: Record<
  ToastTone,
  {
    container: string;
    icon: string;
    iconChip: string;
    progress: string;
    defaultTitle: string;
  }
> = {
  success: {
    container: 'bg-on-status-success-container text-white border-white/15',
    icon: 'check_circle',
    iconChip: 'bg-white/15 text-emerald-100',
    progress: 'bg-emerald-300/85',
    defaultTitle: 'Success',
  },
  warning: {
    container: 'bg-on-status-warning-container text-white border-white/15',
    icon: 'warning',
    iconChip: 'bg-white/15 text-amber-100',
    progress: 'bg-amber-300/90',
    defaultTitle: 'Warning',
  },
  danger: {
    container: 'bg-on-status-danger-container text-white border-white/15',
    icon: 'error',
    iconChip: 'bg-white/15 text-rose-100',
    progress: 'bg-rose-300/90',
    defaultTitle: 'Action Required',
  },
  info: {
    container: 'bg-on-status-info-container text-white border-white/15',
    icon: 'info',
    iconChip: 'bg-white/15 text-blue-100',
    progress: 'bg-blue-200/90',
    defaultTitle: 'Notice',
  },
};

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const meta = TOAST_STYLES[toast.tone];
  const isUrgent = toast.tone === 'danger' || toast.tone === 'warning';

  return (
    <div
      key={toast.id}
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
      className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 inset-x-4 sm:inset-x-auto sm:right-5 z-50 sm:min-w-[320px] sm:max-w-md animate-toast-in"
    >
      <div
        className={`relative overflow-hidden rounded-lg border shadow-[0_14px_34px_rgba(15,23,42,0.22)] ${meta.container}`}
      >
        <div className="flex items-start gap-gutter-md px-gutter-md py-gutter-md">
          <span
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full shrink-0 mt-0.5 ${meta.iconChip}`}
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[18px]">
              {meta.icon}
            </span>
          </span>
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="font-label text-label-sm uppercase tracking-wider text-white/80">
              {toast.title ?? meta.defaultTitle}
            </span>
            <span className="font-body text-body-sm text-white leading-snug break-words">
              {toast.text}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="inline-flex items-center justify-center w-7 h-7 rounded-sm text-white/75 hover:text-white hover:bg-white/15 transition-colors duration-120 ease-out shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <div
          className={`h-[3px] w-full ${meta.progress} animate-toast-progress`}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
