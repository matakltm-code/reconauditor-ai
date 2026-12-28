import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchRulesForm } from '../../src/components/wizard/MatchRulesForm';
import { SchemaMappingTable } from '../../src/components/wizard/SchemaMappingTable';
import { TextPreviewModal } from '../../src/components/wizard/TextPreviewModal';
import { WizardStepper } from '../../src/components/wizard/WizardStepper';
import type { ColumnMapping, MatchRules } from '../../src/types';

afterEach(() => {
  cleanup();
});

const SAMPLE_MAPPINGS: ColumnMapping[] = [
  {
    id: 'm1',
    source: 'ledger',
    rawHeader: 'txn_id',
    canonicalField: 'transaction_id',
    confidence: 98,
    sampleValue: 'TXN-1001',
    overridden: false,
  },
  {
    id: 'm2',
    source: 'processor',
    rawHeader: 'gross_amt',
    canonicalField: 'gross_amount',
    confidence: 82,
    sampleValue: '250.00',
    overridden: false,
  },
];

const DEFAULT_RULES: MatchRules = {
  primaryKeyStrategy: 'exact_id',
  amountTolerance: 0.05,
  dateWindowDays: 2,
  feeVariancePct: 0.25,
};

describe('WizardStepper', () => {
  it('locks steps 2 and 3 when sources are missing and calls onSelectStep when unlocked', () => {
    const onSelectStep = vi.fn();
    const { rerender } = render(
      <WizardStepper
        activeStep={1}
        onSelectStep={onSelectStep}
        loadedCount={1}
        mappedCount={0}
        totalMappings={0}
        step1Complete={false}
        step2Unlocked={false}
        step2Complete={false}
        step3Unlocked={false}
        hasCoreFields={false}
        missingCoreFields={['Transaction ID']}
        missingStep2Hint="Upload Processor, Bank to unlock mapping."
      />
    );

    const step2Btn = screen.getByRole('button', { name: /Column & Schema Mapping/i });
    const step3Btn = screen.getByRole('button', { name: /Rules & Run Audit/i });
    expect(step2Btn.hasAttribute('disabled')).toBe(true);
    expect(step3Btn.hasAttribute('disabled')).toBe(true);

    rerender(
      <WizardStepper
        activeStep={2}
        onSelectStep={onSelectStep}
        loadedCount={3}
        mappedCount={2}
        totalMappings={2}
        step1Complete={true}
        step2Unlocked={true}
        step2Complete={true}
        step3Unlocked={true}
        hasCoreFields={true}
        missingCoreFields={[]}
        missingStep2Hint=""
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Rules & Run Audit/i }));
    expect(onSelectStep).toHaveBeenCalledWith(3);
  });
});

describe('SchemaMappingTable', () => {
  it('renders locked empty state, toggles groups, overrides mapping, and triggers normalize', () => {
    const onToggleGroup = vi.fn();
    const onToggleAllGroups = vi.fn();
    const onAiNormalize = vi.fn();
    const onOverrideMapping = vi.fn();
    const onContinueToRules = vi.fn();

    const { rerender } = render(
      <SchemaMappingTable
        step2Unlocked={false}
        step2Complete={false}
        missingStep2Hint="Upload remaining sources."
        missingCoreFields={['Transaction ID']}
        mappingNotice=""
        displayedMappings={[]}
        totalMappings={0}
        mappedCount={0}
        aiBusy={false}
        demoMode={false}
        hasApiKey={false}
        expandedGroups={{ ledger: true, processor: false, bank: false }}
        allGroupsExpanded={false}
        onToggleGroup={onToggleGroup}
        onToggleAllGroups={onToggleAllGroups}
        onAiNormalize={onAiNormalize}
        onOverrideMapping={onOverrideMapping}
        onContinueToRules={onContinueToRules}
      />
    );

    expect(screen.getByText('Step 2 Locked')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Re-run Heuristic Map/i }).hasAttribute('disabled')).toBe(true);

    rerender(
      <SchemaMappingTable
        step2Unlocked={true}
        step2Complete={true}
        missingStep2Hint=""
        missingCoreFields={[]}
        mappingNotice=""
        displayedMappings={SAMPLE_MAPPINGS}
        totalMappings={2}
        mappedCount={2}
        aiBusy={false}
        demoMode={false}
        hasApiKey={true}
        expandedGroups={{ ledger: true, processor: false, bank: false }}
        allGroupsExpanded={false}
        onToggleGroup={onToggleGroup}
        onToggleAllGroups={onToggleAllGroups}
        onAiNormalize={onAiNormalize}
        onOverrideMapping={onOverrideMapping}
        onContinueToRules={onContinueToRules}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Expand All/i }));
    expect(onToggleAllGroups).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Normalize with Gemini/i }));
    expect(onAiNormalize).toHaveBeenCalledTimes(1);

    const selects = screen.getAllByLabelText('Canonical field for txn_id');
    expect(selects.length).toBeGreaterThan(0);
    fireEvent.change(selects[0] as HTMLElement, { target: { value: 'batch_id' } });
    expect(onOverrideMapping).toHaveBeenCalledWith('m1', 'batch_id');

    fireEvent.click(screen.getByRole('button', { name: /Continue to Match Rules/i }));
    expect(onContinueToRules).toHaveBeenCalledTimes(1);
  });
});

