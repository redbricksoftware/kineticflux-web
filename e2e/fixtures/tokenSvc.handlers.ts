import { http, HttpResponse } from 'msw';

// Minimal happy-path stubs for the routes the AdminConsole walks during
// the playwright happy-path: list orgs → open org → set budget → issue
// key → trigger billing-export. Schemas mirror the shapes returned by
// svc/src/token-svc/* (see meta/docs/superpowers/specs/2026-05-09-token-svc-ui-design.md §5.2).
export const tokenSvcHandlers = [
  http.get('/api/admin/token-svc/orgs', () =>
    HttpResponse.json({
      items: [{ id: 'tok_org_1', name: 'Acme', currency: 'USD' }],
      nextCursor: null,
    }),
  ),
  http.get('/api/admin/token-svc/orgs/tok_org_1', () =>
    HttpResponse.json({ id: 'tok_org_1', name: 'Acme', currency: 'USD' }),
  ),
  http.put('/api/admin/token-svc/orgs/tok_org_1/budget-config', () =>
    HttpResponse.json({ ok: true }),
  ),
  http.post('/api/admin/token-svc/orgs/tok_org_1/api-keys', () =>
    HttpResponse.json({ id: 'key_1', plaintext: 'tok_live_DEMO_PLAINTEXT' }),
  ),
  http.post('/api/admin/token-svc/orgs/tok_org_1/billing-export/run', () =>
    HttpResponse.json({ runId: 'export_1', status: 'queued' }),
  ),
];
