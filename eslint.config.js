import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['dist', 'node_modules', 'public/mockServiceWorker.js']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@kineticflux/shared-dto',
              message:
                'Web must not import from the shared-dto root barrel — it transitively loads NestJS/TypeORM, which crashes in the browser. Use deep paths instead: `import { XENUM } from "@kineticflux/shared-dto/dist/shared/enums"` for enums; `import type { X } from "@kineticflux/shared-dto/dist/<subpath>/<file>"` for types. See docs/superpowers/specs/2026-05-03-web-shared-dto-import-discipline-design.md.',
            },
          ],
        },
      ],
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
]);
