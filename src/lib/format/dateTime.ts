/** Null for what is no date, so that nobody reads "Invalid Date": svc has answered `{}` for one. */
export function dateTimeOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toLocaleString();
}
