/**
 * CSV export helpers.
 *
 * escapeCsvCell guards against formula injection (web-28-F1):
 * cells whose first character is one of = + - @ \t \r are prefixed with a tab
 * so spreadsheet applications (Excel / Google Sheets) never interpret them as
 * formulas.
 *
 * @internal exported for unit testing
 */
export function escapeCsvCell(value: string): string {
  // CSV injection guard: Excel/Google Sheets strip surrounding quotes and evaluate
  // a leading = + - @ as a formula (DDE / HYPERLINK / cmd).  Prefix with \t.
  const safe = /^[=+\-@\t\r]/.test(value) ? '\t' + value : value;
  return `"${safe.replace(/"/g, '""')}"`;
}
