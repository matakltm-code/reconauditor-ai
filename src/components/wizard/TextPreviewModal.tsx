import type { ReconciliationSource } from '../../types';
import { Button, Modal } from '../ui';
import type { PreviewModalPayload } from './SourceDropzoneCard';

interface TextPreviewModalProps {
  preview: PreviewModalPayload | null;
  onClose: () => void;
  onUseSampleForSlot: (source: ReconciliationSource) => void;
}

export function TextPreviewModal({
  preview,
  onClose,
  onUseSampleForSlot,
}: TextPreviewModalProps) {
  return (
    <Modal
      open={Boolean(preview)}
      onClose={onClose}
      {...(preview
        ? { title: `${preview.fileName} (${preview.format})` }
        : {})}
      titleId="preview-modal-title"
      subtitle={
        preview && (
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {preview.message}
          </span>
        )
      }
      size="2xl"
      bodyClassName="bg-light-surface-container-low"
      footer={
        preview && (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
            <span className="font-body text-[12px] text-light-on-surface-variant">
              Preview snippet stays in browser memory only.
            </span>
            <div className="flex items-center gap-gutter-sm">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onUseSampleForSlot(preview.source);
                  onClose();
                }}
              >
                Use Sample Source
              </Button>
              <Button variant="secondary" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        )
      }
    >
      {preview && (
        <pre className="font-mono text-[12px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
          {preview.lines.join('\n')}
        </pre>
      )}
    </Modal>
  );
}
