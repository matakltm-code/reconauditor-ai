import type { HTMLAttributes, ReactNode } from 'react';

export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-gutter-md',
  md: 'p-gutter-lg',
  lg: 'p-gutter-lg sm:p-gutter-xl',
};

export interface CardProps extends HTMLAttributes<HTMLElement> {
  padding?: CardPadding;
  as?: 'section' | 'article' | 'div' | 'aside';
  children: ReactNode;
}

export function Card({
  padding = 'lg',
  as = 'section',
  className = '',
  children,
  ...rest
}: CardProps) {
  const Tag = as;
  return (
    <Tag
      className={`bg-light-surface border border-light-outline-variant rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}
