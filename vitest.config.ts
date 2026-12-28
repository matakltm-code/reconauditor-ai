// Scaffold config: requires installing `vitest`, `@vitest/coverage-v8`, and `jsdom`
// before running `npx vitest run --coverage`. Current unit tests run via `npm test`
// (`node --test --import tsx tests/*.test.ts`).
export default {
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/types.ts'],
      thresholds: {
        lines: 100,
        branches: 100,
        functions: 100,
        statements: 100,
      },
    },
  },
};
