import { describe, it, expect } from 'vitest';

// WEB-SEC-001: flat-config is last-match-wins per rule. The intent-layer
// block (files: src/pages/**, src/modals/**) re-declares `no-restricted-
// imports` for its own Catalyst/Headless-UI ban, which silently DROPPED the
// global block's shared-dto-root-barrel + @kineticflux/runner import bans for
// those two highest-risk UI dirs — a future root-barrel import there would
// pass lint, ship, and crash the browser with "process is not defined".
//
// This test inspects the exported flat-config array directly rather than
// running a real lint pass, so it pins the exact regression (the intent-layer
// block's rule options) without the cost/fragility of a full typed-lint
// invocation in the test suite.
describe('eslint.config.js — intent-layer no-restricted-imports (WEB-SEC-001)', () => {
  it('re-includes the shared-dto-root-barrel + runner import bans for src/pages/** and src/modals/**', async () => {
    // The dynamic import below pulls in the full @kineticflux/eslint-config/react
    // preset (typescript-eslint, react-hooks, react-refresh, …) — slow under
    // parallel-worker CPU contention, so give it real headroom over the 5s
    // default rather than risk an environment-dependent flake.
    // eslint.config.js is plain JS with no type declarations — this test
    // intentionally inspects its runtime-exported shape, so the implicit-any
    // is expected here and nowhere else.
    // @ts-expect-error -- TS7016: no declaration file for eslint.config.js
    const { default: config } = await import('../../../eslint.config.js');

    const intentBlock = (config as Array<{ files?: string[]; rules?: Record<string, unknown> }>).find(
      (block) =>
        Array.isArray(block.files) &&
        block.files.includes('src/pages/**/*.{ts,tsx}') &&
        block.files.includes('src/modals/**/*.{ts,tsx}'),
    );
    expect(intentBlock).toBeDefined();

    const rule = intentBlock!.rules!['no-restricted-imports'] as [
      string,
      { paths?: Array<{ name: string }>; patterns?: Array<{ group: string[] }> },
    ];
    const [, options] = rule;

    const pathNames = (options.paths ?? []).map((p) => p.name);
    expect(pathNames).toContain('@kineticflux/shared-dto');
    expect(pathNames).toContain('@kineticflux/runner');

    const patternGroups = (options.patterns ?? []).flatMap((p) => p.group);
    expect(patternGroups).toContain('@kineticflux/runner');
    expect(patternGroups).toContain('@kineticflux/runner/*');

    // The pre-existing Catalyst/Headless-UI ban this block was written for
    // must survive the merge, not be replaced by it.
    expect(pathNames).toContain('@headlessui/react');
    expect(patternGroups).toContain('@/components/catalyst/*');
  }, 15000);
});
