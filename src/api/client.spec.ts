import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AxiosError } from 'axios';
import { client, setImpersonationActiveMirror } from './client';
import { setCachedElevationReason, clearCachedElevationReason } from '@/auth/impersonation/elevationCache';
import { decodeImpersonationReasonForTests } from '@/auth/impersonation/reasonTransport';
import { queryClient } from './queryClient';

const { promptElevationReason } = vi.hoisted(() => ({
  promptElevationReason: vi.fn().mockResolvedValue('valid reason for the test'),
}));
vi.mock('@/auth/impersonation/elevationPrompt', () => ({ promptElevationReason }));

// authStore mock is mutable per-test — different tests need different
// refreshAccessToken behavior to exercise the 401-vs-5xx branching in the
// response interceptor.
const authStoreState: {
  accessToken: string | null;
  refreshAccessToken: ReturnType<typeof vi.fn>;
  logout: ReturnType<typeof vi.fn>;
  setDbUnavailable: ReturnType<typeof vi.fn>;
} = {
  accessToken: null,
  refreshAccessToken: vi.fn(),
  logout: vi.fn(),
  setDbUnavailable: vi.fn(),
};

vi.mock('@/auth/authStore', () => ({
  useAuthStore: { getState: () => authStoreState },
}));

describe('client elevation interceptor', () => {
  beforeEach(() => {
    clearCachedElevationReason();
    setImpersonationActiveMirror(false);
    // Full reset (not just mockClear) so a `mockResolvedValueOnce` queued by
    // one test can never bleed into the next — e.g. a test whose scenario
    // means the mock is skipped entirely (the pre-fix cache short-circuit)
    // must not leave a stale queued value for the following test to consume.
    promptElevationReason.mockReset();
    promptElevationReason.mockResolvedValue('valid reason for the test');
  });

  it('does NOT add elevation headers on GET', async () => {
    setImpersonationActiveMirror(true);
    const cfg = await runRequestInterceptor({ method: 'get', url: '/x' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  // WEB-SEC-004 regression pin: a reason left over from an earlier, unrelated
  // write must NEVER be silently reused to justify a new one. Pre-fix, the
  // interceptor read `getCachedElevationReason()` first and, finding it set,
  // skipped prompting entirely — attaching the STALE reason to a write the
  // admin was never asked to justify. Post-fix there is no such read path:
  // every write prompts fresh (mocked here to resolve a distinct reason), so
  // the header must carry the FRESH reason, never the stale cached one.
  it('does NOT reuse a reason cached by an earlier, unrelated write', async () => {
    setImpersonationActiveMirror(true);
    setCachedElevationReason('stale reason from a PRIOR unrelated write', 30_000);
    promptElevationReason.mockResolvedValueOnce('fresh reason for THIS write');

    const cfg = await runRequestInterceptor({ method: 'post', url: '/x' });

    expect(promptElevationReason).toHaveBeenCalled();
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBe('1');
    const sentHeader = cfg.headers?.['X-Impersonation-Reason'] as string;
    expect(decodeImpersonationReasonForTests(sentHeader)).toBe('fresh reason for THIS write');
    expect(decodeImpersonationReasonForTests(sentHeader)).not.toBe('stale reason from a PRIOR unrelated write');
  });

  // WEB-BUG-002 regression pin at the integration boundary (unit-level
  // round-trip coverage lives in reasonTransport.test.ts): a reason with
  // characters outside the HTTP header ByteString range must reach the
  // header base64-encoded, in plain ASCII, and decode back byte-for-byte —
  // never thrown, truncated, or mangled.
  it('base64-encodes a non-Latin1 reason so it survives as a header value', async () => {
    setImpersonationActiveMirror(true);
    const nonLatin1Reason = 'Résolution 🔥 中文 ticket — "urgent"';
    promptElevationReason.mockResolvedValueOnce(nonLatin1Reason);

    const cfg = await runRequestInterceptor({ method: 'post', url: '/x' });

    const sentHeader = cfg.headers?.['X-Impersonation-Reason'] as string;
    expect(sentHeader).toMatch(/^[A-Za-z0-9+/=]*$/);
    expect(() => new Headers({ 'X-Impersonation-Reason': sentHeader })).not.toThrow();
    expect(decodeImpersonationReasonForTests(sentHeader)).toBe(nonLatin1Reason);
  });

  it('does NOT touch /platform/impersonate/* requests', async () => {
    setImpersonationActiveMirror(true);
    setCachedElevationReason('cached', 30_000);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/platform/impersonate/end' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  it('does NOT touch /auth/* requests', async () => {
    setImpersonationActiveMirror(true);
    setCachedElevationReason('cached', 30_000);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/auth/refresh_token' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  it('does NOT touch non-mutating requests when not impersonating', async () => {
    setImpersonationActiveMirror(false);
    const cfg = await runRequestInterceptor({ method: 'post', url: '/anywhere' });
    expect(cfg.headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  it('asks no reason for a request that only reads although it is a POST (web-001-02)', async () => {
    setImpersonationActiveMirror(true);
    // Through axios, which has to pass the flag on to the interceptor.
    const adapter = vi.fn().mockResolvedValue({ data: {}, status: 200, statusText: '', headers: {}, config: {} });

    await client.post('/organizations/o/components/llm/inputs/model/options', {}, { isRead: true, adapter });

    expect(promptElevationReason).not.toHaveBeenCalled();
    expect((adapter.mock.calls[0] as [ReqConfig])[0].headers?.['X-Impersonation-Elevate']).toBeUndefined();
  });

  // F3 (roulette): rejects with ELEVATION_CANCELED — and, critically, attaches
  // NO elevation headers — when the reason prompt resolves null. This is the
  // security guarantee that canceling the reason prompt aborts the write
  // rather than sending it unattributed; every prior elevation test mocks a
  // non-null reason, so this branch was previously unverified.
  it('rejects with ELEVATION_CANCELED and attaches NO elevation headers when the reason prompt resolves null', async () => {
    setImpersonationActiveMirror(true);
    promptElevationReason.mockResolvedValueOnce(null);
    const headers: Record<string, unknown> = {};

    await expect(
      runRequestInterceptor({ method: 'post', url: '/x', headers }),
    ).rejects.toMatchObject({ code: 'ELEVATION_CANCELED' });

    expect(headers['X-Impersonation-Elevate']).toBeUndefined();
    expect(headers['X-Impersonation-Reason']).toBeUndefined();
  });
});

// F3 (roulette): a 401→refresh→retry re-runs `client.request(original)`, which
// re-enters the SAME request-interceptor chain on the SAME `original` config —
// already carrying the elevation headers attached on the first pass. Without a
// guard, `promptElevationReason` fires a SECOND time for what is a transparent
// retry of ONE user action; a cancel on that second prompt would then discard an
// otherwise-successful retry the admin already justified once.
describe('client interceptors — 401 refresh-retry does not double-prompt for elevation (F3)', () => {
  beforeEach(() => {
    authStoreState.refreshAccessToken = vi.fn();
    // promptElevationReason's call-count reset lives in the "client elevation
    // interceptor" describe's beforeEach, which is scoped to that describe
    // only — reset here too so this block's call-count assertions aren't
    // polluted by whichever test ran last in a sibling describe.
    promptElevationReason.mockReset();
    promptElevationReason.mockResolvedValue('valid reason for the test');
    setImpersonationActiveMirror(false);
  });

  async function runResponseHandlerF3(err: Partial<AxiosError>): Promise<unknown> {
    const handlers = (client.interceptors.response as unknown as {
      handlers: Array<{ rejected: (e: unknown) => unknown } | null>;
    }).handlers;
    const handler = handlers.find((h) => h && typeof h.rejected === 'function');
    if (!handler) throw new Error('no response interceptor registered');
    return handler.rejected(err);
  }

  it('prompts for elevation reason exactly once across a 401→refresh→retry of the same impersonated mutating request', async () => {
    setImpersonationActiveMirror(true);
    promptElevationReason.mockResolvedValueOnce('reason for this write');
    authStoreState.refreshAccessToken = vi.fn().mockResolvedValue(undefined);

    // Initial dispatch: the request interceptor runs once, prompts, and
    // attaches the elevation headers.
    const original = await runRequestInterceptor({ method: 'post', url: '/runs' });
    expect(promptElevationReason).toHaveBeenCalledTimes(1);

    // The retry re-enters the SAME request-interceptor chain on the SAME
    // config object — run it for real (via a spy standing in for the network
    // dispatch) so we can observe whether it prompts again.
    const requestSpy = vi
      .spyOn(client, 'request')
      .mockImplementation((cfg) => runRequestInterceptor(cfg as unknown as Partial<ReqConfig>) as unknown as Promise<never>);

    await runResponseHandlerF3({
      config: original as unknown as AxiosError['config'],
      response: { status: 401 } as unknown as AxiosError['response'],
    });

    expect(requestSpy).toHaveBeenCalledTimes(1);
    expect(promptElevationReason).toHaveBeenCalledTimes(1);

    requestSpy.mockRestore();
  });
});

describe('client response interceptor — refresh failure handling', () => {
  beforeEach(() => {
    authStoreState.refreshAccessToken = vi.fn();
    authStoreState.logout = vi.fn();
    authStoreState.setDbUnavailable = vi.fn();
    // Restore window.location.href tracking
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'location', {
        writable: true,
        value: { pathname: '/platform/health', search: '', href: '' },
      });
    }
  });

  async function runResponseHandler(err: Partial<AxiosError>): Promise<unknown> {
    // Locate the response interceptor's rejection handler (the only one
    // registered) and invoke it directly with a fabricated AxiosError.
    const handlers = (client.interceptors.response as unknown as {
      handlers: Array<{ rejected: (e: unknown) => unknown } | null>;
    }).handlers;
    const handler = handlers.find((h) => h && typeof h.rejected === 'function');
    if (!handler) throw new Error('no response interceptor registered');
    return handler.rejected(err);
  }

  // F1 (roulette): every existing refresh test in this describe mocks
  // refreshAccessToken to REJECT — the happy-path `return client.request(original)`
  // (line ~242) is never exercised. Prove a successful refresh retries the
  // original request via client.request and the caller sees that retry's result.
  it('retries the original request via client.request and resolves with its result when refresh SUCCEEDS', async () => {
    authStoreState.refreshAccessToken = vi.fn().mockResolvedValue(undefined);
    const retriedResponse = { status: 200, data: { ok: true } };
    const requestSpy = vi.spyOn(client, 'request').mockResolvedValueOnce(retriedResponse as never);

    const original = { url: '/runs', _retry: false } as unknown as AxiosError['config'];
    const result = await runResponseHandler({
      config: original,
      response: { status: 401 } as unknown as AxiosError['response'],
    });

    expect(authStoreState.refreshAccessToken).toHaveBeenCalled();
    expect(requestSpy).toHaveBeenCalledWith(original);
    expect(result).toBe(retriedResponse);

    requestSpy.mockRestore();
  });

  it('treats refresh failing with 503 as DB-unavailable: no logout, no redirect, sets flag', async () => {
    const refreshErr = Object.assign(new Error('boom'), { response: { status: 503 } });
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(refreshErr);

    await expect(
      runResponseHandler({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.setDbUnavailable).toHaveBeenCalledWith(true);
    expect(authStoreState.logout).not.toHaveBeenCalled();
    expect(window.location.href).toBe('');
  });

  it('treats refresh failing with network error (no response) as DB-unavailable', async () => {
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(
      runResponseHandler({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.setDbUnavailable).toHaveBeenCalledWith(true);
    expect(authStoreState.logout).not.toHaveBeenCalled();
  });

  it('treats refresh failing with 401 as auth-invalid: logout + redirect', async () => {
    const refreshErr = Object.assign(new Error('bad token'), { response: { status: 401 } });
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(refreshErr);

    await expect(
      runResponseHandler({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    // The store signs out and then loads that page (sessionEnd.test.tsx).
    expect(authStoreState.logout).toHaveBeenCalledWith('/login?redirect=%2Fplatform%2Fhealth');
    expect(authStoreState.setDbUnavailable).not.toHaveBeenCalled();
  });
});

describe('client response interceptor — no-refresh allowlist (WEB-BUG-001)', () => {
  beforeEach(() => {
    authStoreState.refreshAccessToken = vi.fn();
    authStoreState.logout = vi.fn();
    // Self-contained window.location override (same pattern as the "refresh
    // failure handling" block above) so the regression-pin test's
    // logout+redirect branch doesn't hit jsdom's "not implemented: navigation".
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'location', {
        writable: true,
        configurable: true,
        value: { pathname: '/runs', search: '', href: '' },
      });
    }
  });

  async function runResponseHandlerAllowlist(err: Partial<AxiosError>): Promise<unknown> {
    const handlers = (client.interceptors.response as unknown as {
      handlers: Array<{ rejected: (e: unknown) => unknown } | null>;
    }).handlers;
    const handler = handlers.find((h) => h && typeof h.rejected === 'function');
    if (!handler) throw new Error('no response interceptor registered');
    return handler.rejected(err);
  }

  // A wrong-current-password 401 on /auth/change-password must surface
  // directly — treating it as a stale-token 401 silently refreshes + retries,
  // masking the genuine "wrong password" error the user needs to see.
  it('does NOT attempt a refresh for a 401 from /auth/change-password', async () => {
    await expect(
      runResponseHandlerAllowlist({
        config: { url: '/auth/change-password', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.refreshAccessToken).not.toHaveBeenCalled();
  });

  // Regression pin: an unrelated endpoint's 401 must still go through the
  // normal refresh-then-retry path (only the allowlisted auth endpoints skip it).
  it('still attempts a refresh for a 401 from an unrelated endpoint', async () => {
    authStoreState.refreshAccessToken = vi.fn().mockRejectedValue(
      Object.assign(new Error('bad token'), { response: { status: 401 } }),
    );

    await expect(
      runResponseHandlerAllowlist({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: { status: 401 } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(authStoreState.refreshAccessToken).toHaveBeenCalled();
  });
});

describe('client response interceptor — 403 PASSWORD_CHANGE_REQUIRED', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  async function runResponseHandlerPwd(err: Partial<AxiosError>): Promise<unknown> {
    const handlers = (client.interceptors.response as unknown as {
      handlers: Array<{ rejected: (e: unknown) => unknown } | null>;
    }).handlers;
    const handler = handlers.find((h) => h && typeof h.rejected === 'function');
    if (!handler) throw new Error('no response interceptor registered');
    return handler.rejected(err);
  }

  beforeEach(() => {
    assignMock = vi.fn();
    // jsdom's window.location.assign isn't configurable enough for vi.spyOn —
    // replace the whole location object for the test instead (same pattern as
    // TopUpButton.test.tsx / StartImpersonationForm.test.tsx).
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, pathname: '/runs', assign: assignMock },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('redirects to /change-password on a 403 with code=PASSWORD_CHANGE_REQUIRED', async () => {
    await expect(
      runResponseHandlerPwd({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 403,
          data: { statusCode: 403, code: 'PASSWORD_CHANGE_REQUIRED', message: 'Password change required' },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(assignMock).toHaveBeenCalledWith('/change-password');
  });

  it('does NOT redirect when already on /change-password', async () => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, pathname: '/change-password', assign: assignMock },
    });

    await expect(
      runResponseHandlerPwd({
        config: { url: '/auth/change-password', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 403,
          data: { statusCode: 403, code: 'PASSWORD_CHANGE_REQUIRED', message: 'Password change required' },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(assignMock).not.toHaveBeenCalled();
  });

  // F1 (roulette): a 403 CONSENT_REQUIRED both (a) skips the
  // PASSWORD_CHANGE_REQUIRED redirect and (b) invalidates the pending-consents
  // query so the blocking modal mounts (client.ts's dedicated CONSENT_REQUIRED
  // branch, which runs BEFORE the PASSWORD_CHANGE_REQUIRED check and rethrows).
  // Previously only (a) was asserted here.
  it.each([
    ['CONSENT_REQUIRED', ['consent', 'pending']],
    ['IMPERSONATION_READ_ONLY', ['platform', 'impersonation', 'current']], // so that the next try asks for the reason (web-924-06)
  ])('does NOT redirect on a 403 %s, and asks again for what it is about', async (code, queryKey) => {
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);

    await expect(
      runResponseHandlerPwd({
        config: { url: '/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 403,
          data: { statusCode: 403, code, message: 'raw' },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();

    expect(assignMock).not.toHaveBeenCalled();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey });

    invalidateSpy.mockRestore();
  });
});

// Minimal request-config shape the interceptor reads/writes in these tests.
type ReqConfig = { method?: string; url?: string; headers: Record<string, unknown> };

async function runRequestInterceptor(initial: Partial<ReqConfig>): Promise<ReqConfig> {
  // Walk client.interceptors.request to find our registered handler chain.
  // `.handlers` is axios internal state, not on the public type — narrow via unknown.
  const handlers = (
    client.interceptors.request as unknown as {
      handlers: Array<{ fulfilled: (cfg: ReqConfig) => ReqConfig | Promise<ReqConfig> } | null>;
    }
  ).handlers;
  let cfg: ReqConfig = { headers: {}, ...initial };
  for (const h of handlers) {
    if (h) cfg = await h.fulfilled(cfg);
  }
  return cfg;
}

// ---- 422 BUDGET_EXCEEDED interceptor tests ----

import { useAlertStore } from '@/stores/alertStore';
import { TokenBudgetBlockerENUM } from '@kineticflux/shared-dto/enums/tokenBudgetBlocker.enum';
import { setupI18nForTests } from '@/i18n/testUtils';
import i18n from '@/i18n';

setupI18nForTests();

describe('client response interceptor — 422 BUDGET_EXCEEDED', () => {
  async function runResponseHandler422(err: Partial<AxiosError>): Promise<unknown> {
    const handlers = (client.interceptors.response as unknown as {
      handlers: Array<{ rejected: (e: unknown) => unknown } | null>;
    }).handlers;
    const handler = handlers.find((h) => h && typeof h.rejected === 'function');
    if (!handler) throw new Error('no response interceptor registered');
    return handler.rejected(err);
  }

  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

  it('fires a localized alert on 422 with code=BUDGET_EXCEEDED', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: TokenBudgetBlockerENUM.MONTH,
            remaining: { day: '5000', week: '20000', month: '0', year: '850000' },
            cap: { day: null, week: null, month: '100000', year: null },
            currency: 'USD',
            message: 'Monthly budget cap reached',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    expect(alerts[0]!.title).toBe(i18n.t('errors:budgetExceeded.title'));
    // web-03-F2: assert description shows USED amount (cap - remaining), not REMAINING.
    // cap.month=100000 cents, remaining.month=0 → used=100000 → $1000.00 used of $1000.00
    expect(alerts[0]!.description).toContain('$1000.00');
    // Specifically assert the "used of cap" phrasing not "remaining of cap"
    expect(alerts[0]!.description).toMatch(/\$1000\.00.*\$1000\.00/);
  });

  it('does NOT fire the budget alert on other 422 errors', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            message: 'Validation failed',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    expect(useAlertStore.getState().alerts).toHaveLength(0);
  });

  // Regression pin: a period blocker (DAY here, MONTH is covered above) must
  // keep rendering the existing "$X used of $Y" phrasing untouched by the
  // CREDITS branch added alongside it.
  it('still renders period phrasing for a DAY blocker (regression pin)', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: TokenBudgetBlockerENUM.DAY,
            remaining: { day: '0', week: '20000', month: '50000', year: '850000' },
            cap: { day: '10000', week: null, month: null, year: null },
            currency: 'USD',
            message: 'Daily budget cap reached',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.description).toContain('$100.00');
    expect(alerts[0]!.description).toMatch(/\$100\.00.*\$100\.00/);
  });

  it('fires a dedicated credits toast when blockedBy=CREDITS with a non-negative balance', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: TokenBudgetBlockerENUM.CREDITS,
            remaining: { day: null, week: null, month: null, year: '0' },
            cap: { day: null, week: null, month: null, year: '500' },
            currency: 'CREDITS',
            message: 'Credit balance exhausted',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    // Must NOT fall back to a period key lookup (undefined) and must NOT use
    // dollar-formatted period phrasing.
    expect(alerts[0]!.description).not.toContain('$');
    expect(alerts[0]!.description).not.toMatch(/undefined/);
    expect(alerts[0]!.description).toContain('500');
    expect(alerts[0]!.description).toContain('0');
  });

  // svc-021-02: with 400 of 500 credits left, "exhausted" was wrong.
  it.each([
    [{ boundWindow: 'DAY' }, /^Daily credit limit reached.*00:00 UTC\. Adjust caps/],
    [{ boundWindow: 'WEEK' }, /^Weekly credit limit reached.*Monday/],
    [{ boundWindow: 'PERIOD', requiredCredits: '450' }, /^Not enough credits: up to 450 .* 400 are left/],
    [{ boundWindow: 'PERIOD' }, /^Credit balance exhausted: 100 of 500/],
  ])('names the limit of credits that refused: %j', async (more, words) => {
    const data = {
      code: 'BUDGET_EXCEEDED',
      blockedBy: TokenBudgetBlockerENUM.CREDITS,
      remaining: { day: null, week: null, month: null, year: '400' },
      cap: { day: null, week: null, month: null, year: '500' },
      ...more,
    };
    await expect(runResponseHandler422({ config: { url: '/x' } as AxiosError['config'], response: { status: 422, data } as AxiosError['response'] })).rejects.toBeDefined();
    expect(useAlertStore.getState().alerts[0]!.description).toMatch(words);
  });

  it('fires a dedicated credits toast with overage phrasing when remaining is negative', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: TokenBudgetBlockerENUM.CREDITS,
            remaining: { day: null, week: null, month: null, year: '-10' },
            cap: { day: null, week: null, month: null, year: '200' },
            currency: 'CREDITS',
            message: 'Credit balance exhausted',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    // The raw negative string must never leak into the rendered copy — the
    // overage is shown as a positive magnitude ("10 credits over…"), not "-10".
    expect(alerts[0]!.description).not.toContain('-10');
    expect(alerts[0]!.description).toContain('10');
    expect(alerts[0]!.description).toContain('200');
  });

  // WEB-BUG-006: buildCreditsDescription read errData.remaining.year / cap.year
  // without optional chaining. A malformed/partial CREDITS payload missing
  // `remaining` throws inside this error-path handler, which drops the
  // useAlertStore.push call entirely — the user gets NO toast instead of the
  // credits message.
  it('still fires a toast (not a thrown error) when a CREDITS payload is missing `remaining`', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: TokenBudgetBlockerENUM.CREDITS,
            // `remaining` and `cap` omitted — malformed/partial server response.
            currency: 'CREDITS',
            message: 'Credit balance exhausted',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.variant).toBe('error');
    expect(alerts[0]!.description).not.toMatch(/undefined/);
  });

  // F2 review Finding 1: BILLING previously fell into the period-map lookups
  // (no BILLING entry) and rendered the raw i18n key literally
  // ("errors:budgetExceeded.bodyundefinedNoCap"). It must now render the
  // dedicated BILLING copy instead.
  it('fires a dedicated BILLING toast, not the raw i18n key nor period phrasing', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: TokenBudgetBlockerENUM.BILLING,
            remaining: { day: null, week: null, month: null, year: null },
            cap: { day: null, week: null, month: null, year: null },
            currency: 'CREDITS',
            message: 'Subscription inactive — billing period ended',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.description).toBe(i18n.t('errors:budgetExceeded.bodyBilling'));
    expect(alerts[0]!.description).not.toContain('undefined');
    expect(alerts[0]!.description).not.toMatch(/errors:budgetExceeded/);
  });

  // F2 (roulette): `blockedBy in PERIOD_KEY` walks the prototype chain, so an
  // off-contract `blockedBy` equal to an INHERITED key ('toString',
  // 'constructor', ...) wrongly satisfies the `in` check even though
  // PERIOD_KEY has no OWN 'toString' entry — PERIOD_KEY['toString'] resolves
  // to Object.prototype.toString, which then gets stringified into the i18n
  // key, producing exactly the garbled-key rendering the else-fallback below
  // was written to prevent. Must fall to the else-fallback instead.
  it('treats an inherited-property blockedBy value as unrecognized, not a period (prototype-pollution guard)', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: 'toString' as unknown as TokenBudgetBlockerENUM,
            remaining: { day: null, week: null, month: null, year: null },
            cap: { day: null, week: null, month: null, year: null },
            currency: 'USD',
            message: 'Off-contract blocker value',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.description).toBe('Off-contract blocker value');
    expect(alerts[0]!.description).not.toMatch(/errors:budgetExceeded/);
  });

  // Future-proofing: an unrecognized blockedBy value must fall back to the
  // server-supplied message rather than rendering an undefined i18n key.
  it('falls back to errData.message for an unrecognized blockedBy value', async () => {
    await expect(
      runResponseHandler422({
        config: { url: '/organizations/org-1/flows/flow-1/runs', _retry: false } as unknown as AxiosError['config'],
        response: {
          status: 422,
          data: {
            statusCode: 422,
            code: 'BUDGET_EXCEEDED',
            blockedBy: 'SOME_FUTURE_BLOCKER' as unknown as TokenBudgetBlockerENUM,
            remaining: { day: null, week: null, month: null, year: null },
            cap: { day: null, week: null, month: null, year: null },
            currency: 'USD',
            message: 'A brand new kind of budget block',
          },
        } as unknown as AxiosError['response'],
      }),
    ).rejects.toBeDefined();
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.description).toBe('A brand new kind of budget block');
  });
});
