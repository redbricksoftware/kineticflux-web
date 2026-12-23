// What only the page itself shows. A 404, the error page, a page whose code never arrives and an
// empty page have none of it, and none of them says "not authorized" either (web-024-02).
export const PAGE_HEADINGS: ReadonlyArray<readonly [route: RegExp, heading: string]> = [
  [/^\/home$/, 'Home'],
  [/^\/flows$/, 'Flows'],
  [/^\/logs$/, 'Runs & Logs'],
  [/^\/quotes$/, 'Pro-service quotes'],
  [/^\/secrets$/, 'Secrets'],
  [/\/settings\/usage$/, 'Credit balance'],
  [/\/settings\/agents$/, 'On-Prem Agents'],
  [/\/settings\/vault$/, 'Vault Isolation'],
  [/\/settings\/connectors$/, 'Connectors'],
  [/\/settings\/assist$/, 'Assist'],
  [/\/admin\/dependency-graph$/, 'Dependency Atlas'],
  [/^\/admin\/users$/, 'Users'],
  [/^\/admin\/organizations$/, 'Organizations'],
  [/^\/platform$/, 'Cross-Org Dashboard'],
];

export function pageHeadingOf(route: string): string {
  const heading = PAGE_HEADINGS.find(([pattern]) => pattern.test(route))?.[1];
  if (!heading) throw new Error(`Add the heading of ${route} to PAGE_HEADINGS`);
  return heading;
}
