import { describe, it, expect } from 'vitest';

/**
 * Locale-parity gate (the standing "W2" check).
 *
 * Every namespace present in `en` must have the IDENTICAL set of leaf keys in
 * `fr` and `es`, and no locale may carry a namespace `en` lacks. From now on,
 * any wave that adds an `en` key must mirror it to `fr` + `es` (translated or, for
 * long copy, an en-placeholder) or this test fails — that is intentional.
 *
 * The resource files are a MIX of flat dotted keys (e.g. `common.json`,
 * `runs.json`) and nested objects (e.g. `platform.json`, the `agents.*` subtree
 * in `settings.json`). We therefore recursively flatten each namespace to full
 * leaf paths before comparing, so drift inside a nested object is caught too.
 */

// Eagerly pull every resource JSON. Keys look like
// '../resources/en/common.json'. Vite injects the parsed module under
// `.default` for JSON; fall back to the module itself for safety.
const modules = import.meta.glob('../resources/*/*.json', { eager: true });

type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];
interface JsonObject {
  [key: string]: JsonValue;
}

function flattenLeafKeys(value: JsonValue, prefix = '', acc: Set<string> = new Set()): Set<string> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      const next = prefix ? `${prefix}.${k}` : k;
      flattenLeafKeys(v, next, acc);
    }
  } else {
    acc.add(prefix);
  }
  return acc;
}

function moduleToJson(mod: unknown): JsonObject {
  const candidate =
    mod !== null && typeof mod === 'object' && 'default' in mod
      ? (mod as { default: unknown }).default
      : mod;
  if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new Error('Resource module did not resolve to a JSON object');
  }
  return candidate as JsonObject;
}

// Build { locale: { namespace: Set<flatLeafKey> } }
const PATH_RE = /\.\.\/resources\/([^/]+)\/([^/]+)\.json$/;
const byLocale: Record<string, Record<string, Set<string>>> = {};

for (const [path, mod] of Object.entries(modules)) {
  const m = PATH_RE.exec(path);
  const locale = m?.[1];
  const namespace = m?.[2];
  if (locale === undefined || namespace === undefined) {
    throw new Error(`Unexpected resource path shape: ${path}`);
  }
  const keys = flattenLeafKeys(moduleToJson(mod));
  (byLocale[locale] ??= {})[namespace] = keys;
}

const REFERENCE_LOCALE = 'en';
const OTHER_LOCALES = ['fr', 'es'] as const;

function diffMessage(
  locale: string,
  namespace: string,
  missing: string[],
  orphaned: string[],
): string {
  const lines = [`Locale "${locale}" namespace "${namespace}" is out of parity with "${REFERENCE_LOCALE}":`];
  if (missing.length) {
    lines.push(`  Missing (${missing.length}) — present in en, absent here:`);
    for (const k of missing.sort()) lines.push(`    - ${k}`);
  }
  if (orphaned.length) {
    lines.push(`  Orphaned (${orphaned.length}) — present here, absent in en:`);
    for (const k of orphaned.sort()) lines.push(`    + ${k}`);
  }
  return lines.join('\n');
}

function namespacesFor(locale: string): Record<string, Set<string>> {
  return byLocale[locale] ?? {};
}

function keysFor(locale: string, namespace: string): Set<string> {
  return namespacesFor(locale)[namespace] ?? new Set<string>();
}

const enNamespaces = Object.keys(namespacesFor(REFERENCE_LOCALE));

describe('i18n locale parity', () => {
  it('discovers the en reference resource set', () => {
    expect(enNamespaces.length).toBeGreaterThan(0);
  });

  for (const locale of OTHER_LOCALES) {
    describe(`locale "${locale}"`, () => {
      it(`has every namespace present in "${REFERENCE_LOCALE}"`, () => {
        const localeNamespaces = new Set(Object.keys(namespacesFor(locale)));
        const missingNs = enNamespaces.filter((ns) => !localeNamespaces.has(ns));
        expect(
          missingNs,
          `Locale "${locale}" is missing whole namespace(s): ${missingNs.join(', ')}`,
        ).toEqual([]);
      });

      it(`introduces no namespace "${REFERENCE_LOCALE}" lacks`, () => {
        const enNs = new Set(enNamespaces);
        const extraNs = Object.keys(namespacesFor(locale)).filter((ns) => !enNs.has(ns));
        expect(
          extraNs,
          `Locale "${locale}" has namespace(s) absent from "${REFERENCE_LOCALE}": ${extraNs.join(', ')}`,
        ).toEqual([]);
      });

      for (const namespace of enNamespaces) {
        it(`has identical leaf keys for "${namespace}"`, () => {
          const enKeys = keysFor(REFERENCE_LOCALE, namespace);
          const localeKeys = keysFor(locale, namespace);
          const missing = [...enKeys].filter((k) => !localeKeys.has(k));
          const orphaned = [...localeKeys].filter((k) => !enKeys.has(k));
          expect(
            missing.length === 0 && orphaned.length === 0,
            diffMessage(locale, namespace, missing, orphaned),
          ).toBe(true);
        });
      }
    });
  }
});
