import { describe, it, expect } from 'vitest';
import { client } from '@/api/client';
import { buildTokenSvcConfig } from '@/api/tokenSvc';
import { buildEvalSvcConfig } from '@/api/evalSvc';

// ---------------------------------------------------------------------------
// CSRF / CORS regression guard for the newer axios + SSE clients (W28d).
//
// The CSRF model (CLAUDE.md "CSRF model — withCredentials + strict CORS") has
// TWO distinct postures, and a regression in EITHER direction is dangerous:
//
//  * The core axios `client` touches the /auth refresh cookie, so it MUST ride
//    with credentials (`withCredentials: true`). Dropping it breaks refresh.
//  * The tokenSvc / evalSvc clients hit `/admin/<svc>/*` proxy paths with a
//    Bearer header (token from heap) and must NOT use ambient cookie auth —
//    `mode: 'header'`. Flipping them to cookie/credentials auth would (a) send
//    nothing useful since kf_refresh is path-scoped to /auth, and (b) re-open
//    the CSRF surface those header-mode clients were designed to avoid.
//
// The vault SSE client uses authenticatedFetchEventSource (Bearer header, not
// native EventSource+withCredentials) — that posture is asserted in
// vaultEvents.test.ts; this file pins the axios/config-based clients.
// ---------------------------------------------------------------------------

describe('client credential posture (CSRF/CORS regression guard)', () => {
  it('core axios client rides with credentials (refresh cookie)', () => {
    expect(client.defaults.withCredentials).toBe(true);
  });

  it('tokenSvc client uses Bearer header auth, not ambient cookies', () => {
    const cfg = buildTokenSvcConfig({ onError: () => {} });
    expect(cfg.auth.mode).toBe('header');
    // No cookie/credentials posture on a header-mode config.
    expect((cfg.auth as Record<string, unknown>).mode).not.toBe('cookie');
  });

  it('evalSvc client uses Bearer header auth, not ambient cookies', () => {
    const cfg = buildEvalSvcConfig({ onError: () => {} });
    expect(cfg.auth.mode).toBe('header');
    expect((cfg.auth as Record<string, unknown>).mode).not.toBe('cookie');
  });
});
