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
  {
    id: 'm3',
    source: 'bank',
    rawHeader: 'notes_col',
    canonicalField: 'ignore',
    confidence: 65,
    sampleValue: '',
    overridden: true,
  },
];

const DEFAULT_RULES: MatchRules = {
  primaryKeyStrategy: 'exact_id',
  amountTolerance: 0.05,
  dateWindowDays: 2,
  feeVariancePct: 0.25,
};

describe('WizardStepper', () => {
  it('renders locked, missing-core, active, and completed states and handles navigation', () => {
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
    expect(screen.getByText('Core mapping unlocks after 3 files')).toBeTruthy();

    // Unlocked step 2 with missing core fields
    rerender(
      <WizardStepper
        activeStep={2}
        onSelectStep={onSelectStep}
        loadedCount={3}
        mappedCount={1}
        totalMappings={3}
        step1Complete={true}
        step2Unlocked={true}
        step2Complete={false}
        step3Unlocked={false}
        hasCoreFields={false}
        missingCoreFields={['Amount', 'Date']}
        missingStep2Hint=""
      />
    );
    expect(screen.getByText(/Missing 2 core/i)).toBeTruthy();
    expect(screen.getByText(/Locked · map core fields/i)).toBeTruthy();
    expect(screen.getByText(/Map Amount, Date to unlock run/i)).toBeTruthy();

    // All unlocked and step 2 complete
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

    // Step 1 active but unlocked, step 2 not active not done
    rerender(
      <WizardStepper
        activeStep={1}
        onSelectStep={onSelectStep}
        loadedCount={3}
        mappedCount={2}
        totalMappings={2}
        step1Complete={true}
        step2Unlocked={true}
        step2Complete={false}
        step3Unlocked={true}
        hasCoreFields={true}
        missingCoreFields={[]}
        missingStep2Hint=""
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Column & Schema Mapping/i }));
    expect(onSelectStep).toHaveBeenCalledWith(2);

    // Directly invoke React onClick on disabled button to verify defensive guard inside handler
    rerender(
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
        missingStep2Hint="Need files"
      />
    );
    onSelectStep.mockClear();
    const lockedBtn = screen.getByRole('button', { name: /Column & Schema Mapping/i });
    const reactPropsKey = Object.keys(lockedBtn).find((k) =>
      k.startsWith('__reactProps$')
    );
    if (reactPropsKey) {
      const props = (lockedBtn as unknown as Record<string, { onClick?: () => void }>)[
        reactPropsKey
      ];
      props?.onClick?.();
    }
    expect(onSelectStep).not.toHaveBeenCalled();
  });
});

