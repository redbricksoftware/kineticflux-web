/** What svc puts in place of a credential that the person may not see. It can be a part of a text, as in a URL. */
export const HIDDEN_BY_SVC = '[REDACTED]';

export function holdsHiddenValue(value: unknown): boolean {
  if (value !== null && typeof value === 'object') return Object.values(value).some(holdsHiddenValue);
  return typeof value === 'string' && value.includes(HIDDEN_BY_SVC);
}
