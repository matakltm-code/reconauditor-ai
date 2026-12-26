import { useId, type ReactNode } from 'react';
import { Button, type ButtonVariant } from './Button';
import { Modal } from './Modal';

export type ConfirmTone = 'danger' | 'warning' | 'primary' | 'success';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  details?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  icon?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE_META: Record<
  ConfirmTone,
  {
    icon: string;
    iconBg: string;
    iconColor: string;
    confirmVariant: ButtonVariant;
  }
> = {
  danger: {
    icon: 'warning',
    iconBg: 'bg-status-danger-container border-status-danger/20',
    iconColor: 'text-status-danger',
    confirmVariant: 'danger',
  },
  warning: {
    icon: 'help',
    iconBg: 'bg-status-warning-container border-status-warning/20',
    iconColor: 'text-status-warning',
    confirmVariant: 'warning',
  },
  primary: {
    icon: 'info',
    iconBg: 'bg-status-info-container border-status-info/20',
    iconColor: 'text-status-info',
    confirmVariant: 'primary',
  },
  success: {
    icon: 'check_circle',
    iconBg: 'bg-status-success-container border-status-success/20',
    iconColor: 'text-status-success',
    confirmVariant: 'success',
  },
};

export function ConfirmDialog({
  open,
  title,
  description,
  details,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  icon,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const meta = TONE_META[tone];

  return (
    <Modal
      open={open}
      onClose={onCancel}
      size="sm"
      showCloseButton={false}
      titleId={titleId}
      bodyClassName="flex flex-col gap-gutter-md"
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-gutter-sm">
          <Button
            variant="secondary"
            size="sm"
            onClick={onCancel}
            disabled={loading}
            className="w-full sm:w-auto"
          >
            {cancelLabel}
          </Button>
          <Button
            variant={meta.confirmVariant}
            size="sm"
            onClick={onConfirm}
            loading={loading}
            autoFocus
            className="w-full sm:w-auto"
          >
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="flex items-start gap-gutter-md">
        <span
          className={`inline-flex items-center justify-center w-10 h-10 rounded-full border shrink-0 ${meta.iconBg} ${meta.iconColor}`}
          aria-hidden="true"
        >
          <span className="material-symbols-outlined text-[20px]">
            {icon ?? meta.icon}
          </span>
        </span>
        <div className="min-w-0 flex flex-col gap-gutter-xs">
          <h2
            id={titleId}
            className="font-headline text-title-lg text-light-on-surface leading-snug"
          >
            {title}
          </h2>
          <div className="font-body text-body-sm text-light-on-surface-variant leading-relaxed text-pretty">
            {description}
          </div>
        </div>
      </div>

      {details && (
        <div className="rounded bg-light-surface-container-low border border-light-outline-variant p-gutter-sm font-body text-[12px] text-light-on-surface">
          {details}
        </div>
      )}
    </Modal>
  );
}
