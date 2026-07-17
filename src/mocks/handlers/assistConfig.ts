import { http, HttpResponse } from 'msw';
import { authError, requireBearer } from './_auth';

// Default: every org runs on the platform key (matches svc's behavior for orgs
// that never touched Assist). Per-scenario tests override with server.use(...).
export const assistConfigHandlers = [
  http.get('/organizations/:orgId/assist-config', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    return HttpResponse.json({
      mode: 'PLATFORM_KEY',
      provider: null,
      modelId: null,
      hasApiKey: false,
      updatedAt: null,
    });
  }),
];
