import { http, HttpResponse } from 'msw';

// Minimal happy-path stubs for the routes the AdminConsole walks during
// the playwright happy-path. Schemas mirror the shapes returned by
// svc/src/token-svc/*. URL paths use no /api prefix to match the host's
// existing axios convention (see web/src/api/client.ts — apiBase defaults
// to '' when VITE_API_BASE_URL is empty/unset).
export const tokenSvcHandlers = [
  http.get('/admin/token-svc/orgs', () =>
    HttpResponse.json({
      items: [{ id: 'tok_org_1', name: 'Acme', currency: 'USD', isActive: true, billingExportDayOfMonth: 1 }],
      nextCursor: null,
    }),
  ),
  http.get('/admin/token-svc/orgs/tok_org_1', () =>
    HttpResponse.json({
      id: 'tok_org_1',
      name: 'Acme',
      currency: 'USD',
      isActive: true,
      billingExportDayOfMonth: 1,
    }),
  ),
  http.get('/admin/token-svc/orgs/tok_org_1/api-keys', () =>
    HttpResponse.json({ items: [] }),
  ),
  http.put('/admin/token-svc/orgs/tok_org_1/budget-config', () =>
    HttpResponse.json({ ok: true }),
  ),
  http.post('/admin/token-svc/orgs/tok_org_1/api-keys', () =>
    HttpResponse.json({
      id: 'key_1',
      keyPrefix: 'tok_live_',
      name: 'demo',
      scope: 'org',
      plaintext: 'tok_live_DEMO_PLAINTEXT',
    }),
  ),
  http.post('/admin/token-svc/orgs/tok_org_1/billing-export/run', () =>
    HttpResponse.json({ runId: 'export_1', status: 'queued' }),
  ),
  http.get('/admin/token-svc/billing-exports', () =>
    HttpResponse.json({ items: [], nextCursor: null }),
  ),
];
