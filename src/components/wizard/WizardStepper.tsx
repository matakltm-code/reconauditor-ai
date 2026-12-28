interface WizardStepperProps {
  activeStep: 1 | 2 | 3;
  onSelectStep: (step: 1 | 2 | 3) => void;
  loadedCount: number;
  mappedCount: number;
  totalMappings: number;
  step1Complete: boolean;
  step2Unlocked: boolean;
  step2Complete: boolean;
  step3Unlocked: boolean;
  hasCoreFields: boolean;
  missingCoreFields: string[];
  missingStep2Hint: string;
}

export function WizardStepper({
  activeStep,
  onSelectStep,
  loadedCount,
  mappedCount,
  totalMappings,
  step1Complete,
  step2Unlocked,
  step2Complete,
  step3Unlocked,
  hasCoreFields,
  missingCoreFields,
  missingStep2Hint,
}: WizardStepperProps) {
  const steps = [
    {
      num: 1 as const,
      label: 'Upload 3 Sources',
      done: step1Complete,
      locked: false,
      meta: step1Complete ? '3 / 3 loaded' : `${loadedCount} / 3 loaded`,
    },
    {
      num: 2 as const,
      label: 'Column & Schema Mapping',
      done: step2Complete,
      locked: !step2Unlocked,
      meta: !step2Unlocked
        ? 'Locked · needs 3 files'
        : hasCoreFields
        ? `${mappedCount} / ${totalMappings} mapped`
        : `Missing ${missingCoreFields.length} core`,
    },
    {
      num: 3 as const,
      label: 'Rules & Run Audit',
      done: false,
      locked: !step3Unlocked,
      meta: !step1Complete
        ? 'Locked · needs 3 files'
        : !hasCoreFields
        ? 'Locked · map core fields'
        : 'Ready to execute',
    },
  ];

  return (
    <nav
      aria-label="Audit wizard steps"
      className="bg-light-surface border border-light-outline-variant rounded-lg p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md"
    >
      <ol className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm sm:gap-gutter-md">
        {steps.map((step) => {
          const isActive = activeStep === step.num && !step.locked;
          const isDone = step.done;
          return (
            <li key={step.num}>
              <button
                type="button"
                disabled={step.locked}
                onClick={() => {
                  if (!step.locked) onSelectStep(step.num);
                }}
                aria-disabled={step.locked}
                className={`w-full flex items-center gap-gutter-md p-gutter-sm rounded border transition-colors duration-120 ease-out text-left ${
                  step.locked
                    ? 'bg-light-surface-container-low/60 border-light-outline-variant/80 opacity-65 cursor-not-allowed'
                    : isActive
                    ? 'bg-light-primary-container border-light-primary/40'
                    : isDone
                    ? 'bg-status-success-container/60 border-status-success/30 hover:bg-status-success-container'
                    : 'bg-light-surface-container-low border-light-outline-variant hover:bg-light-surface-container'
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center w-7 h-7 rounded-full font-label text-label-md shrink-0 ${
                    step.locked
                      ? 'bg-light-surface-container text-light-on-surface-variant'
                      : isDone
                      ? 'bg-status-success text-on-status-success'
                      : isActive
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-high text-light-on-surface-variant'
                  }`}
                >
                  {step.locked ? (
                    <span
                      className="material-symbols-outlined text-[15px]"
                      aria-hidden="true"
                    >
                      lock
                    </span>
                  ) : isDone ? (
                    <span
                      className="material-symbols-outlined text-[16px]"
                      aria-hidden="true"
                    >
                      check
                    </span>
                  ) : (
                    step.num
                  )}
                </span>
                <div className="flex flex-col min-w-0">
                  <span
                    className={`font-label text-label-sm tabular-nums ${
                      step.locked
                        ? 'text-light-on-surface-variant'
                        : isDone
                        ? 'text-on-status-success-container'
                        : isActive
                        ? 'text-light-on-primary-container'
                        : 'text-light-on-surface-variant'
                    }`}
                  >
                    Step {step.num} · {step.meta}
                  </span>
                  <span
                    className={`font-title text-title-md truncate ${
                      step.locked
                        ? 'text-light-on-surface-variant'
                        : isActive
                        ? 'text-light-on-primary-container'
                        : 'text-light-on-surface'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Inline Prerequisite Checklist */}
      <div
        aria-live="polite"
        className="pt-gutter-sm border-t border-light-outline-variant flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-gutter-sm sm:gap-gutter-lg text-[12px] font-body"
      >
        <span
          className={`inline-flex items-center gap-1.5 ${
            step1Complete
              ? 'text-on-status-success-container'
              : 'text-light-on-surface-variant'
          }`}
        >
          <span
            className="material-symbols-outlined text-[15px] shrink-0"
            aria-hidden="true"
          >
            {step1Complete ? 'check_circle' : 'radio_button_unchecked'}
          </span>
          <span>
            {step1Complete ? 'All 3 source files uploaded' : missingStep2Hint}
          </span>
        </span>

        <span
          className={`inline-flex items-center gap-1.5 ${
            step2Complete
              ? 'text-on-status-success-container'
              : 'text-light-on-surface-variant'
          }`}
        >
          <span
            className="material-symbols-outlined text-[15px] shrink-0"
            aria-hidden="true"
          >
            {step2Complete
              ? 'check_circle'
              : step2Unlocked
              ? 'radio_button_unchecked'
              : 'lock'}
          </span>
          <span>
            {step2Complete
              ? 'Required columns mapped (ID, Amount, Date)'
              : step2Unlocked
              ? `Map ${missingCoreFields.join(', ')} to unlock run`
              : 'Core mapping unlocks after 3 files'}
          </span>
        </span>

        <span
          className={`inline-flex items-center gap-1.5 ${
            step3Unlocked
              ? 'text-light-primary font-label'
              : 'text-light-on-surface-variant'
          }`}
        >
          <span
            className="material-symbols-outlined text-[15px] shrink-0"
            aria-hidden="true"
          >
            {step3Unlocked ? 'play_circle' : 'lock'}
          </span>
          <span>
            {step3Unlocked
              ? 'Ready to run 3-way audit'
              : 'Run button unlocks after Step 2'}
          </span>
        </span>
      </div>
    </nav>
  );
}
