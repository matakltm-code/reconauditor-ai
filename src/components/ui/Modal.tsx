import { useEffect, type ReactNode } from 'react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type ModalPlacement = 'center' | 'sheet';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: ReactNode;
  titleId?: string;
  size?: ModalSize;
  placement?: ModalPlacement;
  closeOnBackdrop?: boolean;
  showCloseButton?: boolean;
  footer?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  titleId,
  size = 'md',
  placement = 'center',
  closeOnBackdrop = true,
  showCloseButton = true,
  footer,
  bodyClassName = '',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isSheet = placement === 'sheet';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      className={`fixed inset-0 z-50 flex justify-center bg-slate-900/50 backdrop-blur-[2px] animate-modal-backdrop ${
        isSheet
          ? 'items-end sm:items-center p-0 sm:p-gutter-lg'
          : 'items-center p-gutter-lg'
      }`}
      onClick={() => {
        if (closeOnBackdrop) onClose();
      }}
    >
      <div
        className={`w-full ${SIZE_CLASSES[size]} bg-light-surface border border-light-outline-variant shadow-[0_20px_50px_rgba(15,23,42,0.22)] overflow-hidden flex flex-col max-h-[88vh] ${
          isSheet
            ? 'rounded-t-xl sm:rounded-lg animate-sheet-panel sm:animate-modal-panel'
            : 'rounded-lg animate-modal-panel'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || showCloseButton) && (
          <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-md shrink-0">
            <div className="min-w-0 flex flex-col gap-0.5">
              {subtitle && <div className="flex flex-wrap items-center gap-gutter-xs">{subtitle}</div>}
              {title && (
                <h2
                  id={titleId}
                  className="font-headline text-title-lg text-light-on-surface break-words"
                >
                  {title}
                </h2>
              )}
            </div>
            {showCloseButton && (
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="inline-flex items-center justify-center p-1 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface transition-colors duration-120 ease-out shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </header>
        )}

        <div className={`p-gutter-lg overflow-y-auto flex-1 ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <footer className="px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-low/50 shrink-0">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
