import { containsNestedSecret, isSensitiveNestedKey } from '@kineticflux/shared-dto/templates/templateFieldClassification';
import { isCredentialName } from '@kineticflux/shared-dto/templates/writtenCredential';
import { looksLikeSecretValue } from '@/lib/looksLikeSecretValue';

/** What is shown and copied in place of a credential. */
export const HIDDEN = '••••••••';

/** Stands for a hidden part until the value is text. The rules of shared-dto pass over it: it is neither text nor an object. */
const SECRET = Symbol('hidden');

/** As deep as shared-dto looks. */
const MAX_DEPTH = 64;

/** Names that the rule of shared-dto for the inputs of a manifest does not have. */
const isPasswordName = (name: string): boolean => /pwd|passwd|passphrase|passcode/i.test(name) || /^(?:pass|pw)$/i.test(name);

const isSecretName = (name: string): boolean => isCredentialName(name) || isPasswordName(name) || isSensitiveNestedKey(name) || /cookie$/i.test(name);

/**
 * The value of an input as text, to be read or copied before it is lost. What may be a credential is
 * hidden, and only that part of it: the rest of the headers is what somebody wants to note down.
 */
export function readableValue(name: string, value: unknown): string {
  if (!isVariable(value) && (isCredentialName(name) || isPasswordName(name))) return HIDDEN;
  const shown = withoutSecrets(value, 0);
  return typeof shown === 'string' ? shown : asJson(shown);
}

const isVariable = (value: unknown): boolean => typeof value === 'string' && /^\s*(?:(?:bearer|basic|token)\s+)?\{\{[^{}'"`]+\}\}\s*$/i.test(value) && !containsNestedSecret(value, looksLikeSecretValue);

const asJson = (value: unknown): string => JSON.stringify(value, (_key, part: unknown) => (part === SECRET ? HIDDEN : part), 1);

const holdsSecret = (value: unknown): boolean => containsNestedSecret(value, looksLikeSecretValue);

/** From the inside out, so that what still holds a secret at a level does so by a name of that level. */
function withoutSecrets(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return textWithoutSecrets(value, depth);
  if (value === null || typeof value !== 'object') return value;
  if (depth > MAX_DEPTH) return SECRET;
  if (Array.isArray(value)) {
    return value.map((item: unknown) => {
      const shown = withoutSecrets(item, depth + 1);
      if (!holdsSecret([shown])) return shown;
      return Array.isArray(shown) && shown.length === 2 ? [shown[0], SECRET] : SECRET; // ['Authorization', …]
    });
  }
  const entries = Object.entries(value).map(([name, part]: [string, unknown]): [string, unknown] => {
    if (typeof part === 'number' && isSensitiveNestedKey(name)) return [name, SECRET];
    const shown = withoutSecrets(part, depth + 1);
    return [name, holdsSecret({ [name]: shown }) ? SECRET : shown];
  });
  const shown = Object.fromEntries(entries);
  if (!holdsSecret(shown)) return shown;
  // A row of a table: `{ key: 'X-Api-Key', value: … }`.
  const row = Object.fromEntries(entries.map(([name, part]) => [name, /^values?$/i.test(name) ? SECRET : part]));
  return holdsSecret(row) ? SECRET : row;
}

function textWithoutSecrets(text: string, depth: number): string {
  if (holdsSecret(text)) return HIDDEN;
  if (/^\s*[[{]/.test(text) && !text.trimStart().startsWith('{{')) {
    const parsed = parsedJson(text);
    if (parsed !== undefined) {
      const shown = asJson(withoutSecrets(parsed, depth + 1));
      return shown === asJson(parsed) ? text : shown;
    }
  }
  // `{{steps.api.token}}` names a value and does not contain it.
  return text
    .split(/(\{\{[^{}]*\}\})/)
    .map((part, i) => (i % 2 === 1 ? (holdsSecret(part) ? HIDDEN : part) : literalWithoutSecrets(part)))
    .join('');
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

// Every pattern below has to take linear time: the text is of any length.

const literalWithoutSecrets = (text: string): string =>
  namedWithoutSecrets(text.replace(/:\/\/[^\s"'<>`]+/g, urlWithoutSecrets))
    .replace(/\b(basic|bearer)(\s{1,8})([\w+/=.~-]{8,})/gi, (all, scheme: string, space: string, token: string) => (/[\dA-Z=]/.test(token) ? scheme + space + HIDDEN : all))
    .replace(/[^\s"'`,;:()<>{}[\]|&?#=@•]{16,}/g, wordWithoutSecrets);

/** Parameters that carry a signature or a key in a URL and mean something else elsewhere. */
const URL_SECRET = /^(?:key|sig|signature|code|auth|hash|hmac)$|signature$/i;

/** `url` begins at its `://`. */
const urlWithoutSecrets = (url: string): string =>
  url
    .replace(/^(:\/\/[^:/?#@]*:)(?!\d{1,5}(?:[/?#]|$)).*@/, `$1${HIDDEN}@`)
    .replace(/^:\/\/([^:/?#@]{16,})@/, (all, user: string) => (/\d/.test(user) ? `://${HIDDEN}@` : all))
    .replace(/^(:\/\/hooks\.(?:slack|zapier)\.com\/).*/i, `$1${HIDDEN}`)
    .replace(/([?&#;])([^=&#;?]{1,100})=([^&#]+)/g, (all, start: string, name: string, value: string) =>
      isSecretName(name) || (URL_SECRET.test(name) && value.length >= 8) ? `${start}${name}=${HIDDEN}` : all,
    )
    .replace(/[^/?#&=:@•]{16,}/g, wordWithoutSecrets);

/** `Password=…;`, `X-Api-Key: …`, `"apiKey": "…"`. */
function namedWithoutSecrets(text: string): string {
  const value = /"[^"\n]*"|'[^'\n]*'|[^\s"',;&]+/y;
  let out = '';
  let done = 0;
  for (const match of text.matchAll(/(?<![\w-])([\w-]{1,64})["']?\s{0,8}[=:]\s{0,8}/g)) {
    const [before, name] = match;
    if (match.index < done || !isSecretName(name!)) continue;
    const start = match.index + before.length;
    // A header has the rest of its line, up to the quote that it stands in: `-H "Authorization: Digest …"`.
    const quote = /["']/.exec(text[match.index - 1] ?? '')?.[0];
    const isHeader = /authorization$|cookie$/i.test(name!) && !/["']/.test(before + (text[start] ?? ''));
    const rule = !isHeader ? value : quote === '"' ? /[^\n"]+/y : quote ? /[^\n']+/y : /[^\n]+/y;
    rule.lastIndex = start;
    const found = rule.exec(text)?.[0];
    // A call, an object, a number or a word of a program is no credential.
    if (!found || /^(?:[\w$.]+\(|[[{(]|(?:true|false|null|undefined|\d{1,4})$)/.test(found)) continue;
    out += text.slice(done, start) + HIDDEN;
    done = start + found.length;
  }
  return out + text.slice(done);
}

/** A key amid other text. More ordinary words are that long there than in a value of its own: names of files and of variables. */
function wordWithoutSecrets(word: string): string {
  if (!looksLikeSecretValue(word) || !/\d/.test(word)) return word;
  if (word.split(/[-_/.]/).every((part) => /^(?:[a-zA-Z]*|\d+|[vV]\d+)$/.test(part))) return word;
  if (word.includes('/') && !(/[a-z]/.test(word) && /[A-Z]/.test(word))) return word;
  return HIDDEN;
}
