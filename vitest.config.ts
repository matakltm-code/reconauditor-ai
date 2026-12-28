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
        'src/lib/storage.ts',
        'src/lib/formatters.ts',
        'src/components/wizard/WizardStepper.tsx',
        'src/components/wizard/SchemaMappingTable.tsx',
        'src/components/wizard/MatchRulesForm.tsx',
        'src/components/wizard/TextPreviewModal.tsx',
      ],
      thresholds: {
        // Ratcheted baseline for currently scoped suites; expand include/targets toward 100% full-src coverage.
        lines: 90,
        branches: 80,
        functions: 80,
        statements: 90,
      },
    },
  },
});
