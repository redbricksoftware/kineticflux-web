import { describe, expect, it } from 'vitest';
import { hasHiddenCharacters, showHiddenCharacters as show } from './hiddenCharacters';

describe('showHiddenCharacters (web-905-01)', () => {
  it('shows the stored address, not the one that its bidirectional characters make of it', () => {
    expect(show('https://\u202Eni/elpmaxe.rotcelloc//:sptth')).toBe('https://⟦U+202E⟧ni/elpmaxe.rotcelloc//:sptth');
    expect(show('a\u2066b\u2069c\u200Fd')).toBe('a⟦U+2066⟧b⟦U+2069⟧c⟦U+200F⟧d');
  });

  it.each([
    ['zero width space', '\u200B'], ['soft hyphen', '\u00AD'], ['byte order mark', '\uFEFF'], ['tag letter', '\u{E0041}'],
    ['Hangul filler', '\u3164'], ['variation selector', '\u{E0101}'], ['line separator', '\u2028'], ['empty Braille cell', '\u2800'],
    ['control', '\u0008'], ['C1 control', '\u0085'], ['private use', '\uE000'], ['lone surrogate', '\uD800'], ['thin space', '\u2009'],
  ])('shows what has no visible form: %s', (_name, c) => {
    expect(show(`a${c}b`)).toBe(`a⟦U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}⟧b`);
  });

  it('shows every character of an address that is not ASCII', () => {
    expect(show('see https://аpi.google.com/x')).toBe('see https://⟦а U+0430⟧pi.google.com/x');
    expect(show('https://google.com∕login.evil.io')).toBe('https://google.com⟦∕ U+2215⟧login.evil.io');
    expect(show('mail to ann@gоogle.com')).toBe('mail to ann@g⟦о U+043E⟧ogle.com');
    expect(show('ɡoogle.com')).toBe('⟦ɡ U+0261⟧oogle.com');
  });

  it('gives of a letter that is written from right to left only the number: it would reorder the rest', () => {
    expect(show('https://a.com/א/b')).toBe('https://a.com/⟦U+05D0⟧/b');
  });

  it('shows Cyrillic and Greek letters within a Latin word', () => {
    expect(show('Slаck digest')).toBe('Sl⟦а U+0430⟧ck digest');
  });

  it.each([
    'Résumé quotidien : « été »\u00A0!\n\tÀ bientôt.', 'Ежедневный отчёт для Slack', 'Slackの通知を送る。', 'تقرير يومي', 'Größe {{ node.body }}', 'Careful ⚠️ 🚀',
  ])('leaves ordinary text alone: %s', (text) => {
    expect(show(text)).toBe(text);
    expect(hasHiddenCharacters(text)).toBe(false);
  });

  it('stays fast on large content', () => {
    const start = performance.now();
    show('a.'.repeat(500_000));
    show('а'.repeat(500_000) + 'a');
    show('\u202Ea'.repeat(200_000));
    expect(performance.now() - start).toBeLessThan(3_000);
  });
});
