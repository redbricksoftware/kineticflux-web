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
    ['ѕсоре', '⟦ѕсоре Cyrillic⟧'],
    ['Read the ѕсоре of ѕсоре', 'Read the ⟦ѕсоре Cyrillic⟧ of ⟦ѕсоре Cyrillic⟧'],
    ['{"title":"x\\nрау","b":1}', '{"title":"x\\n⟦рау Cyrillic⟧","b":1}'],
    ['Οκ', '⟦Οκ Greek⟧'],
    ['⟦ѕсоре⟧', '⟦⟦ѕсоре Cyrillic⟧⟧'],
    ['Отчёт\nрау now', 'Отчёт\n⟦рау Cyrillic⟧ now'],
    ['рay рау', '⟦р U+0440⟧ay ⟦рау Cyrillic⟧'],
    ['р\u0301ау', '⟦р\u0301ау Cyrillic⟧'],
    ['ѕсёре', '⟦ѕсёре Cyrillic⟧'],
  ])('names the script of a word that only looks Latin (web-906-02): %s', (text, shown) => {
    expect(show(text)).toBe(shown);
    expect(hasHiddenCharacters(text)).toBe(true);
  });

  it.each([
    ['ѕс\u03BFре', '⟦ѕс\u03BFре Greek, Cyrillic⟧'],
    ['Это ѕс\u03BFре, και αυτή ѕс\u03BFре', 'Это ⟦ѕс\u03BFре Greek, Cyrillic⟧, και αυτή ⟦ѕс\u03BFре Greek, Cyrillic⟧'],
    ['жοж', '⟦жοж Greek, Cyrillic⟧'],
    ['Մоօ', '⟦Մоօ Cyrillic, Armenian⟧'],
    ['ɡооɡ', '⟦ɡооɡ Cyrillic, Latin⟧'],
    ['ｐауｐа', '⟦ｐауｐа Cyrillic, Latin⟧'],
    ['𝐩ау', '⟦𝐩ау Cyrillic, Latin⟧'],
  ])('names the scripts of a word that mixes them, whatever stands beside it (web-908-01): %s', (text, shown) => {
    expect(show(text)).toBe(shown);
  });

  it.each([
    ['log in to ｐａｙｐａｌ now', 'log in to ⟦ｐａｙｐａｌ fullwidth⟧ now'],
    ['𝐩𝐚𝐲 and 𝒽ℯ𝓁𝓅', '⟦𝐩𝐚𝐲 mathematical⟧ and ⟦𝒽ℯ𝓁𝓅 mathematical⟧'],
    ['ＡＰＩ連携', '⟦ＡＰＩ fullwidth⟧連携'],
    ['ｐaypal', '⟦ｐ U+FF50⟧aypal'],
  ])('shows letters that are ASCII ones in another form (web-908-01): %s', (text, shown) => {
    expect(show(text)).toBe(shown);
  });

  it.each([
    ['joiner between Latin letters', 'pay\u200Dpal', 'pay⟦U+200D⟧pal'],
    ['joiner at the end of a word', 'می\u200C ', 'می⟦U+200C⟧ '],
    ['joiner after an emoji only', '🚀\u200Dx', '🚀⟦U+200D⟧x'],
    ['two joiners', 'می\u200C\u200Cخواهم', 'می⟦U+200C⟧⟦U+200C⟧خواهم'],
    ['selector after a digit', '1\uFE0F2', '1⟦U+FE0F⟧2'],
  ])('shows a joiner that joins nothing (web-906-03): %s', (_name, text, shown) => {
    expect(show(text)).toBe(shown);
  });

  it.each([
    'می\u200Cخواهم گزارش روزانه', 'क्\u200Dष और क्\u200Cष', 'ශ්\u200Dරී ලංකා', 'Family 👨\u200D👩\u200D👧 and 👩🏽\u200D💻, 🏳️\u200D🌈, ❤️\u200D🔥, 1️⃣',
    'Сухо: он сох, а рука у уха', 'Αναφορά και ποιο', 'а α',
    'Я сказал: её нет, сухо́', 'Її ім’я Оксана', 'so 𝑥 = 2 in ℝ', 'カタカナ　ｶﾀｶﾅ',
    'Résumé quotidien : « été »\u00A0!\n\tÀ bientôt.', 'Ежедневный отчёт для Slack', 'Slackの通知を送る。', 'تقرير يومي', 'Größe {{ node.body }}', 'Careful ⚠️ 🚀',
  ])('leaves ordinary text alone: %s', (text) => {
    expect(show(text)).toBe(text);
    expect(hasHiddenCharacters(text)).toBe(false);
  });

  it('takes time in proportion to the length of the content', () => {
    // Computing time, not elapsed time: a busy machine must not decide.
    const timeFor = (share: number): number => {
      const start = process.cpuUsage();
      show('a.'.repeat(500_000 * share));
      show('а'.repeat(500_000 * share) + 'a');
      show('\u202Ea'.repeat(200_000 * share));
      show('рау '.repeat(200_000 * share));
      show('рοу '.repeat(200_000 * share));
      show('р\u0301'.repeat(400_000 * share));
      show('ｐ'.repeat(400_000 * share));
      show('\u200C'.repeat(500_000 * share));
      const { user, system } = process.cpuUsage(start);
      return user + system;
    };
    // The best of several, for the first one also compiles.
    const short = Math.min(...Array.from({ length: 4 }, () => timeFor(1 / 8)));
    // Eight times the length: about 8 times the time, and up to 64 times if it were quadratic. No limit in seconds, for that depends on the machine.
    expect(timeFor(1) / short).toBeLessThan(16);
  }, 60_000);
});
