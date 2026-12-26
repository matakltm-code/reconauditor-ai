import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon: string;
  title: string;
  description?: string;
  iconTone?: 'neutral' | 'success' | 'warning';
  action?: ReactNode;
  className?: string;
}

const ICON_TONE_CLASSES = {
  neutral: 'text-light-outline',
  success: 'text-status-success',
  warning: 'text-status-warning',
};

export function EmptyState({
  icon,
  title,
  description,
  iconTone = 'neutral',
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`p-gutter-xl text-center flex flex-col items-center gap-gutter-sm ${className}`}
    >
      <span
        className={`material-symbols-outlined text-headline-lg ${ICON_TONE_CLASSES[iconTone]}`}
        aria-hidden="true"
      >
        {icon}
      </span>
      <p className="font-title text-title-md text-light-on-surface">{title}</p>
      {description && (
        <p className="font-body text-body-sm text-light-on-surface-variant max-w-sm">
          {description}
        </p>
      )}
      {action && <div className="pt-gutter-xs">{action}</div>}
    </div>
  );
}
