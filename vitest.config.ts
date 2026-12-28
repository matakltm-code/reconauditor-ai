import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.spec.ts', 'tests/components/**/*.spec.tsx'],
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: [
        'src/lib/batchHistory.ts',
        'src/lib/fileParsers.ts',
        'src/lib/formatters.ts',
        'src/lib/geminiClient.ts',
        'src/lib/reconciliation.ts',
        'src/lib/sampleData.ts',
        'src/lib/storage.ts',
        'src/components/wizard/WizardStepper.tsx',
        'src/components/wizard/SchemaMappingTable.tsx',
        'src/components/wizard/MatchRulesForm.tsx',
        'src/components/wizard/TextPreviewModal.tsx',
      ],
      thresholds: {
        lines: 100,
        functions: 100,
        statements: 98,
        branches: 93,
        'src/lib/formatters.ts': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/lib/storage.ts': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/lib/sampleData.ts': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/components/wizard/WizardStepper.tsx': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/components/wizard/SchemaMappingTable.tsx': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/components/wizard/MatchRulesForm.tsx': { lines: 100, branches: 100, functions: 100, statements: 100 },
        'src/components/wizard/TextPreviewModal.tsx': { lines: 100, branches: 100, functions: 100, statements: 100 },
      },
    },
  },
});
