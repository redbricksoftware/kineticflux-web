/**
 * Whether a plain input holds a credential, by its name: the `verifyToken` of a trigger does, `pageToken` and
 * `projectKey` do not. The same rule as `holdsWrittenCredential` in svc
 * (src/assist/tools/mutation/config-secrets.ts), which removes such a value from a template (runner-202-01).
 * web cannot import svc code: keep the two alike.
 */

const words = (text: string): ReadonlySet<string> => new Set(text.split(' '));

const SENSITIVE = words('token secret password key authorization bearer credential credentials apikey accesstoken apitoken apisecret authtoken clientsecret refreshtoken idtoken');
/** The words that make a credential of a `key`. Without one it names a thing: an object, an issue, a partition. */
const KEY_OF_CREDENTIAL = words('api access secret private encryption signing auth master account service shared subscription license app application client admin deploy ssh');
/** The words that make a place in a list, or a number, of a `token`. */
const TOKEN_OF_LIST = words('page next continuation sync cursor count limit max min cap idempotency type');

const segmentsOf = (name: string): string[] =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** As above, and also between letters and digits: `token2` is a token. */
const isSensitive = (name: string): boolean =>
  segmentsOf(name.replace(/([a-zA-Z])(\d)/g, '$1 $2').replace(/(\d)([a-zA-Z])/g, '$1 $2')).some((s) => SENSITIVE.has(s));

function isCredentialName(name: string): boolean {
  if (!isSensitive(name)) return false;
  const segments = segmentsOf(name);
  const rest = segments.filter((s) => s !== 'key' && s !== 'token');
  if (rest.length === segments.length || rest.some(isSensitive)) return true;
  return segments.includes('token') ? !rest.some((s) => TOKEN_OF_LIST.has(s)) : rest.some((s) => KEY_OF_CREDENTIAL.has(s));
}

/** Written out, not an expression or a reference that is resolved when the flow runs. */
function isLiteral(text: string): boolean {
  const rest = text
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/^\s*(?:bearer|basic|token)\b/i, '')
    .trim();
  return rest !== '' && !/^KF_VAR_[A-Za-z0-9_]+$/.test(rest);
}

export function holdsWrittenCredential(name: string, value: unknown): boolean {
  return isCredentialName(name) && (typeof value === 'number' || (typeof value === 'string' && isLiteral(value)));
}
