import type { ReactNode } from 'react';

export interface PageHeaderProps {
  title: string;
  description?: string;
  leading?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  leading,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <section
      className={`flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-lg ${className}`}
    >
      <div className="flex flex-col gap-gutter-xs min-w-0">
        {leading && (
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {leading}
          </div>
        )}
        <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
          {title}
        </h1>
        {description && (
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty max-w-prose">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="no-print flex flex-wrap items-center gap-gutter-sm shrink-0">
          {actions}
        </div>
      )}
    </section>
  );
}
