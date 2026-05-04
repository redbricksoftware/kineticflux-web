import { describe, it, expect } from 'vitest';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/dist/components/data-mapper/builtin-op.enum';
import { applyBuiltinInBrowser } from './applyBuiltinInBrowser';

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
});
