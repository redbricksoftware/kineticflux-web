import react from '@kineticflux/eslint-config/react';
import { defineConfig, globalIgnores } from 'eslint/config';
import i18nextPlugin from 'eslint-plugin-i18next';

// The shared `react` preset provides: js.recommended + typescript-eslint
// recommended + react-hooks (flat) + react-refresh (vite) + browser globals +
// JSX + the shared no-explicit-any / no-unused-vars rules. Everything below is
// web-LOCAL (import boundaries, the orgId guard, and the i18next sweeps).
export default defineConfig([
  globalIgnores([
    'dist',
    'node_modules',
    'public/mockServiceWorker.js',
    // Generated artifacts (the old config scoped rules to **/*.{ts,tsx} so these
    // were never linted; the shared preset applies globally, so ignore them
    // explicitly). public/manual/** is docs:generate output; the rest are
    // Playwright/coverage report bundles.
    'public/manual',
    'playwright-report',
    'playwright-report-live',
    'test-results',
    'coverage',
  ]),
  ...react,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@kineticflux/shared-dto',
              message:
                'Web must not import from the shared-dto root barrel — it transitively loads NestJS/TypeORM, which crashes in the browser. Use deep paths instead: `import { XENUM } from "@kineticflux/shared-dto/dist/shared/enums"` for enums; `import type { X } from "@kineticflux/shared-dto/dist/<subpath>/<file>"` for types. See docs/superpowers/specs/2026-05-03-web-shared-dto-import-discipline-design.md.',
            },
            {
              name: '@kineticflux/shared-dto/dist/shared/errors/http-error',
              message:
                'KFHttpError imports NestJS — use IKFError or ConnectorError types instead.',
            },
            {
              name: '@kineticflux/runner',
              message:
                'runner is server-only — its CJS graph pulls NestJS/TypeORM/pino transitively and crashes the browser. Duplicate the small pure engine fn inline in web instead.',
            },
          ],
          patterns: [
            {
              group: ['@kineticflux/runner', '@kineticflux/runner/*'],
              message:
                'runner is server-only — its CJS graph pulls NestJS/TypeORM/pino transitively and crashes the browser. Duplicate the small pure engine fn inline in web instead.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.property.name='find'][callee.object.property.name='userPermissions']",
          message:
            'Do not read primary orgId from JWT userPermissions directly — it ignores active impersonation sessions and produces cross-org 403s. Use `useActiveOrgId()` from `@/auth/useActiveOrgId` instead. See bug #40 + spec docs/superpowers/specs/2026-05-18-platform-admin-v2a-impersonation-and-audit-deep-reads-design.md.',
        },
      ],
    },
  },
  {
    // useActiveOrgId is the one place allowed to read userPermissions for orgId
    // — it consults the impersonation session first and falls back to the JWT.
    files: ['src/auth/useActiveOrgId.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
  {
    // shadcn-style ui primitives re-export Radix non-component values alongside
    // React components — the react-refresh rule false-positives on these.
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
  {
    // §7.5 i18n sweep complete: all non-canvas pages, shared components, and
    // modals are fully swept. Promote from warn to error so regressions fail CI.
    // Test files are excluded. Canvas paths are handled separately below.
    files: [
      'src/pages/**/*.tsx',
      'src/components/**/*.tsx',
      'src/modals/**/*.tsx',
    ],
    ignores: [
      '**/*.test.tsx',
      '**/*.spec.tsx',
      '**/__tests__/**',
      // Canvas subtrees are covered by the error-level block below.
      'src/pages/FlowsCanvasPage/**',
    ],
    plugins: { i18next: i18nextPlugin },
    rules: {
      'i18next/no-literal-string': ['error', { markupOnly: true }],
    },
  },
  {
    // Phase 4 (canvas): canvas surfaces are fully swept — enforce as error so
    // regressions fail CI immediately. Covers the xyflow editor, palette,
    // toolbar, node modals, and connector-instance forms.
    files: [
      'src/canvas/**/*.tsx',
      'src/pages/FlowsCanvasPage/**/*.tsx',
    ],
    ignores: ['**/*.test.tsx', '**/*.spec.tsx', '**/__tests__/**'],
    plugins: { i18next: i18nextPlugin },
    rules: {
      'i18next/no-literal-string': ['error', { markupOnly: true }],
    },
  },
  {
    // Extend the no-naked-strings sweep to the non-page layers that still emit
    // user-facing copy: store-driven toasts/labels, hooks that render JSX or
    // raise confirm() prompts, and api-layer error surfacing. `markupOnly: true`
    // keeps this signal-only — it flags JSX text (and JSX-rendering hooks)
    // without drowning in the legitimate non-UI literals these layers are full
    // of (query keys, axios paths, Redis/stream key constants, enum strings).
    // The unsaved-changes guard prompts were the motivating regression; those
    // are now routed through i18n in the hook source itself.
    files: [
      'src/stores/**/*.{ts,tsx}',
      'src/hooks/**/*.{ts,tsx}',
      'src/api/**/*.{ts,tsx}',
    ],
    ignores: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}', '**/__tests__/**'],
    plugins: { i18next: i18nextPlugin },
    rules: {
      'i18next/no-literal-string': ['error', { markupOnly: true }],
    },
  },
]);
