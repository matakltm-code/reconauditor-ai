import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'success'
  | 'secondary'
  | 'ghost'
  | 'ghostDanger'
  | 'danger'
  | 'warning'
  | 'link';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string;
  iconRight?: string;
  loading?: boolean;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-on-primary-container hover:border-light-on-primary-container focus-visible:ring-light-primary',
  success:
    'bg-status-success text-on-status-success border border-status-success hover:bg-on-status-success-container hover:border-on-status-success-container focus-visible:ring-status-success',
  secondary:
    'bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low focus-visible:ring-light-primary',
  ghost:
    'bg-transparent text-light-on-surface-variant border border-transparent hover:bg-light-surface-container-low hover:text-light-on-surface focus-visible:ring-light-primary',
  ghostDanger:
    'bg-transparent text-status-danger border border-light-outline-variant hover:bg-status-danger-container hover:border-status-danger/40 focus-visible:ring-status-danger',
  danger:
    'bg-light-error text-light-on-error border border-light-error hover:bg-light-on-error-container hover:border-light-on-error-container focus-visible:ring-light-error',
  warning:
    'bg-status-warning text-on-status-warning border border-status-warning hover:bg-on-status-warning-container hover:border-on-status-warning-container focus-visible:ring-status-warning',
  link:
    'bg-transparent border border-transparent text-light-primary hover:underline px-0 py-0 focus-visible:ring-light-primary',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-gutter-md py-gutter-xs font-label text-label-md rounded-sm gap-gutter-xs',
  md: 'px-gutter-lg py-gutter-sm font-label text-label-lg rounded-sm gap-gutter-xs',
  lg: 'px-gutter-xl py-gutter-sm font-label text-label-lg rounded-sm gap-gutter-sm',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'text-[16px]',
  md: 'text-title-md',
  lg: 'text-title-lg',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'md',
      icon,
      iconRight,
      loading = false,
      fullWidth = false,
      disabled,
      type = 'button',
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const isLink = variant === 'link';
    const sizeClasses = isLink ? 'font-label text-label-md gap-1 rounded-sm' : SIZE_CLASSES[size];

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={`inline-flex items-center justify-center whitespace-nowrap transition-colors duration-120 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
          fullWidth ? 'w-full' : ''
        } ${sizeClasses} ${VARIANT_CLASSES[variant]} ${className}`}
        {...rest}
      >
        {(loading || icon) && (
          <span
            className={`material-symbols-outlined shrink-0 ${ICON_SIZE_CLASSES[size]} ${
              loading ? 'animate-spin' : ''
            }`}
            aria-hidden="true"
          >
            {loading ? 'progress_activity' : icon}
          </span>
        )}
        <span className="truncate">{children}</span>
        {iconRight && !loading && (
          <span
            className={`material-symbols-outlined shrink-0 ${ICON_SIZE_CLASSES[size]}`}
            aria-hidden="true"
          >
            {iconRight}
          </span>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