describe('SchemaMappingTable', () => {
  it('renders locked, empty, busy, demo, expanded, and desktop/mobile interaction states', () => {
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
    expect(
      screen.getByRole('button', { name: /Re-run Heuristic Map/i }).hasAttribute('disabled')
    ).toBe(true);

    // Unlocked with no headers
    rerender(
      <SchemaMappingTable
        step2Unlocked={true}
        step2Complete={false}
        missingStep2Hint=""
        missingCoreFields={['Transaction ID']}
        mappingNotice="Custom mapping notice"
        displayedMappings={[]}
        totalMappings={0}
        mappedCount={0}
        aiBusy={true}
        demoMode={true}
        hasApiKey={false}
        expandedGroups={{ ledger: true, processor: false, bank: false }}
        allGroupsExpanded={true}
        onToggleGroup={onToggleGroup}
        onToggleAllGroups={onToggleAllGroups}
        onAiNormalize={onAiNormalize}
        onOverrideMapping={onOverrideMapping}
        onContinueToRules={onContinueToRules}
      />
    );
    expect(screen.getByText('Custom mapping notice')).toBeTruthy();
    expect(screen.getByText('Normalizing...')).toBeTruthy();
    expect(screen.getByText('No source headers loaded yet')).toBeTruthy();

    // Unlocked with only ledger source so processor/bank groups hit empty return null branch
    rerender(
      <SchemaMappingTable
        step2Unlocked={true}
        step2Complete={false}
        missingStep2Hint=""
        missingCoreFields={['Date']}
        mappingNotice=""
        displayedMappings={SAMPLE_MAPPINGS.slice(0, 1)}
        totalMappings={1}
        mappedCount={1}
        aiBusy={false}
        demoMode={false}
        hasApiKey={true}
        expandedGroups={{ ledger: true, processor: true, bank: true }}
        allGroupsExpanded={true}
        onToggleGroup={onToggleGroup}
        onToggleAllGroups={onToggleAllGroups}
        onAiNormalize={onAiNormalize}
        onOverrideMapping={onOverrideMapping}
        onContinueToRules={onContinueToRules}
      />
    );
    expect(screen.queryByRole('button', { name: /Payment Processor/i })).toBeNull();

    // Unlocked with all 3 sources, mixed confidence/overridden/ignore, and step2 incomplete
    rerender(
      <SchemaMappingTable
        step2Unlocked={true}
        step2Complete={false}
        missingStep2Hint=""
        missingCoreFields={['Date']}
        mappingNotice=""
        displayedMappings={SAMPLE_MAPPINGS}
        totalMappings={3}
        mappedCount={2}
        aiBusy={false}
        demoMode={false}
        hasApiKey={true}
        expandedGroups={{ ledger: true, processor: true, bank: true }}
        allGroupsExpanded={true}
        onToggleGroup={onToggleGroup}
        onToggleAllGroups={onToggleAllGroups}
        onAiNormalize={onAiNormalize}
        onOverrideMapping={onOverrideMapping}
        onContinueToRules={onContinueToRules}
      />
    );

    expect(screen.getByText(/Missing required mapping: Date/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Collapse All/i }));
    expect(onToggleAllGroups).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Internal Ledger/i }));
    expect(onToggleGroup).toHaveBeenCalledWith('ledger');

    fireEvent.click(screen.getByRole('button', { name: /Normalize with Gemini/i }));
    expect(onAiNormalize).toHaveBeenCalledTimes(1);

    // Override both mobile and desktop selects
    const txnSelects = screen.getAllByLabelText('Canonical field for txn_id');
    expect(txnSelects.length).toBe(2);
    fireEvent.change(txnSelects[0] as HTMLElement, { target: { value: 'batch_id' } });
    fireEvent.change(txnSelects[1] as HTMLElement, { target: { value: 'gross_amount' } });
    expect(onOverrideMapping).toHaveBeenCalledWith('m1', 'batch_id');
    expect(onOverrideMapping).toHaveBeenCalledWith('m1', 'gross_amount');

    // Step 2 complete -> continue button visible
    rerender(
      <SchemaMappingTable
        step2Unlocked={true}
        step2Complete={true}
        missingStep2Hint=""
        missingCoreFields={[]}
        mappingNotice=""
        displayedMappings={SAMPLE_MAPPINGS}
        totalMappings={3}
        mappedCount={2}
        aiBusy={false}
        demoMode={false}
        hasApiKey={true}
        expandedGroups={{ ledger: false, processor: false, bank: false }}
        allGroupsExpanded={false}
        onToggleGroup={onToggleGroup}
        onToggleAllGroups={onToggleAllGroups}
        onAiNormalize={onAiNormalize}
        onOverrideMapping={onOverrideMapping}
        onContinueToRules={onContinueToRules}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Expand All/i }));
    expect(onToggleAllGroups).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /Continue to Match Rules/i }));
    expect(onContinueToRules).toHaveBeenCalledTimes(1);
  });
});

