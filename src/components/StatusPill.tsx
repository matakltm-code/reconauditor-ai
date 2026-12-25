import type { ReactNode } from 'react';
import type {
  BatchStatus,
  ExceptionCategory,
  LogSeverity,
  ResolutionStatus,
} from '../types';

export type PillTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Record<PillTone, string> = {
  success:
    'bg-status-success-container text-on-status-success-container border-light-outline-variant',
  warning:
    'bg-status-warning-container text-on-status-warning-container border-light-outline-variant',
  danger:
    'bg-status-danger-container text-on-status-danger-container border-light-outline-variant',
  info:
    'bg-status-info-container text-on-status-info-container border-light-outline-variant',
  neutral:
    'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant',
};

export function StatusPill({
  tone,
  children,
  bordered = false,
  className = '',
}: {
  tone: PillTone;
  children: ReactNode;
  bordered?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm whitespace-nowrap shrink-0 ${
        bordered ? 'border px-gutter-md' : ''
      } ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function BatchStatusPill({ status }: { status: BatchStatus }) {
  if (status === 'completed') {
    return (
      <StatusPill tone="success" bordered>
        Completed
      </StatusPill>
    );
  }
  if (status === 'review') {
    return (
      <StatusPill tone="warning" bordered>
        Review Required
      </StatusPill>
    );
  }
  return (
    <StatusPill tone="info" bordered>
      In Progress
    </StatusPill>
  );
}

export function ExceptionCategoryPill({
  category,
  compact = false,
}: {
  category: ExceptionCategory;
  compact?: boolean;
}) {
  switch (category) {
    case 'unmatched_deposit':
      return <StatusPill tone="danger">Unmatched Deposit</StatusPill>;
    case 'fee_mismatch':
      return (
        <StatusPill tone="warning">
          {compact ? 'Fee Anomaly' : 'Fee Mismatch'}
        </StatusPill>
      );
    case 'partial_refund':
      return <StatusPill tone="info">Partial Refund</StatusPill>;
    case 'duplicate':
      return (
        <StatusPill tone="danger">
          {compact ? 'Duplicate Cluster' : 'Duplicate'}
        </StatusPill>
      );
    case 'pending_bank_batch':
      return <StatusPill tone="info">Pending Bank Batch</StatusPill>;
  }
}

export function ResolutionStatusPill({
  status,
}: {
  status: ResolutionStatus;
}) {
  if (status === 'matched') {
    return (
      <StatusPill tone="success" bordered>
        Matched
      </StatusPill>
    );
  }
  if (status === 'fee_written_off') {
    return (
      <StatusPill tone="warning" bordered>
        Fee Written Off
      </StatusPill>
    );
  }
  if (status === 'flagged') {
    return (
      <StatusPill tone="danger" bordered>
        Flagged for Finance
      </StatusPill>
    );
  }
  return null;
}

export function LogSeverityPill({ severity }: { severity: LogSeverity }) {
  if (severity === 'info') {
    return <StatusPill tone="success">Info</StatusPill>;
  }
  if (severity === 'warning') {
    return <StatusPill tone="warning">Warning</StatusPill>;
  }
  return <StatusPill tone="info">BYOK</StatusPill>;
}
