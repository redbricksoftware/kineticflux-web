# ADR: Catalyst-backed intent layer for `web/` UI

**Status:** Accepted · **Date:** 2026-06-01
**Spec:** `meta/docs/superpowers/specs/2026-06-01-web-catalyst-ui-migration-design.md`
**Plan:** `meta/docs/superpowers/plans/2026-06-01-web-catalyst-ui-migration.md`

## Decision

All UI in `web/` is built on the **Tailwind Catalyst** kit (Headless UI v2 +
Tailwind v4), consumed through a thin **intent layer**. Pages and modals import
UI **only** from the intent-layer barrel `@/components/ui` — never from raw
Catalyst or Headless UI. This makes recurring elements (Save, Cancel, Delete,
links, fields, dialogs, badges, tables…) consistent *by construction*.

## Layers

| Layer | Path | Owns |
|---|---|---|
| **Vendored Catalyst** | `src/components/catalyst/*` | Stock Catalyst components, vendored verbatim. The only hand-edit is `link.tsx` (wired to react-router). Do not import these directly from pages. |
| **Intent layer** | `src/components/ui/*` (barrel: `index.ts`) | Role-named wrappers over Catalyst — `SaveButton`, `PrimaryButton`, `SecondaryButton`, `CancelButton`, `DeleteButton`, `IconButton`, `AppLink`/`ExternalLink`, `StatusBadge`/`RunStatusBadge`/`RoleBadge`, RHF-wired `TextField`/`TextareaField`/`SelectField`/`SwitchField`/`CheckboxField`/`ListboxField`/`ComboboxField`/`RadioField`, `ConfirmDialog`/`DangerConfirmDialog`/`FormDialog`, `PageHeader`/`Section`/`EmptyState`/`LoadingState`/`ErrorState`, `DataTable`/`TableEmpty`/`TablePagination`, `Banner`/`useToast`, Headless-UI `Tabs`, plus curated re-exports of stock Catalyst primitives (`Input`, `Select`, `Table*`, `Dialog*`, `Dropdown*`, `Heading`/`Text`/`Divider`, …). |

## Exceptions (kept on Radix)

- **Tooltip** — `src/components/ui/tooltip.tsx` stays on `@radix-ui/react-tooltip` (Headless UI ships no tooltip). The one deliberate exception.
- **Avatar** — `src/components/ui/avatar.tsx` stays Radix-backed (`@radix-ui/react-avatar`); Catalyst's Avatar is intentionally not re-exported to avoid a name conflict.

All other Radix packages and `class-variance-authority` were removed.

## Guardrails (ESLint, **error** level)

On `src/pages/**` + `src/modals/**` (`eslint.config.js`):
- `no-restricted-imports` — bans `@/components/catalyst/*` and `@headlessui/react` (use the intent layer).
- `no-restricted-syntax` — bans raw `<button>`/`<input>`/`<select>`/`<textarea>` (use intent wrappers). Also carries the bug-#40 orgId-guard selector.

**Exemptions:** test files, the dev gallery (`src/pages/dev/**`), and the xyflow
node-renderer subtrees (`FlowsCanvasPage/nodes/**`, `data-mapper/nodes/**`) which
keep bespoke raw elements.

**Legitimately-raw elements** (vendor brand buttons with SVG logos, `aria-pressed`
toggle pills / segmented controls, native `radio`/`checkbox` bound to react-hook-form
`register()`, ARIA `role="menuitem"`/`role="option"` items, hidden file inputs)
are kept raw with an inline `// eslint-disable-next-line no-restricted-syntax -- <reason>`.

## Adding a new intent component

1. If a stock Catalyst primitive covers it, re-export it from `src/components/ui/index.ts`.
2. If a role/behavior wrapper is warranted, add it to the relevant `src/components/ui/*.tsx`
   file (wrap the Catalyst primitive; lock the role props; expose only intent props),
   export from the barrel, add a test under `src/components/ui/__tests__/`, and render
   it in the gallery.
3. Never import Catalyst/Headless directly from a page — extend the intent layer instead.

## Gallery

`/dev/components` (`src/pages/dev/ComponentGalleryPage.tsx`) renders every intent
component in all states for visual QA; toggle light/dark there.

## Theming — brand deferred

This migration ships on **stock Catalyst colors** (zinc/blue/green/red). The
kineticflux navy/green/gold brand is a **separate, confined follow-up** (re-skin
the vendored `catalyst/*` files + new non-colliding tokens) — see the plan's
"Deferred: Brand skin pass". Interim cosmetic: dark mode shows Catalyst zinc
surfaces next to remaining bespoke navy areas.

## Lint debt (historical — resolved)

At the time of this migration `npm run lint` reported ~85 pre-existing errors
(`i18next/no-literal-string` 64, `prefer-const` 20, `consistent-type-imports` 1)
that were unrelated to it; the migration itself was **error-neutral**. That debt
has since been burned down — `npm run lint` is now clean and CI gates on it
(`.github/workflows/ci.yml`), so a non-clean baseline can no longer merge.