describe('MatchRulesForm', () => {
  it('supports inputs, autofill, undo, rule clamping, demo/busy/running states, and gating', () => {
    const onAutofill = vi.fn();
    const onUndoAutofill = vi.fn();
    const onRunAudit = vi.fn();
    const onChangeBatchId = vi.fn();
    const onChangeBatchTitle = vi.fn();
    const onChangeAuditNotes = vi.fn();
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
        onChangeBatchId={onChangeBatchId}
        onChangeBatchTitle={onChangeBatchTitle}
        onChangeAuditNotes={onChangeAuditNotes}
        onChangeRules={onChangeRules}
        onAutofill={onAutofill}
        onUndoAutofill={onUndoAutofill}
        onRunAudit={onRunAudit}
      />
    );

    expect(
      screen.getByRole('button', { name: /Run 3-Way Audit/i }).hasAttribute('disabled')
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Autofill Batch ID' }).hasAttribute('disabled')
    ).toBe(true);

    // Demo mode state with busy autofill & running
    rerender(
      <MatchRulesForm
        step3Unlocked={true}
        missingStep3Hint=""
        currency="ETB"
        byokReady={false}
        demoMode={true}
        batchId="Q4-2026-ETB"
        batchTitle="Wallet Close"
        auditNotes="Demo note"
        rules={currentRules}
        autofillBusy="batchTitle"
        autofillUndo={{
          batchId: 'OLD-ID',
          batchTitle: 'OLD-TITLE',
          auditNotes: 'OLD-NOTES',
        }}
        running={true}
        ledgerRowCount={10}
        processorRowCount={12}
        bankRowCount={9}
        onChangeBatchId={onChangeBatchId}
        onChangeBatchTitle={onChangeBatchTitle}
        onChangeAuditNotes={onChangeAuditNotes}
        onChangeRules={onChangeRules}
        onAutofill={onAutofill}
        onUndoAutofill={onUndoAutofill}
        onRunAudit={onRunAudit}
      />
    );

    expect(screen.getByText(/Demo Mode active/i)).toBeTruthy();
    expect(screen.getByText('Running Audit...')).toBeTruthy();

    fireEvent.click(screen.getByTitle('Revert Batch ID to previous value'));
    fireEvent.click(screen.getByTitle('Revert Batch Title to previous value'));
    fireEvent.click(screen.getByTitle('Revert Audit Notes to previous value'));
    expect(onUndoAutofill).toHaveBeenCalledWith('batchId');
    expect(onUndoAutofill).toHaveBeenCalledWith('batchTitle');
    expect(onUndoAutofill).toHaveBeenCalledWith('auditNotes');

    // Live BYOK ready state exercising every field & rule input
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
        onChangeBatchId={onChangeBatchId}
        onChangeBatchTitle={onChangeBatchTitle}
        onChangeAuditNotes={onChangeAuditNotes}
        onChangeRules={onChangeRules}
        onAutofill={onAutofill}
        onUndoAutofill={onUndoAutofill}
        onRunAudit={onRunAudit}
      />
    );

    fireEvent.change(screen.getByDisplayValue('Q4-2026-W52'), {
      target: { value: 'NEW-ID' },
    });
    expect(onChangeBatchId).toHaveBeenCalledWith('NEW-ID');

    fireEvent.change(screen.getByDisplayValue('Weekly Close'), {
      target: { value: 'New Title' },
    });
    expect(onChangeBatchTitle).toHaveBeenCalledWith('New Title');

    fireEvent.change(screen.getByDisplayValue('Auto drafted'), {
      target: { value: 'Updated scope' },
    });
    expect(onChangeAuditNotes).toHaveBeenCalledWith('Updated scope');

    fireEvent.click(screen.getByRole('button', { name: 'Autofill Batch ID' }));
    expect(onAutofill).toHaveBeenCalledWith('batchId');

    fireEvent.change(screen.getByLabelText(/Primary Key Strategy/i), {
      target: { value: 'payout_batch' },
    });
    expect(currentRules.primaryKeyStrategy).toBe('payout_batch');

    fireEvent.change(screen.getByLabelText(/Amount Tolerance/i), {
      target: { value: '0.25' },
    });
    expect(currentRules.amountTolerance).toBe(0.25);
    fireEvent.change(screen.getByLabelText(/Amount Tolerance/i), {
      target: { value: '' },
    });
    expect(currentRules.amountTolerance).toBe(0);

    fireEvent.change(screen.getByLabelText(/Fee Variance Threshold/i), {
      target: { value: '99' },
    });
    expect(currentRules.feeVariancePct).toBe(25);
    fireEvent.change(screen.getByLabelText(/Fee Variance Threshold/i), {
      target: { value: '' },
    });
    expect(currentRules.feeVariancePct).toBe(0);

    fireEvent.change(screen.getByLabelText(/Settlement Date Window/i), {
      target: { value: '30' },
    });
    expect(currentRules.dateWindowDays).toBe(14);
    fireEvent.change(screen.getByLabelText(/Settlement Date Window/i), {
      target: { value: '' },
    });
    expect(currentRules.dateWindowDays).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /Run 3-Way Audit/i }));
    expect(onRunAudit).toHaveBeenCalledTimes(1);
  });
});

describe('TextPreviewModal', () => {
  it('renders closed state when preview is null and handles open/sample/close actions', () => {
    const onClose = vi.fn();
    const onUseSampleForSlot = vi.fn();

    const { rerender } = render(
      <TextPreviewModal
        preview={null}
        onClose={onClose}
        onUseSampleForSlot={onUseSampleForSlot}
      />
    );
    expect(screen.queryByRole('button', { name: 'Use Sample Source' })).toBeNull();

    rerender(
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

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
