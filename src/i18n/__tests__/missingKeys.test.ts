import { describe, it, expect } from 'vitest';

/**
 * Ensures every static `t('...')` call in source files resolves to a key in
 * en, es, and fr resource files. Supports flat dotted keys, nested objects,
 * literal-dot keys inside nested objects (e.g. `form["provider.anthropic"]`),
 * explicit `{ ns: '...' }` options, and plural suffixes.
 */

const resourceModules = import.meta.glob('../resources/*/*.json', { eager: true });
const sourceModules = import.meta.glob('../../**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

type JsonObject = { [key: string]: unknown };

const resources: Record<string, Record<string, JsonObject>> = {};
for (const [filePath, mod] of Object.entries(resourceModules)) {
  const m = /\.\.\/resources\/([^/]+)\/([^/]+)\.json$/.exec(filePath);
  if (!m) continue;
  const [, locale, ns] = m;
  const json = (mod && typeof mod === 'object' && 'default' in mod
    ? (mod as { default: unknown }).default
    : mod) as JsonObject;
  (resources[locale!] ??= {})[ns!] = json;
}

function lookupKey(obj: JsonObject | undefined, key: string): boolean {
  if (!obj) return false;
  if (Object.prototype.hasOwnProperty.call(obj, key)) return true;
  const parts = key.split('.');
  for (let i = 1; i < parts.length; i++) {
    const head = parts.slice(0, i).join('.');
    const tail = parts.slice(i).join('.');
    const next = obj[head];
    if (next && typeof next === 'object' && !Array.isArray(next)) {
      if (lookupKey(next as JsonObject, tail)) return true;
    }
  }
  return false;
}

const PLURAL_SUFFIXES = ['', '_zero', '_one', '_two', '_few', '_many', '_other'];

function hasKey(locale: string, ns: string, key: string): boolean {
  const dict = resources[locale]?.[ns];
  return PLURAL_SUFFIXES.some((suf) => lookupKey(dict, `${key}${suf}`));
}

const LOCALES = ['en', 'es', 'fr'] as const;

describe('i18n static t() key coverage', () => {
  it('resolves every static t() call in en, es, and fr', () => {
    const missing: string[] = [];

    for (const [relPath, code] of Object.entries(sourceModules)) {
      if (
        relPath.includes('/__tests__/') ||
        relPath.includes('.test.') ||
        relPath.includes('.spec.') ||
        relPath.includes('/mocks/') ||
        relPath.includes('/test/')
      ) {
        continue;
      }

      const nsSet = new Set<string>();
      for (const m of code.matchAll(/useTranslation\(\s*\[([^\]]+)\]/g)) {
        for (const item of m[1]!.matchAll(/['"]([^'"]+)['"]/g)) {
          nsSet.add(item[1]!);
        }
      }
      for (const m of code.matchAll(/useTranslation\(\s*['"]([^'"]+)['"]/g)) {
        nsSet.add(m[1]!);
      }
      if (nsSet.size === 0) continue;
      const defaultNamespaces = [...nsSet];

      // Check bare `t('key', ...)` and aliased `tFoo('key', ...)` calls.
      for (const m of code.matchAll(/\bt(?:[A-Z]\w*)?\(\s*['"]([^'"]+)['"]([^)\n]*)/g)) {
        const raw = m[1]!;
        const rest = m[2] ?? '';
        // Skip dynamic prefixes like `t('admin:orgRole.' + role)` and explicit fallback strings.
        if (raw.endsWith('.')) continue;
        if (/^\s*,\s*['"]/.test(rest)) continue;

        const explicitNs = /ns\s*:\s*['"]([^'"]+)['"]/.exec(rest)?.[1];
        const colonIdx = raw.indexOf(':');
        const key = colonIdx >= 0 ? raw.slice(colonIdx + 1) : raw;
        const candidates =
          colonIdx >= 0
            ? [raw.slice(0, colonIdx)]
            : explicitNs
              ? [explicitNs]
              : defaultNamespaces;

        // `components` keys are sourced from runner manifests rather than en/components.json.
        if (candidates.every((c) => c === 'components')) continue;

        for (const locale of LOCALES) {
          const found = candidates.some((ns) => ns === 'components' || hasKey(locale, ns, key));
          if (!found) {
            missing.push(`${locale}: ${relPath} -> ${raw} (ns: ${candidates.join(', ')})`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
