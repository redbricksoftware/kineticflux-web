import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';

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
// (runner/src/components/data-mapper/transforms/builtins.ts).  The pattern cap
// prevents catastrophic-backtracking regex patterns from hanging the tab
// (client-side ReDoS).  The input cap prevents the browser from locking up on
// a multi-MB string.  NOTE: do NOT import from the runner package — it pulls in
// Node.js / NestJS / TypeORM which crash the browser.
const REGEX_PATTERN_MAX = 500;
const REGEX_INPUT_MAX = 1_000_000; // 1 MB — mirrors runner constant
const REGEX_FLAGS_ALLOWED = /^[gimsuy]*$/;

export function applyBuiltinInBrowser(op: BuiltinOpENUM, value: unknown, args: Args): unknown {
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
      const n = Number(value);
      if (Number.isNaN(n)) throw new Error(`PARSE_NUMBER: not a number — ${String(value)}`);
      return n;
    }
    case BuiltinOpENUM.PARSE_DATE: {
      const d = new Date(String(value));
      if (Number.isNaN(d.getTime())) throw new Error(`PARSE_DATE: invalid date — ${String(value)}`);
      return d.toISOString();
    }
    case BuiltinOpENUM.FORMAT_DATE: {
      const fmt = args?.['format'];
      if (typeof fmt !== 'string') throw new Error('FORMAT_DATE requires args.format: string');
      const d = new Date(String(value));
      if (Number.isNaN(d.getTime())) throw new Error(`FORMAT_DATE: invalid date — ${String(value)}`);
      const pad = (n: number, w = 2) => String(n).padStart(w, '0');
      // web-23-F1: use sequential first-occurrence .replace() to match the runner's
      // formatDate() exactly (runner/src/components/data-mapper/transforms/builtins.ts).
      // A global-regex tokenizer replaces ALL occurrences of each token while the runner
      // only replaces the FIRST — they diverge on repeated tokens like 'MM/MM'.
      return fmt
        .replace('YYYY', String(d.getUTCFullYear()))
        .replace('MM', pad(d.getUTCMonth() + 1))
        .replace('DD', pad(d.getUTCDate()))
        .replace('HH', pad(d.getUTCHours()))
        .replace('mm', pad(d.getUTCMinutes()))
        .replace('ss', pad(d.getUTCSeconds()));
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
      let re: RegExp;
      try { re = new RegExp(pattern, flagsStr); }
      catch (err) { throw new Error(`REGEX_REPLACE: invalid pattern '${pattern}': ${(err as Error).message}`, { cause: err }); }
      // XC-injection-sandbox-F11: cap input length to prevent a catastrophic
      // pattern from hanging the tab indefinitely (client-side ReDoS).  Mirrors
      // the runner's REGEX_INPUT_MAX guard so preview and run-time fail the same way.
      const input = toStringSafe(value);
      if (input.length > REGEX_INPUT_MAX) {
        throw new Error(`REGEX_REPLACE: input exceeds ${REGEX_INPUT_MAX} chars`);
      }
      return input.replace(re, replacement);
    }
    default: { const _ex: never = op; throw new Error(`unhandled op ${_ex}`); }
  }
}
