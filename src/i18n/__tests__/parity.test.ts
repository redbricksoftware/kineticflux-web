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
 *
 * A second suite ("untranslated-value drift gate") flags keys where the
 * locale value is byte-identical to the English value — a strong signal that a
 * translation pass was skipped. Exemptions:
 *   - Keys whose English value is interpolation-only or a URL/path/ID.
 *   - Values ≤ 3 chars (abbreviations, punctuation, single digits).
 *   - Values that consist entirely of {{...}} interpolation placeholders.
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

function flattenLeafValues(
  value: JsonValue,
  prefix = '',
  acc: Map<string, string> = new Map(),
): Map<string, string> {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      const next = prefix ? `${prefix}.${k}` : k;
      flattenLeafValues(v, next, acc);
    }
  } else if (typeof value === 'string') {
    acc.set(prefix, value);
  }
  return acc;
}

// Build { locale: { namespace: Set<flatLeafKey> } }
// Also build { locale: { namespace: Map<key, value> } } for value-drift checks
const PATH_RE = /\.\.\/resources\/([^/]+)\/([^/]+)\.json$/;
const byLocale: Record<string, Record<string, Set<string>>> = {};
const byLocaleValues: Record<string, Record<string, Map<string, string>>> = {};

for (const [path, mod] of Object.entries(modules)) {
  const m = PATH_RE.exec(path);
  const locale = m?.[1];
  const namespace = m?.[2];
  if (locale === undefined || namespace === undefined) {
    throw new Error(`Unexpected resource path shape: ${path}`);
  }
  const parsed = moduleToJson(mod);
  const keys = flattenLeafKeys(parsed);
  const values = flattenLeafValues(parsed);
  (byLocale[locale] ??= {})[namespace] = keys;
  (byLocaleValues[locale] ??= {})[namespace] = values;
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

// ---------------------------------------------------------------------------
// Untranslated-value drift gate
//
// Flags keys whose locale value is byte-identical to the English value — a
// strong signal that a translation pass was skipped after the English string
// was added.
//
// HOW IT WORKS
// Rather than a hard zero-tolerance check (which would fail on the many
// legitimately-identical short labels, proper nouns, and technical terms),
// this gate is THRESHOLD-BASED.  Each {locale, namespace} pair has a
// pre-measured baseline count of en-identical non-exempt values.  The test
// fails only when the live count EXCEEDS the baseline — i.e. new untranslated
// strings were added without a translation.
//
// When you translate strings and the count drops, you must also lower the
// baseline so it stays tight.  When you add new strings that are
// intentionally identical (proper nouns, etc.), add them to the exemption
// list or increase the baseline with a comment explaining why.
//
// EXEMPTIONS (keys that may legitimately share the English value):
//   - Values ≤ 3 characters (abbreviations, punctuation, single digits).
//   - Values consisting entirely of {{...}} interpolation tokens and
//     non-alphabetic characters — no natural-language text to translate.
//   - Values that are valid URLs (start with http/https).
//   - Values that match a known proper-noun allowlist (service names,
//     technical terms, log-level labels, etc.) that are the same everywhere.
// ---------------------------------------------------------------------------

/** True when a string has no translatable text (only interpolations / symbols). */
function isInterpolationOnly(s: string): boolean {
  // Remove all {{...}} blocks, special symbols, punctuation, and short
  // technical tokens — if nothing remains the value has no natural-language
  // text that needs translation.
  const stripped = s
    .replace(/\{\{[^}]+\}\}/g, '')   // remove {{interpolations}}
    .replace(/\bms\b|\bmin\b|\bhr\b|\bpx\b/g, '') // unit suffixes
    .replace(/^v\b/g, '')            // leading version prefix "v"
    .replace(/\bv\d/g, '')           // "v123" version numbers
    .replace(/[→›·×✗🔒–—…»«]/gu, '') // special symbols / arrows
    .replace(/[\s:.,;!?|()[\]{}<>/*+\-=_@#$%^&~`"'\\]/g, '');
  return stripped.length === 0;
}

/**
 * Proper nouns and technical terms that are the same in all supported locales.
 * Add to this list deliberately; keep it conservative.
 */
const PROPER_NOUN_ALLOWLIST = new Set([
  // Product and service names
  'Assistant',  // same spelling in English and French (fr nav label + page title)
  'Zendesk', 'Slack', 'Stripe', 'Salesforce', 'HubSpot', 'GitHub', 'GitLab',
  'Google', 'Microsoft', 'Azure', 'AWS', 'Discord', 'Airtable', 'Notion',
  'Jira', 'Asana', 'Trello', 'Shopify', 'Twilio', 'SendGrid', 'Mailchimp',
  'PayPal', 'Braintree', 'Xero', 'QuickBooks', 'Dropbox', 'Box', 'Zoom',
  'Okta', 'Auth0', 'Datadog', 'PagerDuty', 'Sentry', 'Intercom',
  'SurveyMonkey', 'Typeform', 'Webex', 'DocuSign', 'Calendly', 'Zapier',
  'KineticFlux', 'Kinetic Flux', 'Assist', 'Anthropic', 'OpenAI', 'Ollama',
  'Ollama (local)',
  // MCP client names (program D task 14 Connection tab) — identical spelling
  // in en/fr/es, same rationale as the other product names above.
  'Claude Desktop', 'Claude Code', 'Gemini',
  // Platform concepts that are the same as proper nouns in context
  'Flow', 'Vertex', 'Edge', 'Connector', 'Component', 'Trigger',
  'Webhook', 'Token',
  // Log levels and status codes
  'DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL',
  // UI labels legitimately identical across all three languages
  'Admin', 'Agents', 'Description', 'Actions', 'Type', 'Total', 'Version',
  'Migration', 'Notes', 'Secrets', 'Flows', 'Config', 'Info', 'Manual',
  'Sandbox', 'Production', 'Endpoint', 'Visual', 'Test', 'Error', 'Panel',
  'Color', 'Route', 'Services', 'Action', 'Queue', 'Health', 'Secret',
  'Region', 'Bucket', 'Namespace', 'Topic', 'Email', 'Status', 'Message',
  'Arguments', 'Support',
  // International brand/industry terms (same in fr/es)
  'Communications', 'E-Commerce', 'HRIS', 'Amazon',
  // Technical identifiers / code
  'JavaScript', '$source', 'value', 'loopVertexId', 'parent', 'total',
  'text-delta', 'breaking',
  // Language names (displayed in their own language — legitimately identical to en key)
  'English', 'Français', 'Español',
  // "Idea" is the same spelling in English and Spanish (todos.kind.IDEA,
  // Flow Todos Task 7) — same rationale as "Assistant" above.
  'Idea',
  // "Notifications" is spelled identically in French (fr `bell.ariaLabel` +
  // `center.title`, Flux D Task 25) — es uses "Notificaciones" so this is a
  // fr-only coincidence, not a translation gap.
  'Notifications',
  // Placeholders that are technical strings, not natural language
  'sk-ant-…', 'acmedev', 'email@example.com',
  // Connector-app vendor SLUG placeholder (admin.connectorApps.addVendorPlaceholder):
  // the lowercase wire identifier svc stores, not the display name "Zendesk"
  // already allowlisted above. Identical in every locale by definition.
  'zendesk',
  // Technical terms / API values — same across all locales
  'Worker', 'Actor', 'HTTP {{code}}',
  // Technical enum/status values — these are API-level identifiers, not UI copy
  'redacted, unredacted_safe, dropped',
  // Version comparison format — pure technical notation, no translatable text
  'v{{cur}} → v{{latest}}',
  // Short iteration label — "iter" is a widely-understood abbreviation
  // used identically in technical UIs; revisit if UX requires localization
  // Flux Credit tier codenames (TierKeyENUM SWIFT/FOCUS/DEEP) — reserved
  // product tier names, kept unlocalized across all locales the same way
  // model names (e.g. "Sonnet") are never translated.
  'Swift', 'Focus', 'Deep',
  // NOTE: the fr `chip_label_with_date` en-identical string ("date" is spelled
  // the same in French) is NOT listed here — per this file's own convention,
  // a single isolated same-word exception belongs in the per-namespace
  // UNTRANSLATED_BASELINE bump below (see `template-picker: 1` in the fr
  // baseline), not the global allowlist.
]);

/**
 * Accepted-English namespaces: do NOT apply the threshold gate.
 * EMPTY since WEB-XUX-005 (2026-07-04): the `components` namespace was fully
 * translated for es/fr (~7,990 values per locale) and now has a tight
 * measured baseline below like every other namespace — new untranslated
 * English stubs written by meta's extract-component-i18n generator fail here.
 */
const ACCEPTED_ENGLISH_NAMESPACES = new Set<string>([]);

/**
 * Baseline: maximum number of non-exempt en-identical values allowed per
 * {locale, namespace}.  Must be ≥ the live count; test fails if live > baseline.
 * Lower this when strings get translated (keeps the gate tight).
 * Measured 2026-06-12 after WW4-i18n-locale translation pass.
 *
 * To LOWER a baseline: translate the remaining strings and subtract the count.
 * To ADD a string that is legitimately identical: add it to PROPER_NOUN_ALLOWLIST.
 * To RAISE a baseline: you must add a comment explaining WHY the strings are
 *   intentionally left in English (e.g. "technical API term with no fr/es equiv").
 */
const UNTRANSLATED_BASELINE: Record<string, Record<string, number>> = {
  fr: {
    // components: fully translated 2026-07-04 (WEB-XUX-005). The residue is
    // legitimately-identical values only: fr words spelled like English
    // (Page ×57, Contacts, Module, Format, Instructions, Date, …) and
    // technical terms (Cursor, sObject, ETag, cURL, Top K, Handlebars
    // Helpers/Partials, …). Kept as a namespace baseline instead of the
    // global PROPER_NOUN_ALLOWLIST so common words like "Page"/"Date" can't
    // mask real untranslated strings in other namespaces/locales.
    // +7 (i18n:extract-components Wave-1/2 pass, 2026-08-12): new Gusto/
    // HuggingFace/Qdrant/Square/Weaviate/WhatsApp component fields reusing
    // the same tolerated-cognate/technical-term classes as above — Page ×2
    // (gusto list pagination), UUID (gusto employee id, matches the existing
    // chartmogul_chartmogul_get_customer.outputs.uuid.label precedent),
    // Embeddings (ML loanword, no fr equivalent in use elsewhere in this
    // file), Points (Qdrant's own field name, same class as "Cursor"/
    // "sObject"), Note (matches the existing
    // pipedrive_pipedrive_add_activity.inputs.note.label precedent), Mode
    // (matches the existing core_delay/core_merge/kineticflux_memory
    // precedent), Messages (plain plural of the already-allowlisted
    // "Message").
    components: 240,
    admin: 2,            // quotes.detail.estimateRange format — format-only, no text to translate;
                          // quoteSettings.testResult.ok "OK ({{statusCode}})" — "OK" is used
                          // unchanged in French tech UI copy (WEB-QUAL-022)
    assist: 1,           // pipeline.header.test "Test" — same word in French
    canvas: 6,           // format-only strings: version arrows, secretRefBadge, versionPrefix + failureContact placeholder
    'flow-io': 1,        // field.enumValuesPlaceholder "val1, val2, …" — technical placeholder
    'mcp-servers': 3,    // card.slugLabel "Slug" — same technical term in French (program D task 12);
                          // detail.tab.clients + detail.clients.title "Clients" — same word in French
                          // (program D tasks 13/14; es correctly uses "Clientes", so this is a
                          // fr-only coincidence — scoped here per this file's own convention rather
                          // than the global PROPER_NOUN_ALLOWLIST, which would mask real "Clients"
                          // untranslated-string gaps in other namespaces/locales). "Claude Desktop"/
                          // "Claude Code"/"Gemini" (task 14) remain in PROPER_NOUN_ALLOWLIST above —
                          // those really are identical spelling in every locale.
    'oauth-consent': 1,  // field.client "Application" — same word in French (Task 14)
    runs: 8,             // quotes format strings + tool-use technical event labels
    settings: 2,         // connectors.category.support "Support" — same in French;
                          // billing.invoices.column.date "Date" — same word in French
                          // (Flux Credit C Task 16; es uses "Fecha")
    'template-picker': 2, // chip_label_with_date "date" — same word in French (es uses "fecha");
                          // now_format_label "Format" — same word in French (Task 10, DATE-TOKEN-1;
                          // es uses "Formato")
    // Namespaces with zero remaining untranslated strings (gate is tight):
    'assist-settings': 0,
    auth: 0,
    common: 0,
    errors: 0,
    flows: 1, // saveAsTemplate.attribution.legend "Attribution" — same word in French (Task 13)
    'org-assist': 0,
    'platform-connector-vendor-health': 0,
    'platform-cost-usage': 0,
    'platform-queue-health': 0,
    'platform-webhook-deliverability': 0,
    platform: 2, // sourceLabel + col.source "Source" — same word in French
                 // (ROULETTE-2B #6/#9 task 11; es correctly uses "Fuente")
    vault: 0,
  },
  es: {
    // components: fully translated 2026-07-04 (WEB-XUX-005) — same rationale
    // as fr above (es coincidental spellings: Roles, Plan, Agenda, Videos, …;
    // technical terms: Cursor, Sys ID, sObject, Typecast, …).
    // +5 (i18n:extract-components Wave-1/2 pass, 2026-08-12): new Gusto/
    // HuggingFace/Square component fields reusing the same tolerated classes
    // — UUID (gusto employee id, matches the existing
    // chartmogul_chartmogul_get_customer.outputs.uuid.label precedent),
    // Embeddings (ML loanword), Top P (matches the existing core_rag /
    // pinecone_pinecone_query_vectors "Top K" precedent), Cursor ×4 (Square
    // list pagination, matches the existing chartmogul/drift/slack cursor
    // precedent).
    components: 77,
    admin: 2,            // quotes.detail.org "Org:" abbreviation + quotes format
    assist: 1,           // pipeline.header.test "Test" — same word in Spanish
    canvas: 6,           // format-only strings: version arrows, secretRefBadge, loop.iterationPill, etc.,
                          // plus todos.filter.ideas "Ideas · {{count}}" — same word in Spanish
                          // (Flow Todos Task 7; todos.kind.IDEA "Idea" is in PROPER_NOUN_ALLOWLIST instead
                          // since it's a bare single-word cognate, not a formatted/technical string)
    'flow-io': 1,        // field.enumValuesPlaceholder "val1, val2, …" — technical placeholder
    'mcp-servers': 2,    // card.slugLabel "Slug" — same technical term in Spanish (program D task 12);
                          // detail.settings.generalTitle "General" — same word in Spanish (program D task 15)
    runs: 9,             // quotes format + tool-use labels
    // Namespaces with zero remaining untranslated strings (gate is tight):
    'assist-settings': 0,
    auth: 0,
    common: 0,
    errors: 0,
    flows: 0,
    'org-assist': 0,
    'platform-connector-vendor-health': 0,
    'platform-cost-usage': 0,
    'platform-queue-health': 0,
    'platform-webhook-deliverability': 0,
    platform: 0,
    settings: 1,         // billing.plan.title "Plan" — same word in Spanish
                          // (Flux Credit C Task 16; fr uses "Forfait")
    'template-picker': 0,
    vault: 0,
  },
};

function countUntranslated(locale: string, namespace: string): number {
  const enValues = byLocaleValues[REFERENCE_LOCALE]?.[namespace] ?? new Map<string, string>();
  const localeValues = byLocaleValues[locale]?.[namespace] ?? new Map<string, string>();
  let count = 0;
  for (const [key, enVal] of enValues) {
    const lv = localeValues.get(key);
    if (lv === undefined || lv !== enVal) continue;
    if (enVal.length <= 3) continue;
    if (isInterpolationOnly(enVal)) continue;
    if (/^https?:\/\//i.test(enVal)) continue;
    if (PROPER_NOUN_ALLOWLIST.has(enVal)) continue;
    count++;
  }
  return count;
}

describe('i18n untranslated-value drift gate', () => {
  it('has a non-empty baseline map', () => {
    expect(Object.keys(UNTRANSLATED_BASELINE).length).toBeGreaterThan(0);
  });

  for (const locale of OTHER_LOCALES) {
    describe(`locale "${locale}"`, () => {
      const localeBaseline = UNTRANSLATED_BASELINE[locale] ?? {};

      for (const namespace of enNamespaces) {
        if (ACCEPTED_ENGLISH_NAMESPACES.has(namespace)) continue;

        it(`"${namespace}" — en-identical count does not exceed baseline (untranslated drift gate)`, () => {
          const live = countUntranslated(locale, namespace);
          const baseline = localeBaseline[namespace] ?? 0;
          expect(
            live,
            `Locale "${locale}" namespace "${namespace}" has ${live} en-identical strings but baseline is ${baseline}. ` +
            `${live > baseline ? `${live - baseline} new untranslated string(s) were added — translate them or add to PROPER_NOUN_ALLOWLIST and raise the baseline with justification.` : ''}`,
          ).toBeLessThanOrEqual(baseline);
        });
      }
    });
  }
});
