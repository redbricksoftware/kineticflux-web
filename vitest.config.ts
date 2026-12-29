import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Vitest config kept separate from vite.config.ts because Vitest bundles its
// own (older) Vite whose Plugin types are incompatible with our installed
// Vite 8. Vitest reads the project's plugins from vite.config.ts at runtime;
// we only need to declare test-specific config here. Plugins are NOT repeated
// — vitest auto-loads them. (Applies to the pinned vitest 4.x.)
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // WEB-PERF-002: 'i18next' ships a module-level singleton. By default
    // Vitest externalizes node_modules deps (native Node require, cached for
    // the life of the worker), so vi.resetModules() cannot give a test a
    // genuinely fresh, uninitialized i18next instance — inlining forces Vite
    // to process it, making it subject to Vitest's normal per-file module
    // isolation. Required by src/i18n/__tests__/documentLang.test.ts, which
    // exercises initI18n()'s uninitialized-singleton contract.
    // eval-svc-ui registers its texts on that same singleton, so it has to get
    // the same copy (src/app/providers.test.tsx renders its provider).
    server: { deps: { inline: ['i18next', '@redbricksoftware/eval-svc-ui'] } },
    css: true,
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        // Test infrastructure, type-only modules, generated/config, and the
        // dev-only component gallery are not meaningful coverage targets.
        'src/**/*.test.{ts,tsx}',
        'src/**/*.spec.{ts,tsx}',
        'src/**/__tests__/**',
        'src/test/**',
        'src/i18n/testUtils.ts',
        'src/**/*.d.ts',
        'src/main.tsx',
        'src/vite-env.d.ts',
        'src/pages/dev/**',
      ],
      // Thresholds are pinned a few points BELOW the current measured coverage
      // so CI doesn't flake; ratchet up as coverage grows.
      //   2026-06-02 (Wave 0):   stmts 61.04 / branch 55.99 / func 53.93 / lines 62.81 → 55/50/48/56
      //   2026-06-03 (Wave 5.1): stmts 62.76 / branch 57.76 / func 54.81 / lines 64.61 → 60/55/52/62
      thresholds: {
        statements: 60,
        branches: 55,
        functions: 52,
        lines: 62,
      },
    },
  },
});
