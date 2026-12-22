/**
 * Text of a stranger as it is stored, for somebody who has to judge it. A browser
 * draws nothing for some characters, reorders the line for others, and has letters
 * that look like ASCII ones, so that an address can read as another address.
 */

/** Without a visible form of their own. Not: line breaks, tabs, the usual wide spaces, and the selector that belongs to an emoji. */
const INVISIBLE = /(?!(?<=\p{Extended_Pictographic})\uFE0F)(?![\n\r\t])[\p{C}\p{Default_Ignorable_Code_Point}\u1680\u2000-\u200A\u2028\u2029\u205F\u2800]/gu;
/** A JSON escape, whose letter is not one of the next word, or what stands between spaces, quotes and brackets. */
const PIECE = /\\(?:u[\da-f]{4}|["\\/bfnrt])|[^\s"'<>(){}[\]\\]+/gu;
const IS_ADDRESS = /:\/\/|[\p{L}\p{N}][.@][\p{L}\p{N}]/u;
const NOT_ASCII = /\P{ASCII}/gu;
const WORD = /[\p{L}\p{M}]+/gu;
/** The scripts with letters that look like Latin ones. */
const LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}\p{Script=Coptic}\p{Script=Lisu}]/gu;
/** Shown only by their number: they would combine with the text around them, or reorder it. */
const ONLY_NUMBER = /[\p{C}\p{M}\p{Default_Ignorable_Code_Point}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

const HAS_ASCII_LETTER = /[a-z]/i;

const numberOf = (c: string) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
const numbered = (c: string) => `⟦${numberOf(c)}⟧`;
const named = (c: string) => (ONLY_NUMBER.test(c) ? numbered(c) : `⟦${c} ${numberOf(c)}⟧`);

/** `⟦U+202E⟧` in place of an invisible character, and `⟦а U+0430⟧` for one that can pass for ASCII. */
export function showHiddenCharacters(text: string): string {
  return text
    .replace(PIECE, (piece) => {
      if (piece.startsWith('\\') || !HAS_ASCII_LETTER.test(piece)) return piece;
      if (IS_ADDRESS.test(piece)) return piece.replace(NOT_ASCII, named);
      return piece.replace(WORD, (word) => (HAS_ASCII_LETTER.test(word) ? word.replace(LOOKALIKE, named) : word));
    })
    .replace(INVISIBLE, numbered);
}

export function hasHiddenCharacters(text: string): boolean {
  return showHiddenCharacters(text) !== text;
}
