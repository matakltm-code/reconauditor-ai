import type { ChangeEvent, DragEvent } from 'react';
import type { CsvDataset, ReconciliationSource } from '../../types';
import { ACCEPTED_FILE_INPUT_TYPES } from '../../lib/fileParsers';
import { downloadCsv, formatFileSize } from '../../lib/formatters';
import {
  SOURCE_LABELS,
  renderSlotStatusPill,
  type SlotFeedback,
} from './wizardHelpers';

export interface SourceDropzoneConfig {
  source: ReconciliationSource;
  title: string;
  subtitle: string;
  icon: string;
  iconColor: string;
}

export interface PreviewModalPayload {
  source: ReconciliationSource;
  fileName: string;
  format: string;
  message: string;
  lines: string[];
}

interface SourceDropzoneCardProps {
  config: SourceDropzoneConfig;
  dataset: CsvDataset | null;
  feedback: SlotFeedback;
  isDragActive: boolean;
  isCollapsed: boolean;
  byokReady: boolean;
  onSetCollapsed: (collapsed: boolean) => void;
  onDragEnter: () => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLLabelElement>) => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSheetChange: (sheetName: string) => void;
  onUseSample: () => void;
  onOpenPreview: (payload: PreviewModalPayload) => void;
  onDismissFeedback: () => void;
  onNotify: (tone: 'success' | 'info' | 'warning' | 'danger', text: string) => void;
}