describe('MatchRulesForm', () => {
  it('supports autofill, undo, rule clamping, and run audit button gating', () => {
    const onAutofill = vi.fn();
    const onUndoAutofill = vi.fn();
    const onRunAudit = vi.fn();
    let currentRules: MatchRules = { ...DEFAULT_RULES };
    const onChangeRules = vi.fn((updater: (prev: MatchRules) => MatchRules) => {
      currentRules = updater(currentRules);
    });

    const { rerender } = render(
      <MatchRulesForm
        step3Unlocked={false}
        missingStep3Hint="Map core columns first."
        currency="USD"
        byokReady={false}
        demoMode={false}
        batchId="Q4-2026-W52"
        batchTitle="Weekly Close"
        auditNotes=""
        rules={currentRules}
        autofillBusy={null}
        autofillUndo={{}}
        running={false}
        ledgerRowCount={10}
        processorRowCount={12}
        bankRowCount={9}
        onChangeBatchId={vi.fn()}
        onChangeBatchTitle={vi.fn()}
        onChangeAuditNotes={vi.fn()}
        onChangeRules={onChangeRules}
        onAutofill={onAutofill}
        onUndoAutofill={onUndoAutofill}
        onRunAudit={onRunAudit}
      />
    );

    expect(screen.getByRole('button', { name: /Run 3-Way Audit/i }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Autofill Batch ID' }).hasAttribute('disabled')).toBe(true);

    rerender(
      <MatchRulesForm
        step3Unlocked={true}
        missingStep3Hint=""
        currency="USD"
        byokReady={true}
        demoMode={false}
        batchId="Q4-2026-W52"
        batchTitle="Weekly Close"
        auditNotes="Auto drafted"
        rules={currentRules}
        autofillBusy={null}
        autofillUndo={{ batchId: 'OLD-ID' }}
        running={false}
        ledgerRowCount={10}
        processorRowCount={12}
        bankRowCount={9}
        onChangeBatchId={vi.fn()}
        onChangeBatchTitle={vi.fn()}
        onChangeAuditNotes={vi.fn()}
        onChangeRules={onChangeRules}
        onAutofill={onAutofill}
        onUndoAutofill={onUndoAutofill}
        onRunAudit={onRunAudit}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Autofill Batch ID' }));
    expect(onAutofill).toHaveBeenCalledWith('batchId');

    fireEvent.click(screen.getByTitle('Revert Batch ID to previous value'));
    expect(onUndoAutofill).toHaveBeenCalledWith('batchId');

    fireEvent.change(screen.getByLabelText(/Fee Variance Threshold/i), {
      target: { value: '99' },
    });
    expect(currentRules.feeVariancePct).toBe(25);

    fireEvent.change(screen.getByLabelText(/Settlement Date Window/i), {
      target: { value: '30' },
    });
    expect(currentRules.dateWindowDays).toBe(14);

    fireEvent.click(screen.getByRole('button', { name: /Run 3-Way Audit/i }));
    expect(onRunAudit).toHaveBeenCalledTimes(1);
  });
});

describe('TextPreviewModal', () => {
  it('renders extracted snippet lines and handles Use Sample Source and Close', () => {
    const onClose = vi.fn();
    const onUseSampleForSlot = vi.fn();

    render(
      <TextPreviewModal
        preview={{
          source: 'bank',
          fileName: 'statement.pdf',
          format: 'PDF',
          message: 'Manual preview fallback.',
          lines: ['Line 1: Deposit 250.00', 'Line 2: Fee 5.00'],
        }}
        onClose={onClose}
        onUseSampleForSlot={onUseSampleForSlot}
      />
    );

    expect(screen.getByText('statement.pdf (PDF)')).toBeTruthy();
    expect(screen.getByText(/Line 1: Deposit 250.00/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Use Sample Source' }));
    expect(onUseSampleForSlot).toHaveBeenCalledWith('bank');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
