import { describe, it, expect } from 'vitest';
import { buildExpression } from './buildExpression';
import { parseTemplate } from '@kineticflux/shared-dto/template-expressions/parser';
import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';

const steps: PathStep[] = [{ kind: 'prop', name: 'result' }];

describe('buildExpression', () => {
  it('returns empty string when no node selected', () => {
    expect(buildExpression(null, steps, '')).toBe('');
  });

  it('returns empty string when path is empty', () => {
    expect(buildExpression('node1', [], '')).toBe('');
  });

  it('builds a simple expression without default', () => {
    expect(buildExpression('node1', steps, '')).toBe('{{node1.result}}');
  });

  it.each([
    [[{ kind: 'prop', name: 'content-type' }], "{{node1['content-type']}}"],
    [[{ kind: 'index', index: 0 }, { kind: 'prop', name: 'id' }], '{{node1[0].id}}'],
    [[{ kind: 'prop', name: 'body' }, { kind: 'prop', name: "it's" }, { kind: 'index', index: 2 }], "{{node1.body['it\\'s'][2]}}"],
  ] satisfies [PathStep[], string][])('names any field so that a run finds it (shared-dto-017-02): %j', (path, text) => {
    expect(buildExpression('node1', path, '')).toBe(text);
    expect(parseTemplate(text)).toMatchObject({ ok: true, segments: [{ nodeId: 'node1', path }] });
  });

  it('builds an expression with a plain default', () => {
    expect(buildExpression('node1', steps, 'hello')).toBe("{{node1.result | default('hello')}}");
  });

  it('escapes single quotes in default value', () => {
    expect(buildExpression('node1', steps, "it's")).toBe("{{node1.result | default('it\\'s')}}");
  });

  // web-25-F1 regression cases: backslash handling in default values.
  // The shared-dto template parser's readStringLiteral treats backslash as an
  // escape introducer; a literal backslash must be doubled so it round-trips.
  it('escapes a backslash in the default value (web-25-F1)', () => {
    // Input: 'a\b'  →  emitted default('a\\b')  →  parser yields 'a\b'
    const expr = buildExpression('node1', steps, 'a\\b');
    expect(expr).toBe("{{node1.result | default('a\\\\b')}}");
  });

  it('does not corrupt a literal backslash-n sequence in default (web-25-F1)', () => {
    // Input: 'line1\nline2' (literal backslash-n, NOT a newline char).
    // Must be emitted as default('line1\\nline2') so the parser keeps it as two chars.
    const expr = buildExpression('node1', steps, 'line1\\nline2');
    expect(expr).toBe("{{node1.result | default('line1\\\\nline2')}}");
  });

  it('trailing backslash in default does not produce an unterminated literal (web-25-F1)', () => {
    // Input: 'abc\'  →  must emit default('abc\\') so the parser closes the string normally.
    const expr = buildExpression('node1', steps, 'abc\\');
    expect(expr).toBe("{{node1.result | default('abc\\\\')}}");
  });
});
