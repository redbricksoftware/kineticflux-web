import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';
import type { RegexReplace } from './regexInWorker';

type Args = Record<string, unknown> | undefined;

// web-23-F2: mirror runner's toStringSafe so object/array inputs JSON-encode
// instead of producing '[object Object]'.
function toStringSafe(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  try {
    return JSON.stringify(value) ?? Object.prototype.toString.call(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

// web-23-F2 / XC-injection-sandbox-F11: mirror runner's REGEX_REPLACE caps
// (runner/src/components/data-mapper/transforms/builtins.ts), so that the preview
// refuses what a run refuses. They do not prevent a pattern that takes forever:
// `regexReplace` does.  NOTE: do NOT import from the runner package — it pulls in
// Node.js / NestJS / TypeORM which crash the browser.
const REGEX_PATTERN_MAX = 500;
const REGEX_INPUT_MAX = 1_000_000; // 1 MB — mirrors runner constant
const REGEX_REPLACEMENT_MAX = 10_000;
const REGEX_FLAGS_ALLOWED = /^[gimsuy]*$/;

export function applyBuiltinInBrowser(op: BuiltinOpENUM, value: unknown, args: Args, regexReplace: RegexReplace): unknown {
  switch (op) {
    case BuiltinOpENUM.TRIM: return toStringSafe(value).trim();
    case BuiltinOpENUM.LOWERCASE: return toStringSafe(value).toLowerCase();
    case BuiltinOpENUM.UPPERCASE: return toStringSafe(value).toUpperCase();
    case BuiltinOpENUM.IF_BLANK: {
      const r = args?.['replacement'];
      if (typeof r !== 'string') throw new Error('IF_BLANK requires args.replacement: string');
      return value === null || value === undefined || value === '' ? r : value;
    }
    case BuiltinOpENUM.DEFAULT: {
      if (!args || !('value' in args)) throw new Error('DEFAULT requires args.value');
      return value === undefined ? args['value'] : value;
    }
    case BuiltinOpENUM.PARSE_NUMBER: {
      // Number() makes 0 of null, blank text and []. A missing amount is no zero.
      const blank = value === null || typeof value === 'object' || (typeof value === 'string' && value.trim() === '');
      const n = blank ? NaN : Number(value);
      if (Number.isNaN(n)) throw new Error(`PARSE_NUMBER: not a number — ${toStringSafe(value) || 'empty'}`);
      return n;
    }
    case BuiltinOpENUM.PARSE_DATE: {
      const fmt = args?.['format'];
      if (typeof fmt === 'string' && fmt.trim() !== '') return parseDate(toStringSafe(value), fmt).toISOString();
      const d = parseInUtc(String(value));
      if (Number.isNaN(d.getTime())) throw new Error(`PARSE_DATE: invalid date — ${String(value)}`);
      return d.toISOString();
    }
    case BuiltinOpENUM.FORMAT_DATE: {
      const fmt = args?.['format'];
      if (typeof fmt !== 'string') throw new Error('FORMAT_DATE requires args.format: string');
      const d = parseInUtc(String(value));
      if (Number.isNaN(d.getTime())) throw new Error(`FORMAT_DATE: invalid date — ${String(value)}`);
      return formatDate(d, fmt);
    }
    case BuiltinOpENUM.REGEX_REPLACE: {
      const pattern = args?.['pattern'];
      const replacement = args?.['replacement'];
      const flags = args?.['flags'];
      if (typeof pattern !== 'string') throw new Error('REGEX_REPLACE requires args.pattern: string');
      if (typeof replacement !== 'string') throw new Error('REGEX_REPLACE requires args.replacement: string');
      // web-23-F2: mirror runner validation so browser preview matches run-time
      // pass/fail exactly (runner enforces a 500-char pattern cap and flag allowlist).
      if (pattern.length > REGEX_PATTERN_MAX) {
        throw new Error(`REGEX_REPLACE: pattern exceeds ${REGEX_PATTERN_MAX} chars`);
      }
      const flagsStr = typeof flags === 'string' ? flags : '';
      if (!REGEX_FLAGS_ALLOWED.test(flagsStr)) {
        throw new Error(`REGEX_REPLACE: invalid flags '${flagsStr}' (allowed: g,i,m,s,u,y)`);
      }
      try { new RegExp(pattern, flagsStr); }
      catch (err) { throw new Error(`REGEX_REPLACE: invalid pattern '${pattern}': ${(err as Error).message}`, { cause: err }); }
      const input = toStringSafe(value);
      if (input.length > REGEX_INPUT_MAX) {
        throw new Error(`REGEX_REPLACE: input exceeds ${REGEX_INPUT_MAX} chars`);
      }
      if (replacement.length > REGEX_REPLACEMENT_MAX) {
        throw new Error(`REGEX_REPLACE: replacement exceeds ${REGEX_REPLACEMENT_MAX} chars`);
      }
      return regexReplace({ pattern, flags: flagsStr, replacement, input });
    }
    default: { const _ex: never = op; throw new Error(`unhandled op ${_ex}`); }
  }
}

// A run reads a date without a time zone in UTC, for that is the zone of the runner. The browser
// reads it in the zone of the person. A date alone in ISO form is in UTC everywhere.
const HAS_ZONE = /\d\s*z\b|\b(?:utc?|gmt|[ecmp][sd]t)\b|:\d+(?:[.,:]\d+)*\s*(?:[ap]m\s*)?[+-]\s*\d/i;
const ISO_DATE = String.raw`^(?:\d{4}|[+-]\d{6})(?:-\d\d(?:-\d\d)?)?`;

function parseInUtc(text: string): Date {
  const date = new Date(text);
  if (Number.isNaN(date.getTime()) || HAS_ZONE.test(text.replace(/\([^)]*\)/g, '')) || new RegExp(`${ISO_DATE}$`).test(text)) return date;
  return new Date(new RegExp(`${ISO_DATE}T[\\d:.,]+$`).test(text) ? `${text}Z` : `${text} UTC`);
}

// The two below are the runner's, word for word.

function formatDate(d: Date, fmt: string): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  // Tokens ordered longest-first so 'YYYY' is tried before any shorter token.
  const tokens: ReadonlyArray<readonly [string, string]> = [
    ['YYYY', String(d.getUTCFullYear())],
    ['MM', pad(d.getUTCMonth() + 1)],
    ['DD', pad(d.getUTCDate())],
    ['HH', pad(d.getUTCHours())],
    ['mm', pad(d.getUTCMinutes())],
    ['ss', pad(d.getUTCSeconds())],
  ];
  let out = '';
  let i = 0;
  outer: while (i < fmt.length) {
    for (const [token, value] of tokens) {
      if (fmt.startsWith(token, i)) {
        out += value;
        i += token.length;
        continue outer;
      }
    }
    out += fmt[i];
    i += 1;
  }
  return out;
}

const DATE_TOKENS = { YYYY: 4, MM: 2, DD: 2, HH: 2, mm: 2, ss: 2 } as const;

/** Reads `text` by the tokens of `formatDate`, in UTC. What the format leaves out is the first month or day, or midnight. */
function parseDate(text: string, fmt: string): Date {
  const parts = { YYYY: -1, MM: 1, DD: 1, HH: 0, mm: 0, ss: 0 };
  const fail = (): never => {
    throw new Error(`PARSE_DATE: "${text.slice(0, 100)}" is not a date in the format ${fmt}`);
  };
  const input = text.trim();
  let at = 0;
  for (const piece of fmt.trim().match(/YYYY|MM|DD|HH|mm|ss|[^]/g) ?? []) {
    if (piece in DATE_TOKENS) {
      const token = piece as keyof typeof DATE_TOKENS;
      const digits = input.slice(at, at + DATE_TOKENS[token]);
      if (digits.length !== DATE_TOKENS[token] || !/^[0-9]+$/.test(digits)) fail();
      parts[token] = Number(digits);
      at += digits.length;
    } else {
      if (input[at] !== piece) fail();
      at += 1;
    }
  }
  if (parts.YYYY === -1) throw new Error(`PARSE_DATE: args.format "${fmt}" has no YYYY. It knows YYYY, MM, DD, HH, mm and ss.`);
  if (at !== input.length) fail();
  const date = new Date(0);
  date.setUTCFullYear(parts.YYYY, parts.MM - 1, parts.DD);
  date.setUTCHours(parts.HH, parts.mm, parts.ss);
  // 31 February would become 3 March.
  if (date.getUTCMonth() !== parts.MM - 1 || date.getUTCDate() !== parts.DD || date.getUTCHours() !== parts.HH || date.getUTCMinutes() !== parts.mm || date.getUTCSeconds() !== parts.ss) fail();
  return date;
}
