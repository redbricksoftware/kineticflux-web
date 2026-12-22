/**
 * Text of a stranger as it is stored, for somebody who has to judge it. A browser
 * draws nothing for some characters, reorders the line for others, and has letters
 * that look like ASCII ones, so that an address can read as another address.
 */

/** A JSON escape, whose letter is not one of the next word, or what stands between spaces, quotes and brackets. */
const PIECE = /\\(?:u[\da-f]{4}|["\\/bfnrt])|[^\s"'<>(){}[\]\\]+/gu;
const IS_ADDRESS = /:\/\/|[\p{L}\p{N}][.@][\p{L}\p{N}]/u;
const NOT_ASCII = /\P{ASCII}/gu;
const WORD = /[\p{L}\p{M}]+/gu;
/**
 * Letters that pass for a Latin one: those with one in Unicode's confusables.txt,
 * without Cyrillic ones that differ to the eye (г, ш), and with к, which it leaves out.
 */
const PASSES_FOR_LATIN = {
  Greek: 'ͿΑΒΕΖΗΙΚΜΝΟΡΤΥΧαγικνορσυϒϜϱϲϳϸϹϺᴦ𐅾𐆋𝈇𝈌𝈍𝈓𝈖𝈪',
  Cyrillic: 'ЅІЈАВЕКМНОРСТУХЬаекорсухѕіјѴѵҮүҺһҽӀӏԁԌԚԛԜԝᲂᲃꙇ',
  Cherokee: 'ᎠᎡᎢᎥᎩᎪᎫᎬᎳᎷᎻᎽᏀᏂᏃᏏᏒᏔᏕᏙᏚᏞᏟᏢᏦᏧᏳᏴꭵꮁꮃꮓꮤꮩꮪꮯ',
  Lisu: 'ꓐꓑꓒꓓꓔꓖꓗꓙꓚꓜꓝꓟꓠꓡꓢꓣꓦꓧꓪꓫꓬꓮꓰꓲꓳꓴ',
  Coptic: 'ϭⲂⲅⲌⲍⲎⲒⲓⲔⲘⲚⲞⲟⲢⲣⲤⲥⲦⲨⲩⲬⲽⳎⳏⳐ',
  Armenian: 'ՍՏՕագզհյոռսցւքօ',
};
const SCRIPTS = Object.entries(PASSES_FOR_LATIN).map(([name, letters]) => ({
  name,
  letter: new RegExp(`\\p{Script=${name}}`, 'u'),
  looksLatin: new RegExp(`^[${letters}]+$`, 'u'),
}));
/** An escape or what stands here for a character already, the end of a line, or a word. */
const TOKEN = /\\u[\da-f]{4}|\\["\\/bft]|⟦(?:\S )?U\+[\dA-F]{4,6}⟧|(?<end>[\r\n]|\\[rn])|(?<word>[\p{L}\p{M}]+)/gu;
/** The scripts with letters that look like Latin ones. */
const LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Coptic}\p{Script=Lisu}]/gu;
/** The scripts whose writing needs joiners: Arabic, also for Persian and Urdu, Syriac, and those of India and Sri Lanka. */
const JOINS = '[\\p{scx=Arab}\\p{scx=Syrc}\\p{scx=Deva}\\p{scx=Beng}\\p{scx=Guru}\\p{scx=Gujr}\\p{scx=Orya}\\p{scx=Taml}\\p{scx=Telu}\\p{scx=Knda}\\p{scx=Mlym}\\p{scx=Sinh}]';
/** Shown only by their number: they would combine with the text around them, or reorder it. */
const ONLY_NUMBER = /[\p{C}\p{M}\p{Default_Ignorable_Code_Point}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

const HAS_ASCII_LETTER = /[a-z]/i;

const numberOf = (c: string) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
const numbered = (c: string) => `⟦${numberOf(c)}⟧`;
const named = (c: string) => (ONLY_NUMBER.test(c) ? numbered(c) : `⟦${c} ${numberOf(c)}⟧`);

/** What has a use inside an emoji, and between letters of a script that joins them. */
const IN_USE = [
  '(?<=\\p{Extended_Pictographic})\\uFE0F',
  '(?<=[0-9#*])\\uFE0F(?=\\u20E3)',
  '(?<=\\p{Extended_Pictographic}[\\uFE0F\\p{Emoji_Modifier}]?)\\u200D(?=\\p{Extended_Pictographic})',
  `(?<=${JOINS})[\\u200C\\u200D](?=${JOINS})`,
].join('|');
/** Without a visible form of their own. Not: line breaks, tabs, and the usual wide spaces. */
const INVISIBLE = new RegExp(
  `(?!${IN_USE})(?![\\n\\r\\t])[\\p{C}\\p{Default_Ignorable_Code_Point}\\u1680\\u2000-\\u200A\\u2028\\u2029\\u205F\\u2800]`, 'gu',
);

/**
 * `⟦ѕсоре Cyrillic⟧` for a word that could be a Latin one, letter by letter. Many
 * words of such a language are like that (сухо, και), so not if the next clear word
 * on the line, before or after it, is of the same script. One letter says nothing.
 */
function showLookalikeWords(text: string): string {
  if (!SCRIPTS.some(({ letter }) => letter.test(text))) return text;
  let shown = '';
  let copied = 0;
  let before: string | undefined;
  let waiting: Array<{ at: number; word: string; script: string }> = [];
  const decide = (after: string | undefined) => {
    for (const { at, word, script } of waiting) {
      if (script === before || script === after) continue;
      shown += `${text.slice(copied, at)}⟦${word} ${script}⟧`;
      copied = at + word.length;
    }
    waiting = [];
    before = after;
  };
  for (const { index, groups } of text.matchAll(TOKEN)) {
    const word = groups!.word;
    if (groups!.end) decide(undefined);
    if (!word) continue;
    const script = SCRIPTS.find(({ letter }) => letter.test(word));
    if (!script?.looksLatin.test(word)) decide(script?.name);
    else if ([...word].length > 1) waiting.push({ at: index, word, script: script.name });
  }
  decide(undefined);
  return shown + text.slice(copied);
}

/** `⟦U+202E⟧` in place of an invisible character, and `⟦а U+0430⟧` for one that can pass for ASCII. */
export function showHiddenCharacters(text: string): string {
  const withLetters = text.replace(PIECE, (piece) => {
    if (piece.startsWith('\\') || !HAS_ASCII_LETTER.test(piece)) return piece;
    if (IS_ADDRESS.test(piece)) return piece.replace(NOT_ASCII, named);
    return piece.replace(WORD, (word) => (HAS_ASCII_LETTER.test(word) ? word.replace(LOOKALIKE, named) : word));
  });
  return showLookalikeWords(withLetters).replace(INVISIBLE, numbered);
}

export function hasHiddenCharacters(text: string): boolean {
  return showHiddenCharacters(text) !== text;
}
