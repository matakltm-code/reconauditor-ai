import { useEffect, useId, useRef, type ReactNode } from 'react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type ModalPlacement = 'center' | 'sheet';

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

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
  const generatedTitleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const resolvedTitleId = titleId ?? (title ? generatedTitleId : undefined);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const panel = panelRef.current;
    const focusFirst = () => {
      if (!panel) return;
      const focusables = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const firstFocusable = focusables[0];
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        panel.focus();
      }
    };
    const rafId = window.requestAnimationFrame(focusFirst);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);

      if (focusables.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (!first || !last) {
        e.preventDefault();
        panel.focus();
        return;
      }

      if (e.shiftKey) {
        if (active === first || !panel.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !panel.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [open, onClose]);

  if (!open) return null;

  const isSheet = placement === 'sheet';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={resolvedTitleId}
      className={`fixed inset-0 z-50 flex justify-center bg-slate-900/50 backdrop-blur-[2px] animate-modal-backdrop ${
        isSheet
          ? 'items-end sm:items-center p-0 sm:p-gutter-lg'
          : 'items-center p-gutter-lg'
      }`}
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget && e.key === 'Escape') {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`w-full ${SIZE_CLASSES[size]} bg-light-surface border border-light-outline-variant shadow-[0_20px_50px_rgba(15,23,42,0.22)] overflow-hidden flex flex-col max-h-[88vh] focus:outline-none ${
          isSheet
            ? 'rounded-t-xl sm:rounded-lg animate-sheet-panel sm:animate-modal-panel'
            : 'rounded-lg animate-modal-panel'
        }`}
      >
        {(title || showCloseButton) && (
          <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-start justify-between gap-gutter-md shrink-0">
            <div className="min-w-0 flex flex-col gap-0.5">
              {subtitle && <div className="flex flex-wrap items-center gap-gutter-xs">{subtitle}</div>}
              {title && (
                <h2
                  id={resolvedTitleId}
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
