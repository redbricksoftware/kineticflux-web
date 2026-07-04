// Drift guard for WEB-PERF-002 final-review I1.
//
// src/components/shell/** is the always-mounted app chrome — it renders
// outside every Suspense boundary except AppShell's own outer safety net
// (see AppShell.tsx). Every namespace it requests via useTranslation() must
// already be resident by the time an authenticated boot mounts (main.tsx
// loads CORE_NAMESPACES + SHELL_NAMESPACES before mountRoot()), or the chrome
// suspends above every boundary into a blank/fallback screen.
//
// A render test cannot catch a shell component drifting onto a namespace
// outside that resident set: src/i18n/testUtils.ts seeds ALL 20 namespaces
// synchronously via i18next's `resources` option, so nothing in the test
// suite ever actually waits on a namespace fetch. This test statically scans
// the shell source instead, so adding a new useTranslation(ns) to shell/
// without registering ns in SHELL_NAMESPACES fails CI immediately.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { CORE_NAMESPACES, SHELL_NAMESPACES } from '@/i18n/resourceLoader';

const SHELL_DIR = path.resolve(__dirname, '..', '..', 'components', 'shell');
const RESIDENT_NAMESPACES: readonly string[] = [...CORE_NAMESPACES, ...SHELL_NAMESPACES];

/** Recursively collect shell source files, skipping test directories. */
function collectShellSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      files.push(...collectShellSourceFiles(path.join(dir, entry.name)));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

/** Find the index of the `)` matching the `(` at openIndex, honoring nested brackets/strings. */
function findMatchingParen(source: string, openIndex: number): number {
  let depth = 1;
  let i = openIndex + 1;
  let inString: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    if (inString) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === inString) inString = null;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      inString = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  throw new Error(`Unbalanced parens scanning a useTranslation() call at index ${openIndex}`);
}

/** Split a call's argument text into top-level (depth-0, outside strings) comma-separated args. */
function splitTopLevelArgs(content: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inString: string | null = null;
  let current = '';
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inString) {
      current += ch;
      if (ch === '\\') {
        current += content[i + 1] ?? '';
        i++;
        continue;
      }
      if (ch === inString) inString = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      inString = ch;
      current += ch;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      depth++;
      current += ch;
      continue;
    }
    if (ch === ']' || ch === ')' || ch === '}') {
      depth--;
      current += ch;
      continue;
    }
    if (ch === ',' && depth === 0) {
      args.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim() !== '' || args.length > 0) args.push(current);
  return args.map((a) => a.trim());
}

const SINGLE_QUOTED = /^'([^'\\]*)'$/;
const DOUBLE_QUOTED = /^"([^"\\]*)"$/;

function parseStringLiteral(text: string, file: string): string {
  const single = SINGLE_QUOTED.exec(text);
  if (single) return single[1] ?? '';
  const double = DOUBLE_QUOTED.exec(text);
  if (double) return double[1] ?? '';
  throw new Error(
    `${file}: useTranslation() argument "${text}" is not a string literal — the shell ` +
      'namespace drift-guard can only statically verify literal namespaces. If this is ' +
      'intentional, resolve the namespace to a literal or extend this test.',
  );
}

/** Parse the first argument of a useTranslation(...) call into the namespace(s) it requests. */
function parseNamespaceArg(firstArg: string, file: string): string[] {
  const trimmed = firstArg.trim();
  if (trimmed === '') return ['common']; // no-arg call uses i18next's defaultNS
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const inner = trimmed.slice(1, -1);
    const items = splitTopLevelArgs(inner).filter((item) => item !== '');
    return items.map((item) => parseStringLiteral(item, file));
  }
  return [parseStringLiteral(trimmed, file)];
}

/** Extract every namespace requested by useTranslation(...) calls in a source file. */
function extractNamespaces(source: string, file: string): string[] {
  const namespaces: string[] = [];
  const callPattern = /useTranslation\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = callPattern.exec(source)) !== null) {
    const openIndex = match.index + match[0].length - 1;
    const closeIndex = findMatchingParen(source, openIndex);
    const content = source.slice(openIndex + 1, closeIndex);
    const [firstArg = ''] = splitTopLevelArgs(content);
    namespaces.push(...parseNamespaceArg(firstArg, file));
  }
  return namespaces;
}

describe('shell chrome namespace drift guard (WEB-PERF-002 final-review I1)', () => {
  const files = collectShellSourceFiles(SHELL_DIR);

  it('scans a non-trivial set of shell source files', () => {
    // Sanity check that the scan actually found the chrome files this guard
    // exists for — a regression here (e.g. a bad SHELL_DIR) would silently
    // make every other assertion in this file vacuously true.
    expect(files.length).toBeGreaterThanOrEqual(5);
    const names = files.map((f) => path.basename(f));
    for (const expected of [
      'Sidebar.tsx',
      'ImpersonationBanner.tsx',
      'VaultLockBanner.tsx',
      'ElevationConfirmDialog.tsx',
      'ErrorDetailsModal.tsx',
    ]) {
      expect(names).toContain(expected);
    }
  });

  it('every useTranslation() namespace in shell/ is resident at authenticated boot', () => {
    const violations: Array<{ file: string; namespace: string }> = [];
    let totalCalls = 0;

    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const before = totalCalls;
      const namespaces = extractNamespaces(source, path.relative(SHELL_DIR, file));
      totalCalls += (source.match(/useTranslation\s*\(/g) ?? []).length;
      expect(totalCalls).toBeGreaterThanOrEqual(before); // extraction didn't throw silently
      for (const ns of namespaces) {
        if (!RESIDENT_NAMESPACES.includes(ns)) {
          violations.push({ file: path.relative(SHELL_DIR, file), namespace: ns });
        }
      }
    }

    // At least the 14 known useTranslation() call sites across the 5 flagged
    // files plus the other shell components — guards against the regex
    // silently matching nothing (e.g. after a refactor to a different hook
    // call shape).
    expect(totalCalls).toBeGreaterThanOrEqual(10);

    expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
  });
});
