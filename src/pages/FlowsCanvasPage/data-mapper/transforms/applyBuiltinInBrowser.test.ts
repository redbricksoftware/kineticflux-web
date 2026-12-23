import { describe, it, expect } from 'vitest';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';
import { applyBuiltinInBrowser as apply } from './applyBuiltinInBrowser';

const applyBuiltinInBrowser = (op: BuiltinOpENUM, value: unknown, args: Record<string, unknown> | undefined) =>
  apply(op, value, args, ({ pattern, flags, replacement, input }) => input.replace(new RegExp(pattern, flags), replacement));

describe('applyBuiltinInBrowser parity', () => {
  it('TRIM, LOWERCASE, UPPERCASE basic', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.TRIM, '  hi  ', undefined)).toBe('hi');
    expect(applyBuiltinInBrowser(BuiltinOpENUM.LOWERCASE, 'HELLO', undefined)).toBe('hello');
    expect(applyBuiltinInBrowser(BuiltinOpENUM.UPPERCASE, 'hi', undefined)).toBe('HI');
  });

  it('TRIM null returns empty string', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.TRIM, null, undefined)).toBe('');
  });

  it('IF_BLANK replaces blank values', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.IF_BLANK, '', { replacement: 'X' })).toBe('X');
    expect(applyBuiltinInBrowser(BuiltinOpENUM.IF_BLANK, 'ok', { replacement: 'X' })).toBe('ok');
  });

  it('IF_BLANK replaces null', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.IF_BLANK, null, { replacement: 'X' })).toBe('X');
  });

  it('IF_BLANK requires replacement arg', () => {
    expect(() => applyBuiltinInBrowser(BuiltinOpENUM.IF_BLANK, null, undefined))
      .toThrow(/IF_BLANK requires args.replacement/);
  });

  it('DEFAULT replaces undefined with arbitrary value', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.DEFAULT, undefined, { value: 42 })).toBe(42);
    expect(applyBuiltinInBrowser(BuiltinOpENUM.DEFAULT, 7, { value: 42 })).toBe(7);
  });

  it('PARSE_NUMBER + PARSE_DATE + FORMAT_DATE', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.PARSE_NUMBER, '42', undefined)).toBe(42);
    expect(applyBuiltinInBrowser(BuiltinOpENUM.PARSE_DATE, '2026-05-03T00:00:00Z', undefined))
      .toBe('2026-05-03T00:00:00.000Z');
    expect(applyBuiltinInBrowser(BuiltinOpENUM.FORMAT_DATE, '2026-05-03T00:00:00Z', { format: 'YYYY-MM-DD' }))
      .toBe('2026-05-03');
  });

  it('PARSE_NUMBER NaN throws', () => {
    expect(() => applyBuiltinInBrowser(BuiltinOpENUM.PARSE_NUMBER, 'abc', undefined))
      .toThrow(/PARSE_NUMBER: not a number/);
  });

  it('REGEX_REPLACE', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.REGEX_REPLACE, 'aaa', { pattern: 'a', flags: 'g', replacement: 'b' }))
      .toBe('bbb');
  });

  it('REGEX_REPLACE with bad pattern throws clearly', () => {
    expect(() => applyBuiltinInBrowser(BuiltinOpENUM.REGEX_REPLACE, 'aaa', { pattern: '(', replacement: 'x' }))
      .toThrow(/REGEX_REPLACE: invalid pattern/);
  });

  // R3 finding #4: overlapping token double-substitution guard
  it('FORMAT_DATE: full datetime format does not double-substitute overlapping tokens', () => {
    // YYYY-MM-DD HH:mm — 'MM' must not be re-hit after 'HH:mm' substitution
    const result = applyBuiltinInBrowser(
      BuiltinOpENUM.FORMAT_DATE,
      '2026-05-03T14:07:09Z',
      { format: 'YYYY-MM-DD HH:mm' },
    );
    expect(result).toBe('2026-05-03 14:07');
  });

  it('FORMAT_DATE: MMM format string is left unchanged (no MMM token defined)', () => {
    // 'MMM' is not a supported token; 'MM' should be replaced and the trailing 'M' literal remains
    const result = applyBuiltinInBrowser(
      BuiltinOpENUM.FORMAT_DATE,
      '2026-05-03T00:00:00Z',
      { format: 'MMM YYYY' },
    );
    // MM → 05, trailing M stays as 'M': result is '05M 2026'
    expect(result).toBe('05M 2026');
  });

  it('FORMAT_DATE: seconds round-trip', () => {
    const result = applyBuiltinInBrowser(
      BuiltinOpENUM.FORMAT_DATE,
      '2026-01-02T03:04:05Z',
      { format: 'YYYY-MM-DD HH:mm:ss' },
    );
    expect(result).toBe('2026-01-02 03:04:05');
  });

  // web-23-F1: browser FORMAT_DATE now matches runner's first-occurrence-only behaviour
  it('FORMAT_DATE: repeated token — matches runner first-occurrence-only semantics (web-23-F1)', () => {
    // runner: 'MM/MM' on 2026-05-03 → '05/MM' (first MM replaced, second left as-is)
    const result = applyBuiltinInBrowser(
      BuiltinOpENUM.FORMAT_DATE,
      '2026-05-03T00:00:00Z',
      { format: 'MM/MM' },
    );
    expect(result).toBe('05/MM');
  });

  // web-23-F2: TRIM/LOWERCASE/UPPERCASE now use toStringSafe so objects JSON-encode
  it('LOWERCASE on an object returns the JSON string (web-23-F2 toStringSafe parity)', () => {
    const result = applyBuiltinInBrowser(BuiltinOpENUM.LOWERCASE, { key: 'VAL' }, undefined);
    expect(result).toBe('{"key":"val"}');
  });

  it('TRIM on an object returns the JSON string trimmed (web-23-F2 toStringSafe parity)', () => {
    const result = applyBuiltinInBrowser(BuiltinOpENUM.TRIM, [1, 2], undefined);
    expect(result).toBe('[1,2]');
  });

  // web-23-F2: REGEX_REPLACE now enforces runner's flag allowlist
  it('REGEX_REPLACE: disallowed flags throw (web-23-F2 flag-allowlist parity)', () => {
    expect(() =>
      applyBuiltinInBrowser(BuiltinOpENUM.REGEX_REPLACE, 'abc', { pattern: 'a', flags: 'x', replacement: 'z' }),
    ).toThrow(/invalid flags/);
  });

  it('REGEX_REPLACE: pattern > 500 chars throws (web-23-F2 length-cap parity)', () => {
    const longPattern = 'a'.repeat(501);
    expect(() =>
      applyBuiltinInBrowser(BuiltinOpENUM.REGEX_REPLACE, 'abc', { pattern: longPattern, replacement: 'z' }),
    ).toThrow(/pattern exceeds/);
  });
});
