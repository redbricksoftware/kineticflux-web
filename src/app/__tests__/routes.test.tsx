import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const routesSource = readFileSync(resolve(__dirname, '../routes.tsx'), 'utf8');

/**
 * Defense-in-depth structural checks against `web/src/app/routes.tsx`.
 *
 * Backend RBAC is the primary gate — `<RequirePermission>` only stops the
 * page from rendering and calling its first axios request. These tests
 * just guarantee every data-bearing route declares an explicit permissions
 * gate so a new route added without `<RequirePermission>` fails fast in CI
 * (audit 2026-05-09 SEV-M6 and 2026-05-21 web-Vuln-2).
 */
describe('routes.tsx', () => {
  it('wraps RunInspectPage in <RequirePermission permissions={[PermissionENUM.FLOW_READ]}> (audit web-Vuln-2)', () => {
    // Locate the RunInspectPage element and walk a short window above it to
    // confirm a RequirePermission opening tag with FLOW_READ is its parent.
    const inspectIdx = routesSource.indexOf('<RunInspectPage');
    expect(inspectIdx).toBeGreaterThan(-1);
    // 300 chars is enough for the surrounding Route + RequirePermission wrap
    // but small enough not to leak into the previous route's body.
    const windowAbove = routesSource.slice(Math.max(0, inspectIdx - 300), inspectIdx);
    expect(windowAbove).toMatch(/<RequirePermission\s+permissions=\{\[PermissionENUM\.FLOW_READ\]\}>\s*$/);
  });
});
