import { BuiltinOpENUM } from '@kineticflux/shared-dto/dist/components/data-mapper/builtin-op.enum';

type Args = Record<string, unknown> | undefined;

export function applyBuiltinInBrowser(op: BuiltinOpENUM, value: unknown, args: Args): unknown {
  switch (op) {
    case BuiltinOpENUM.TRIM: return (value ?? '').toString().trim();
    case BuiltinOpENUM.LOWERCASE: return (value ?? '').toString().toLowerCase();
    case BuiltinOpENUM.UPPERCASE: return (value ?? '').toString().toUpperCase();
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
      let re: RegExp;
      try { re = new RegExp(pattern, typeof flags === 'string' ? flags : ''); }
      catch (err) { throw new Error(`REGEX_REPLACE: invalid pattern '${pattern}': ${(err as Error).message}`, { cause: err }); }
      return (value ?? '').toString().replace(re, replacement);
    }
    default: { const _ex: never = op; throw new Error(`unhandled op ${_ex}`); }
  }
}
