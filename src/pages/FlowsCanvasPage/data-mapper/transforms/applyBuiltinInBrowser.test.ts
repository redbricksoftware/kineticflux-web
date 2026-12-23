import { afterAll, beforeAll, describe, it, expect } from 'vitest';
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

  describe.each(['America/New_York', 'Asia/Kolkata', 'UTC'])('a date without a time zone, for a person in %s', (zone) => {
    const own = process.env.TZ;
    beforeAll(() => { process.env.TZ = zone; });
    afterAll(() => { if (own === undefined) delete process.env.TZ; else process.env.TZ = own; });

    it.each([
      ['2026-05-03T10:00', '2026-05-03T10:00:00.000Z'],
      ['2026-05-03 23:00', '2026-05-03T23:00:00.000Z'],
      ['2026-03-08T02:30:00.5', '2026-03-08T02:30:00.500Z'],
      ['May 3, 2026', '2026-05-03T00:00:00.000Z'],
      ['05/03/2026 10:00 PM', '2026-05-03T22:00:00.000Z'],
      ['2026-05-03', '2026-05-03T00:00:00.000Z'],
      ['2026-05-03T10:00:00+02:00', '2026-05-03T08:00:00.000Z'],
      ['Sun, 03 May 2026 10:00:00 -0500', '2026-05-03T15:00:00.000Z'],
      ['Sun May 03 2026 10:00:00 GMT+0200 (CEST)', '2026-05-03T08:00:00.000Z'],
      ['May 3, 2026 10:00 EST', '2026-05-03T15:00:00.000Z'],
    ])('%s is read in UTC, as the runner does', (text, utc) => {
      if (zone !== 'UTC') expect(new Date(2026, 0, 1).getTimezoneOffset()).not.toBe(0);
      expect(applyBuiltinInBrowser(BuiltinOpENUM.PARSE_DATE, text, undefined)).toBe(utc);
      expect(applyBuiltinInBrowser(BuiltinOpENUM.FORMAT_DATE, text, { format: 'YYYY-MM-DD HH:mm' })).toBe(utc.slice(0, 16).replace('T', ' '));
    });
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

  it('FORMAT_DATE replaces a token each time it occurs, as the runner does', () => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.FORMAT_DATE, '2026-05-03T00:00:00Z', { format: 'MM/MM' })).toBe('05/05');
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

  it('REGEX_REPLACE: replacement > 10,000 chars throws, as in the runner', () => {
    expect(() =>
      applyBuiltinInBrowser(BuiltinOpENUM.REGEX_REPLACE, 'abc', { pattern: 'a', replacement: 'z'.repeat(10_001) }),
    ).toThrow(/replacement exceeds/);
  });

  // From here on: the runner's tests/components/data-mapper/builtins.test.ts, case by case.
  it.each([null, '', '   ', '\n', [], [5], {}])('PARSE_NUMBER makes no 0 of %p (runner-009-10)', (value) => {
    expect(() => applyBuiltinInBrowser(BuiltinOpENUM.PARSE_NUMBER, value, undefined)).toThrow(/not a number/);
  });

  it.each([[0, 0], ['0', 0], [' 7.5 ', 7.5], ['-1e3', -1000], [true, 1]])('PARSE_NUMBER still reads %p', (value, expected) => {
    expect(applyBuiltinInBrowser(BuiltinOpENUM.PARSE_NUMBER, value, undefined)).toBe(expected);
  });

  describe('PARSE_DATE with args.format (runner-009-11)', () => {
    const parse = (value: unknown, format: unknown) => applyBuiltinInBrowser(BuiltinOpENUM.PARSE_DATE, value, { format });

    it.each([
      ['03/05/2026', 'DD/MM/YYYY', '2026-05-03T00:00:00.000Z'],
      ['05/03/2026', 'MM/DD/YYYY', '2026-05-03T00:00:00.000Z'],
      ['2026-05-03 14:07:09', 'YYYY-MM-DD HH:mm:ss', '2026-05-03T14:07:09.000Z'],
      ['20240229', 'YYYYMMDD', '2024-02-29T00:00:00.000Z'],
      [' 05.2026 ', 'MM.YYYY', '2026-05-01T00:00:00.000Z'],
      ['01/01/0099', 'DD/MM/YYYY', '0099-01-01T00:00:00.000Z'],
    ])('reads %s as %s', (value, format, expected) => {
      expect(parse(value, format)).toBe(expected);
    });

    it.each([
      ['31/02/2026', 'DD/MM/YYYY'],
      ['01/13/2026', 'DD/MM/YYYY'],
      ['1/5/2026', 'DD/MM/YYYY'],
      ['03/05/2026 10:00', 'DD/MM/YYYY'],
      ['03-05-2026', 'DD/MM/YYYY'],
      ['2026-05-03 24:00:00', 'YYYY-MM-DD HH:mm:ss'],
      ['', 'DD/MM/YYYY'],
      [null, 'DD/MM/YYYY'],
    ])('does not guess: %p as %s', (value, format) => {
      expect(() => parse(value, format)).toThrow(/is not a date in the format/);
    });

    it('says when it cannot use the format', () => {
      expect(() => parse('03/05/26', 'dd/mm/yy')).toThrow(/YYYY|not a date/);
      expect(() => parse('03/05', 'DD/MM')).toThrow(/has no YYYY/);
    });

    it.each([undefined, '', 5])('goes on as before when the format is %p', (format) => {
      expect(parse('2026-05-03T00:00:00Z', format)).toBe('2026-05-03T00:00:00.000Z');
    });
  });
});
