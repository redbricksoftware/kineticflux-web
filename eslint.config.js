import react from '@kineticflux/eslint-config/react';
import { defineConfig, globalIgnores } from 'eslint/config';
import i18nextPlugin from 'eslint-plugin-i18next';
import encodeUriPathSegment from './eslint-rules/encode-uri-path-segment.js';

// The shared `react` preset provides: js.recommended + typescript-eslint
// recommended + react-hooks (flat) + react-refresh (vite) + browser globals +
// JSX + the shared no-explicit-any / no-unused-vars rules. Everything below is
// web-LOCAL (import boundaries, the orgId guard, and the i18next sweeps).
export default defineConfig([
  globalIgnores([
    'dist',
    'node_modules',
    '.trail',
    'public/mockServiceWorker.js',
    // Generated artifacts (the old config scoped rules to **/*.{ts,tsx} so these
    // were never linted; the shared preset applies globally, so ignore them
    // explicitly). public/manual/** is docs:generate output; the rest are
    // Playwright/coverage report bundles.
    'public/manual',
    'playwright-report',
    'playwright-report-real',
    'e2e-real-logs',
    'test-results',
    'coverage',
  ]),
  ...react,
  {
    // These run in Node, not in the browser.
    files: ['scripts/**/*.mjs', 'e2e/real/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', Buffer: 'readonly' } },
  },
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
                'Web must not import from the shared-dto root barrel — it transitively loads NestJS/TypeORM, which crashes in the browser. Use the public exports subpaths instead: `import { XENUM } from "@kineticflux/shared-dto/enums/index"` (or `/enums/<name>.enum`) for enums/runtime values; `import type { X } from "@kineticflux/shared-dto/<feature>/<file>"` (e.g. `/runs/flow.entity`, `/components/component.dto`) for types. See docs/superpowers/specs/2026-05-03-web-shared-dto-import-discipline-design.md.',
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
        {
          // react-hook-form: always pass defaultValues so every field starts as a
          // controlled '' instead of undefined. Without it the underlying input
          // is uncontrolled until the first keystroke, and React logs "changing
          // an uncontrolled input to be controlled". The shared TextField wrapper
          // also coerces value, but enforcing defaultValues keeps form state
          // explicit and covers register()-bound and raw fields too.
          selector:
            "CallExpression[callee.name='useForm']:not(:has(Property[key.name='defaultValues']))",
          message:
            'useForm(...) must specify defaultValues so all fields are controlled from the first render (avoids React "changing an uncontrolled input to be controlled" warnings).',
        },
      ],
    },
  },
  {
    // Layering guard (WEB-ARCH-001): the shared layers must never import from
    // feature pages or modals — dependencies flow page → api/lib/canvas, never
    // the reverse. The api↔FlowsCanvasPage module cycle this rule prevents made
    // the "shared" data hooks unusable outside the canvas tree and blocked
    // clean code-splitting.
    //
    // NOTE: this block's `no-restricted-imports` REPLACES the global block's
    // for these files (flat-config last-match-wins per rule), so the shared-dto
    // root-barrel and runner entries are re-included verbatim.
    files: [
      'src/api/**/*.{ts,tsx}',
      'src/lib/**/*.{ts,tsx}',
      'src/hooks/**/*.{ts,tsx}',
      'src/stores/**/*.{ts,tsx}',
      'src/canvas/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@kineticflux/shared-dto',
              message:
                'Web must not import from the shared-dto root barrel — it transitively loads NestJS/TypeORM, which crashes in the browser. Use the public exports subpaths instead: `import { XENUM } from "@kineticflux/shared-dto/enums/index"` (or `/enums/<name>.enum`) for enums/runtime values; `import type { X } from "@kineticflux/shared-dto/<feature>/<file>"` (e.g. `/runs/flow.entity`, `/components/component.dto`) for types. See docs/superpowers/specs/2026-05-03-web-shared-dto-import-discipline-design.md.',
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
            {
              group: ['@/pages/*', '@/modals/*'],
              message:
                'Shared layers (api/lib/hooks/stores/canvas) must not import from feature pages or modals — hoist the shared primitive into api/, lib/, or canvas/ instead so dependencies flow page → shared, never the reverse (WEB-ARCH-001).',
            },
          ],
        },
      ],
    },
  },
  {
    // Layering guard, components tier (extends WEB-ARCH-001): shared components
    // must not import from feature pages. Unlike the api/lib/hooks/stores/canvas
    // tier, @/modals IS allowed here (e.g. shell banners open modals).
    //
    // NOTE: this block's `no-restricted-imports` REPLACES the global block's
    // for these files (flat-config last-match-wins per rule), so the shared-dto
    // root-barrel and runner entries are re-included verbatim.
    files: ['src/components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@kineticflux/shared-dto',
              message:
                'Web must not import from the shared-dto root barrel — it transitively loads NestJS/TypeORM, which crashes in the browser. Use the public exports subpaths instead: `import { XENUM } from "@kineticflux/shared-dto/enums/index"` (or `/enums/<name>.enum`) for enums/runtime values; `import type { X } from "@kineticflux/shared-dto/<feature>/<file>"` (e.g. `/runs/flow.entity`, `/components/component.dto`) for types. See docs/superpowers/specs/2026-05-03-web-shared-dto-import-discipline-design.md.',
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
            {
              group: ['@/pages/*'],
              message:
                'Shared components must not import from feature pages — hoist the shared primitive into hooks/, lib/, or modals/ instead so dependencies flow page → shared, never the reverse (WEB-ARCH-001 follow-up).',
            },
          ],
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
    // routes.tsx is the route-table config module: it co-locates React.lazy()
    // component consts with the non-component `router` export (code-splitting,
    // task 0.3) and can never benefit from Fast Refresh — same false-positive.
    files: ['src/components/ui/**/*.{ts,tsx}', 'src/app/routes.tsx'],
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
  {
    // Intent-layer guardrails (ERROR level — enforced after the Catalyst UI
    // migration, 2026-06-01). Every page/modal raw element is either migrated to
    // the intent layer or annotated with an `eslint-disable-next-line
    // no-restricted-syntax -- <reason>` for legitimately-raw cases (vendor brand
    // buttons, aria-pressed toggles/segmented controls, RHF-bound native
    // radio/checkbox, ARIA role=menuitem/option, hidden file inputs, xyflow node
    // visuals). See docs/superpowers/specs/2026-06-01-web-catalyst-ui-migration-design.md.
    //
    // Pages and modals must import UI primitives from the intent layer
    // (@/components/ui) rather than reaching into raw Catalyst or Headless UI.
    // Raw form elements (button, input, select, textarea) must use their
    // intent-layer wrappers instead.
    //
    // NOTE: this block's `no-restricted-syntax` REPLACES the global block's for
    // pages/modals (ESLint flat-config last-match-wins per rule), so the bug-#40
    // orgId-guard selector is re-included here as the first entry to preserve it.
    //
    // Exclusions:
    //   - Test files (no intent-layer requirement)
    //   - Canvas node subtrees that legitimately keep bespoke raw elements
    //   - Dev gallery (experimental/dev-only)
    files: ['src/pages/**/*.{ts,tsx}', 'src/modals/**/*.{ts,tsx}'],
    ignores: [
      '**/*.test.{ts,tsx}',
      '**/*.spec.{ts,tsx}',
      '**/__tests__/**',
      // Canvas node subtrees keep bespoke raw elements intentionally.
      'src/pages/FlowsCanvasPage/nodes/**',
      'src/pages/FlowsCanvasPage/data-mapper/nodes/**',
      // Dev gallery — experimental, not user-facing.
      'src/pages/dev/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@headlessui/react',
              message:
                "Import UI from '@/components/ui' (the intent layer), not Catalyst/Headless UI directly.",
            },
            // WEB-SEC-001: this block's `no-restricted-imports` REPLACES the
            // global block's for pages/modals (flat-config last-match-wins
            // per rule) — without re-including these here, the two
            // highest-risk UI dirs silently lost the crash-guard ban on a
            // shared-dto root-barrel import (transitively loads NestJS/
            // TypeORM, crashes the browser with "process is not defined").
            {
              name: '@kineticflux/shared-dto',
              message:
                'Web must not import from the shared-dto root barrel — it transitively loads NestJS/TypeORM, which crashes in the browser. Use the public exports subpaths instead: `import { XENUM } from "@kineticflux/shared-dto/enums/index"` (or `/enums/<name>.enum`) for enums/runtime values; `import type { X } from "@kineticflux/shared-dto/<feature>/<file>"` (e.g. `/runs/flow.entity`, `/components/component.dto`) for types. See docs/superpowers/specs/2026-05-03-web-shared-dto-import-discipline-design.md.',
            },
            {
              name: '@kineticflux/runner',
              message:
                'runner is server-only — its CJS graph pulls NestJS/TypeORM/pino transitively and crashes the browser. Duplicate the small pure engine fn inline in web instead.',
            },
          ],
          patterns: [
            {
              group: ['@/components/catalyst/*'],
              message:
                "Import UI from '@/components/ui' (the intent layer), not Catalyst/Headless UI directly.",
            },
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
          // Preserved from the global block (bug #40) — see note above.
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.property.name='find'][callee.object.property.name='userPermissions']",
          message:
            'Do not read primary orgId from JWT userPermissions directly — it ignores active impersonation sessions and produces cross-org 403s. Use `useActiveOrgId()` from `@/auth/useActiveOrgId` instead.',
        },
        {
          selector: "JSXOpeningElement[name.name='button']",
          message:
            "Use an intent button (SaveButton/CancelButton/DeleteButton/IconButton/etc.) from '@/components/ui'.",
        },
        {
          selector: "JSXOpeningElement[name.name='input']",
          message: "Use TextField/Input from '@/components/ui'.",
        },
        {
          selector: "JSXOpeningElement[name.name='select']",
          message: "Use SelectField/Select from '@/components/ui'.",
        },
        {
          selector: "JSXOpeningElement[name.name='textarea']",
          message: "Use TextareaField/Textarea from '@/components/ui'.",
        },
        {
          // See the global block note: useForm must pass defaultValues so fields
          // are controlled from the first render. Re-included here because this
          // block's no-restricted-syntax replaces the global one for pages/modals.
          selector:
            "CallExpression[callee.name='useForm']:not(:has(Property[key.name='defaultValues']))",
          message:
            'useForm(...) must specify defaultValues so all fields are controlled from the first render (avoids React "changing an uncontrolled input to be controlled" warnings).',
        },
      ],
    },
  },
  {
    // WEB-SEC-015 / WEB-SEC-023 / WEB-QUAL-015: require encodeURIComponent(...)
    // around variables interpolated into a URL template literal. Scoped to
    // src/api/**  — the only layer allowed to build request URLs (data-access
    // classes; routes/components consume them and never call fetch directly).
    // See eslint-rules/encode-uri-path-segment.js for the rule + rationale.
    files: ['src/api/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}', '**/__tests__/**'],
    plugins: { local: { rules: { 'encode-uri-path-segment': encodeUriPathSegment } } },
    rules: {
      // NOT 'error': a full repo sweep found ~170 pre-existing unencoded
      // `${orgId}` (and similarly `${flowId}`) interpolations across
      // virtually every file in this layer — those are UUIDs sourced from
      // useActiveOrgId()/route params (low injection surface; already
      // documented as such in WEB-SEC-015), not the free-text-slug class of
      // miss this rule exists to catch (componentName, vertexId, ticket,
      // etc.). Fixing all ~170 at once is a large, separate sweep outside
      // this task's scope — 'error' here would red-bar CI on unrelated
      // pre-existing debt. 'warn' keeps the signal visible (new code shows
      // up in `git diff`-adjacent lint output) without blocking merges.
      // Escalate to 'error' once that sweep lands.
      'local/encode-uri-path-segment': 'warn',
    },
  },
  {
    // Dev component gallery — a dev-only showcase, never user-facing and not
    // shipped to end users. It legitimately renders demo literals (label/copy
    // samples for every UI primitive), so carve out exactly that rule here;
    // this block is LAST so it wins per flat-config last-match-wins.
    // Note: src/pages/dev/** is already excluded from the intent-layer block
    // above — this block only relaxes i18next.
    files: ['src/pages/dev/**/*.{ts,tsx}'],
    plugins: { i18next: i18nextPlugin },
    rules: {
      'i18next/no-literal-string': 'off',
    },
  },
]);
