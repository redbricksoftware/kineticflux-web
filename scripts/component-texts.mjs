// Brings the texts of the components up to date with the runner.
//
//   node scripts/component-texts.mjs <runner>/src/manifests/manifests.generated.ts [--check]
//
// The manifests are the only source of the English texts. A translation is found by the
// English text that it was made from (src/hooks/useTranslatedManifests.ts), so it cannot
// belong to an older one, and a text that many components share is translated once. Where it
// means something else for a vendor, component-text-variants.json has the text with the vendor,
// and the translation for it has the key `<text>_<vendor>`.
//
// Writes the list of texts and takes translations that nothing uses any more out of the
// other languages. Ends with an error if a text has no translation; with --check also if
// anything would change, and then writes nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LANGUAGES = ['es', 'fr'];
const at = (path) => fileURLToPath(new URL(`../src/i18n/${path}`, import.meta.url));

/** Every text that translateManifest() shows, in the order of the manifests. */
export function textsOf(manifests) {
  const texts = manifests.flatMap((m) => [
    m.displayName,
    m.description,
    ...(m.inputs ?? []).flatMap((i) => [i.displayName, i.info, i.description]),
    ...(m.outputs ?? []).map((o) => o.displayName),
  ]);
  return [...new Set(texts.filter((text) => typeof text === 'string' && text !== ''))];
}

/** The keys of the variants. Throws for one that no component has (any more). */
export function variantKeysOf(variants, manifests) {
  return Object.entries(variants).flatMap(([text, vendors]) =>
    vendors.map((vendor) => {
      if (!textsOf(manifests.filter((m) => m.vendor === vendor)).includes(text)) throw new Error(`component-text-variants.json: "${text}" is no text of ${vendor}`);
      return `${text}_${vendor}`;
    }),
  );
}

/** The generated file is one JSON text, written as a string literal. */
export function readManifests(source) {
  const start = source.indexOf(' = "', source.indexOf('MANIFESTS_RAW')) + 3;
  return JSON.parse(JSON.parse(source.slice(start, source.lastIndexOf('"') + 1)));
}

function main(path, check) {
  const manifests = readManifests(readFileSync(path, 'utf8'));
  const texts = textsOf(manifests);
  const keys = [...texts, ...variantKeysOf(JSON.parse(readFileSync(at('component-text-variants.json'), 'utf8')), manifests)];
  const missing = [];
  const files = { 'component-texts.json': texts };
  for (const language of LANGUAGES) {
    const file = `resources/${language}/components.json`;
    const translations = JSON.parse(readFileSync(at(file), 'utf8'));
    files[file] = Object.fromEntries(keys.filter((text) => text in translations).map((text) => [text, translations[text]]));
    missing.push(...keys.filter((text) => !(text in translations)).map((text) => `${language}: ${text}`));
  }
  const changed = Object.entries(files).filter(([file, content]) => {
    const json = `${JSON.stringify(content, null, 2)}\n`;
    if (json === readFileSync(at(file), 'utf8')) return false;
    if (!check) writeFileSync(at(file), json);
    return true;
  });
  for (const [file] of changed) console.log(`${check ? 'Out of date' : 'Updated'}: src/i18n/${file}`);
  if (missing.length > 0) console.error(`Without a translation (${missing.length}):\n${missing.join('\n')}`);
  if (missing.length > 0 || (check && changed.length > 0)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2], process.argv.includes('--check'));
