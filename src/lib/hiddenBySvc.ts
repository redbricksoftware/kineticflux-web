/** What svc puts in place of a credential that the person may not see. It can be a part of a text, as in a URL. */
export const HIDDEN_BY_SVC = '[REDACTED]';

export function holdsHiddenValue(value: unknown): boolean {
  // Not by calling itself: a value can be nested deeper than the stack.
  const open = [value];
  while (open.length > 0) {
    const part = open.pop();
    if (typeof part === 'string' && part.includes(HIDDEN_BY_SVC)) return true;
    if (part !== null && typeof part === 'object') for (const inner of Object.values(part)) open.push(inner);
  }
  return false;
}