export function SourceDropzoneCard({
  config,
  dataset: ds,
  feedback: fb,
  isDragActive,
  isCollapsed,
  byokReady,
  onSetCollapsed,
  onDragEnter,
  onDragLeave,
  onDrop,
  onFileChange,
  onSheetChange,
  onUseSample,
  onOpenPreview,
  onDismissFeedback,
  onNotify,
}: SourceDropzoneCardProps) {
  const sheetNames = ds?.meta?.sheetNames ?? [];
  const hasMultiSheets = sheetNames.length > 1;
  const formatTag = ds?.meta?.format ?? (ds ? 'CSV' : undefined);
  const pageCount = ds?.meta?.pageCount ?? fb.pageCount;
  const hasIssue = fb.status === 'needs_review' || fb.status === 'error';
  const isCompact = Boolean(ds) && !fb.busy && !hasIssue && isCollapsed;

  const handleDownloadCsv = (activeDs: CsvDataset) => {
    const csvName = activeDs.fileName.replace(/\.[^.]+$/, '') + '.csv';
    downloadCsv(
      csvName,
      activeDs.headers,
      activeDs.rows.map((r) => activeDs.headers.map((h) => r[h] ?? ''))
    );
    onNotify('info', `Downloaded normalized ${csvName}`);
  };

  if (isCompact && ds) {
    return (
      <article className="bg-light-surface border border-status-success/35 rounded-lg p-gutter-md flex flex-col justify-between gap-gutter-sm">
        <div className="flex items-start justify-between gap-gutter-sm">
          <div className="min-w-0">
            <span className="font-title text-title-md text-light-on-surface leading-snug block truncate">
              {config.title}
            </span>
            <span className="font-mono text-[11px] text-light-on-surface-variant break-all block mt-0.5">
              {ds.fileName}
            </span>
          </div>
          {renderSlotStatusPill(ds, fb)}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-xs text-[12px] font-body text-light-on-surface-variant tabular-nums">
          <span>
            {ds.rows.length.toLocaleString()}{' '}
            {ds.rows.length === 1 ? 'row' : 'rows'} ·{' '}
            {formatFileSize(ds.sizeBytes)}
            {formatTag ? ` · ${formatTag}` : ''}
            {ds.meta?.activeSheet ? ` · ${ds.meta.activeSheet}` : ''}
          </span>
        </div>

        <div className="flex items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/70">
          <button
            type="button"
            onClick={() => onSetCollapsed(false)}
            className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline"
          >
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              swap_horiz
            </span>
            <span>Change / Expand</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadCsv(ds)}
            className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant hover:text-light-primary"
          >
            <span
              className="material-symbols-outlined text-[15px]"
              aria-hidden="true"
            >
              download
            </span>
            <span>CSV</span>
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className="h-full bg-light-surface border border-light-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl flex flex-col justify-between gap-gutter-md">
      <div className="flex flex-col gap-gutter-xs">
        <div className="flex items-start justify-between gap-gutter-sm">
          <span className="font-title text-title-md text-light-on-surface leading-snug">
            {config.title}
          </span>
          <div className="flex items-center gap-gutter-xs shrink-0">
            {renderSlotStatusPill(ds, fb)}
            {ds && !fb.busy && !hasIssue && (
              <button
                type="button"
                onClick={() => onSetCollapsed(true)}
                aria-label={`Collapse ${config.title}`}
                className="inline-flex items-center justify-center w-6 h-6 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container"
              >
                <span
                  className="material-symbols-outlined text-[16px]"
                  aria-hidden="true"
                >
                  unfold_less
                </span>
              </button>
            )}
          </div>
        </div>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          {config.subtitle}
        </p>
      </div>

      <label
        onDragOver={(e) => {
          e.preventDefault();
          onDragEnter();
        }}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={`border border-dashed rounded p-gutter-lg flex flex-col items-center justify-center text-center gap-gutter-xs cursor-pointer transition-colors duration-120 ease-out ${
          isDragActive
            ? 'border-light-primary bg-light-primary-container'
            : fb.busy
            ? 'border-light-primary/60 bg-light-primary-container/30'
            : 'border-light-outline-variant bg-light-surface-container-low hover:border-light-primary'
        }`}
      >
        <span
          className={`material-symbols-outlined text-headline-md ${
            fb.busy ? 'text-light-primary animate-pulse' : config.iconColor
          }`}
          aria-hidden="true"
        >
          {fb.busy ? 'hourglass_top' : config.icon}
        </span>
        <span className="font-mono text-mono-sm text-light-on-surface break-all">
          {fb.busy
            ? `Reading ${fb.fileName ?? 'file'}…`
            : ds
            ? ds.fileName
            : 'Drop file or click to browse'}
        </span>
        <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
          {ds
            ? `${ds.rows.length.toLocaleString()} ${
                ds.rows.length === 1 ? 'row' : 'rows'
              } · ${formatFileSize(ds.sizeBytes)}${
                formatTag ? ` · ${formatTag}` : ''
              }${
                pageCount
                  ? ` · ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`
                  : ''
              }`
            : byokReady
            ? 'Max 15 MB · AI OCR enabled'
            : 'Max 15 MB · Local parsing'}
        </span>
        <input
          type="file"
          accept={ACCEPTED_FILE_INPUT_TYPES}
          disabled={fb.busy}
          onChange={onFileChange}
          className="sr-only"
        />
      </label>

      {/* Multi-Sheet Picker for Excel Workbooks */}
      {hasMultiSheets && ds && (
        <label className="flex flex-col gap-gutter-xs p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface flex items-center gap-1">
            <span
              className="material-symbols-outlined text-[15px] text-light-primary"
              aria-hidden="true"
            >
              table_chart
            </span>
            <span>Worksheet ({sheetNames.length} sheets detected)</span>
          </span>
          <select
            aria-label={`Select worksheet for ${SOURCE_LABELS[config.source]}`}
            value={ds.meta?.activeSheet ?? sheetNames[0]}
            onChange={(e) => onSheetChange(e.target.value)}
            className="w-full rounded-sm border border-light-outline-variant bg-light-surface px-gutter-sm py-1 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
          >
            {sheetNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Non-blocking Notice for needs_review or error */}
      {hasIssue && fb.message && (
        <div
          role="status"
          className={`rounded p-gutter-sm border flex flex-col gap-gutter-xs text-[12px] leading-snug ${
            fb.status === 'error'
              ? 'bg-status-danger-container border-light-outline-variant text-on-status-danger-container'
              : 'bg-status-warning-container border-light-outline-variant text-on-status-warning-container'
          }`}
        >
          <p className="font-body text-pretty">
            {fb.fileName ? `${fb.fileName}: ` : ''}
            {fb.message}
          </p>
          <div className="flex flex-wrap items-center gap-gutter-sm pt-0.5">
            <button
              type="button"
              onClick={onUseSample}
              className="font-label text-label-sm underline hover:opacity-80"
            >
              Use Sample Source
            </button>
            {fb.previewLines && fb.previewLines.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  onOpenPreview({
                    source: config.source,
                    fileName: fb.fileName ?? 'Document',
                    format: fb.format ?? 'FILE',
                    message: fb.message ?? '',
                    lines: fb.previewLines ?? [],
                  })
                }
                className="font-label text-label-sm underline hover:opacity-80"
              >
                Preview Text
              </button>
            )}
            <button
              type="button"
              onClick={onDismissFeedback}
              className="font-label text-label-sm opacity-80 hover:opacity-100 ml-auto"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Footer metadata / Download normalized CSV */}
      <div className="flex items-center justify-between gap-gutter-sm min-h-[20px]">
        {ds?.meta?.activeSheet && !hasMultiSheets ? (
          <span className="font-mono text-[11px] text-light-on-surface-variant truncate">
            Sheet: {ds.meta.activeSheet}
          </span>
        ) : ds?.meta?.parserMode === 'gemini_multimodal' ||
          ds?.meta?.parserMode === 'gemini_text' ? (
          <span className="font-mono text-[11px] text-light-primary truncate">
            Extracted via BYOK Gemini
          </span>
        ) : (
          <span />
        )}
        {ds && (
          <button
            type="button"
            onClick={() => handleDownloadCsv(ds)}
            className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-light-primary hover:underline shrink-0"
          >
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              download
            </span>
            <span>Export CSV</span>
          </button>
        )}
      </div>
    </article>
  );
}
