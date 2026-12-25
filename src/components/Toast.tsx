export interface ToastMessage {
  id: number;
  tone: 'success' | 'info' | 'warning' | 'danger';
  text: string;
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const styles =
    toast.tone === 'success'
      ? 'bg-status-success-container text-on-status-success-container border-status-success/25'
      : toast.tone === 'warning'
      ? 'bg-status-warning-container text-on-status-warning-container border-status-warning/25'
      : toast.tone === 'danger'
      ? 'bg-status-danger-container text-on-status-danger-container border-status-danger/25'
      : 'bg-status-info-container text-on-status-info-container border-status-info/25';

  const icon =
    toast.tone === 'success'
      ? 'check_circle'
      : toast.tone === 'warning'
      ? 'warning'
      : toast.tone === 'danger'
      ? 'error'
      : 'info';

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 lg:bottom-5 inset-x-4 sm:inset-x-auto sm:right-5 z-50 sm:max-w-md"
    >
      <div
        className={`flex items-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-lg border shadow-[0_12px_32px_rgba(15,23,42,0.08)] ${styles}`}
      >
        <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
          {icon}
        </span>
        <span className="font-body text-body-sm flex-1">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="inline-flex items-center justify-center opacity-75 hover:opacity-100"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            close
          </span>
        </button>
      </div>
    </div>
  );
}
