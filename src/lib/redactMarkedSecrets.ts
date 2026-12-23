/**
 * Finds secrets by what stands around them: the user information of a URL, an
 * Authorization or Cookie header, a connection string, `password=…`, a JSON
 * member, a private key. Such a secret can look like any word, so the search for
 * secret-LOOKING text in redactRunOutput.ts misses it (web-903-03).
 *
 * In prose the same words stand before ordinary text ("Invalid password: must
 * be…"), so after a colon an unquoted value counts only if it is no plain word.
 */
import { isHarmlessTokenKey, splitKeyWords } from '@/lib/redactCredentials';

const REDACTED = '[redacted]';

const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;

// A password may hold a raw `@`, or a raw `/` unless it reads as `host:port/`.
const URL_PASSWORD =
  /([a-z][a-z0-9+.-]{1,30}:\/\/[^\s/?#"'<>@:]{0,200}:)(?:[^\s/?#"'<>]{1,400}|(?!\d{1,5}[/?#])[^\s?#"'<>@]{1,400})@/gi;

/** Webhook addresses: whoever has one can post, so the part that nobody can guess is the secret. */
const SLASH = String.raw`\\{0,8}/`;
const WEBHOOK_URLS = [
  String.raw`(hooks\.slack(?:-gov)?\.com${SLASH}(?:services|workflows|triggers)${SLASH})(?:${SLASH}|[\w-])+`,
  String.raw`(${SLASH}bot\d{1,20}:)[\w-]+`, // Telegram, also on a server of one's own
  String.raw`(discord(?:app)?\.com${SLASH}api${SLASH}(?:v\d{1,3}${SLASH})?webhooks${SLASH}\d{1,20}${SLASH})[\w-]+`,
  String.raw`(\.webhook\.office\.com${SLASH}webhookb2${SLASH})(?:${SLASH}|[\w@-])+`,
].map((source) => new RegExp(source, 'gi'));

const COOKIE = /(?<![\w-])((?:set-)?cookie\\*["']?[ \t]*:[ \t]*(?:\\*["'])?)(?=[^\s=;,]{1,200}=)[^\r\n"'\\]+/gi;

const AUTHORIZATION = /(?<![\w-])(?:proxy-)?authorization\\*["']?[ \t]*[:=][ \t]*(\\*["'])?/gi;
/** Schemes with a list of parameters, any of which may be the secret one. */
const PARAMETER_SCHEME = /(?:Digest|AWS4-HMAC-SHA256|Signature|OAuth|Hawk|MAC)[ \t]+[^\s=]+=[^\r\n]*/iy;
const TOKEN_SCHEME = /(?:Basic|Bearer|Token|Api-?Key|Key|Negotiate|NTLM)[ \t]+([^\s,;"'&]+)/iy;
const BARE_CREDENTIAL = /[^\s,;"'&]+/y;

const BASIC = /\bBasic[ \t]+([A-Za-z0-9+/_-]{6,}={0,2})(?![\w=])/g;

const ASSIGNMENT = /(?<![A-Za-z0-9_])([A-Za-z_][\w.-]{0,79})(\\*["'])?[ \t]*([:=])(?!=)[ \t]*(\\*["'])?/g;
// Not beyond a comma that starts the next `key=`.
const UNQUOTED_VALUE = /(?:(?!,[\w.-]{1,80}=)[^\s&;"'<>])+/y;

const ALWAYS_SECRET = /(?:password|passwd|passphrase|passcode|secret|token|apikey|accesskey|secretkey|privatekey|credential)$/;
/** Too common in prose to count before a colon. */
const SECRET_IN_ASSIGNMENTS = new Set(['pass', 'pwd', 'sig', 'signature']);
const SECRET_KEY_KINDS = new Set(['api', 'access', 'account', 'encryption', 'master', 'private', 'secret', 'shared', 'signing']);

/** What stands for no value, for a value elsewhere, or for one that is hidden already. */
const NO_SECRET = /^(?:null|undefined|none|nil|true|false|\*+|\[redacted\].*|\{\{.*|\$[A-Z_{(].*|%[A-Z_]+%)$/is;

const isWord = (value: string) => /^[A-Za-z]?[a-z]+$/.test(value);
/** What a parser quotes after "unexpected token:", a word of the language or its punctuation. */
const isSyntax = (value: string) => /^(?:[a-z]{1,20}|[^a-z0-9]{1,3})$/i.test(value);
const hasLetterAndDigit = (value: string) => /[a-z]/i.test(value) && /\d/.test(value);

function matchAt(rx: RegExp, text: string, at: number): RegExpExecArray | null {
  rx.lastIndex = at;
  return rx.exec(text);
}

/** The end of a quoted value: its closing quote, or the end of the line if it was cut off. */
function endOfQuoted(text: string, at: number, quote: string): number {
  for (let end = text.indexOf(quote, at); end !== -1; end = text.indexOf(quote, end + 1)) {
    if (quote.length > 1 || text[end - 1] !== '\\') return end;
  }
  const newline = text.indexOf('\n', at);
  return newline === -1 ? text.length : newline;
}

/** Replaces, after each match of `marker`, the text up to where `endOf` says that the secret ends. */
function redactAfter(text: string, marker: RegExp, endOf: (match: RegExpMatchArray, at: number) => number | undefined): string {
  let out = '';
  let done = 0;
  for (const match of text.matchAll(marker)) {
    if (match.index < done) continue; // inside what is hidden already
    const at = match.index + match[0].length;
    const end = endOf(match, at);
    if (end === undefined || end <= at) continue;
    out += text.slice(done, at) + REDACTED;
    done = end;
  }
  return out + text.slice(done);
}

function isSecretKey(key: string, separator: string): boolean {
  if (isHarmlessTokenKey(key)) return false;
  const words = splitKeyWords(key);
  const last = words.at(-1) ?? '';
  if (ALWAYS_SECRET.test(last)) return true;
  if (last === 'key') return SECRET_KEY_KINDS.has(words.at(-2) ?? '');
  return separator === '=' && SECRET_IN_ASSIGNMENTS.has(last);
}

function isBasicCredential(encoded: string): boolean {
  try {
    const decoded = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    return /^[\x20-\x7e]*:[\x20-\x7e]*$/.test(decoded);
  } catch {
    return false;
  }
}

function endOfAuthorization(text: string, quote: string | undefined, at: number): number | undefined {
  if (quote !== undefined) {
    const end = endOfQuoted(text, at, quote);
    const value = text.slice(at, end);
    return isWord(value) || NO_SECRET.test(value) ? undefined : end;
  }
  const parameters = matchAt(PARAMETER_SCHEME, text, at);
  if (parameters) return at + parameters[0].length;
  const token = matchAt(TOKEN_SCHEME, text, at);
  if (token) return isWord(token[1]!) || NO_SECRET.test(token[1]!) ? undefined : at + token[0].length;
  const bare = matchAt(BARE_CREDENTIAL, text, at)?.[0] ?? '';
  return bare.length >= 8 && hasLetterAndDigit(bare) ? at + bare.length : undefined;
}

function endOfAssigned(text: string, match: RegExpMatchArray, at: number): number | undefined {
  const [, key, keyQuote, separator, quote] = match;
  if (!isSecretKey(key!, separator!)) return undefined;
  if (quote !== undefined) {
    const end = endOfQuoted(text, at, quote);
    const quoted = text.slice(at, end);
    if (NO_SECRET.test(quoted)) return undefined;
    // `unexpected token: 'FROM'`, but not `{ token: 'abc' }`.
    const inProse = separator === ':' && keyQuote === undefined && /^tokens?$/i.test(key!) && /[a-z] $/i.test(text.slice(Math.max(0, match.index! - 2), match.index));
    return inProse && isSyntax(quoted) ? undefined : end;
  }
  let value = matchAt(UNQUOTED_VALUE, text, at)?.[0] ?? '';
  if (value === '' || NO_SECRET.test(value)) return undefined;
  // A list or an object, such as the messages of a refused form: {"password":["is too short"]}.
  if (/^[[{][[{\]}\\]*,?$/.test(value)) return undefined;
  // In `…;Password=two words;…` only the semicolon ends the value.
  if (separator === '=' && text[match.index! - 1] === ';') return at + /^[^;"'\r\n]*/.exec(text.slice(at, at + 400))![0].length;
  value = value.replace(/[,.)\]}]{1,10}$/, '');
  if (separator === ':' && keyQuote === undefined && !(value.length >= 6 && hasLetterAndDigit(value))) return undefined;
  return at + value.length;
}

export function redactMarkedSecrets(text: string): string {
  let out = text
    .replace(PRIVATE_KEY, REDACTED)
    .replace(URL_PASSWORD, `$1${REDACTED}@`)
    .replace(COOKIE, `$1${REDACTED}`);
  for (const url of WEBHOOK_URLS) out = out.replace(url, `$1${REDACTED}`);
  const afterHeaders = out;
  out = redactAfter(afterHeaders, AUTHORIZATION, (match, at) => endOfAuthorization(afterHeaders, match[1], at));
  out = out.replace(BASIC, (whole, encoded: string) => (isBasicCredential(encoded) ? REDACTED : whole));
  const beforeAssignments = out;
  return redactAfter(beforeAssignments, ASSIGNMENT, (match, at) => endOfAssigned(beforeAssignments, match, at));
}
