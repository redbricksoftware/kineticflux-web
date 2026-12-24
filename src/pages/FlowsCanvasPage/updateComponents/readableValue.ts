import { containsNestedSecret } from '@kineticflux/shared-dto/templates/templateFieldClassification';
import { isCredentialName } from '@kineticflux/shared-dto/templates/writtenCredential';
import { holdsHiddenValue } from '@/lib/hiddenBySvc';
import { looksLikeSecretValue } from '@/lib/looksLikeSecretValue';

/** The whole value as text, to be read or copied before it is lost. */
export function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  let compact = '[…]'; // deeper than this browser can write
  try {
    compact = JSON.stringify(value);
    const lines = JSON.stringify(value, null, 1);
    // A deep one is mostly blanks: 16 MB for 4,000 levels.
    return lines.length > 1000 + 4 * compact.length ? compact : lines;
  } catch {
    return compact; // too deep, for lines at least
  }
}

/** Words that stand by a credential, in a name or in a text: `PGPASSWORD`, `dbPwd`, `"apiKey":`, `Authorization: …`. */
const WORDS = new RegExp(
  [
    'pass|pwd|(?<![a-z])pw(?![a-z])|secret|token(?!s)|credential|cookie|session|private|signature|authorization|bearer\\s|basic\\s',
    '(?:api|access|encryption|signing|shared|master|account|subscription|service|auth|client|admin|deploy|ssh|licen[cs]e)[-_ ]?key',
    String.raw`[?&;](?:key|sig|code|auth|hash|hmac)=`,
    String.raw`:\/\/[^\s?#]{1,500}@`, // a user or a password before the host
    String.raw`\/\/hooks?\.`, // the address is the secret
  ].join('|'),
  'i',
);

/**
 * Whether to ask before a value is shown on the screen. It guesses, and may be wrong either way: the same
 * person reads the same value in the form of the step (D132).
 */
export function mayHoldSecret(name: string, value: unknown): boolean {
  if (holdsHiddenValue(value)) return false; // svc has taken it out
  if (isCredentialName(name) || WORDS.test(name) || /[a-z]Pw$/.test(name) || containsNestedSecret(value, looksLikeSecretValue)) return true;
  if (typeof value === 'number' || typeof value === 'boolean') return false;
  const text = textOf(value);
  return WORDS.test(text) || text.split(/[^\w+~-]+/).some((word) => word.length >= 16 && looksLikeSecretValue(word));
}
