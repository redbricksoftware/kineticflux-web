import type { AxiosError, AxiosRequestConfig } from 'axios';
import axios from 'axios';
import { useAuthStore } from '@/auth/authStore';
import { loginPageForReturn } from '@/auth/loadPage';
import { promptElevationReason } from '@/auth/impersonation/elevationPrompt';
import { encodeImpersonationReason } from '@/auth/impersonation/reasonTransport';
import { useAlertStore } from '@/stores/alertStore';
import { queryClient } from '@/api/queryClient';
import i18n from '@/i18n';
import type { BudgetExceededErrorDTO } from '@kineticflux/shared-dto/budget/budgetExceededError.dto';
import { TokenBudgetBlockerENUM } from '@kineticflux/shared-dto/enums/tokenBudgetBlocker.enum';

// Period blockers only — CREDITS and BILLING are not time periods and are
// handled by their own branches below (buildCreditsDescription / the BILLING
// branch in the response interceptor), never through these maps. Keeping
// BILLING excluded here is what makes PERIOD_KEY/PERIOD_BODY_SUFFIX exhaustive
// Records — a future non-period blocker added to the enum without a
// corresponding map entry fails typecheck instead of rendering an undefined
// i18n key literally at runtime (F2 review Finding 1).
type PeriodBlockerENUM = Exclude<TokenBudgetBlockerENUM, TokenBudgetBlockerENUM.CREDITS | TokenBudgetBlockerENUM.BILLING>;

// Maps enum value → the cap/remaining object key used in BudgetExceededErrorDTO.
const PERIOD_KEY: Record<PeriodBlockerENUM, 'day' | 'week' | 'month' | 'year'> = {
  [TokenBudgetBlockerENUM.DAY]: 'day',
  [TokenBudgetBlockerENUM.WEEK]: 'week',
  [TokenBudgetBlockerENUM.MONTH]: 'month',
  [TokenBudgetBlockerENUM.YEAR]: 'year',
};

// Maps enum value → the i18n key suffix used in errors:budgetExceeded.body*.
// Direct enum → suffix so adding a new period only requires one map update.
const PERIOD_BODY_SUFFIX: Record<PeriodBlockerENUM, string> = {
  [TokenBudgetBlockerENUM.DAY]: 'Daily',
  [TokenBudgetBlockerENUM.WEEK]: 'Weekly',
  [TokenBudgetBlockerENUM.MONTH]: 'Monthly',
  [TokenBudgetBlockerENUM.YEAR]: 'Yearly',
};

// CREDITS carries its balance in the `year` slot of remaining/cap (svc reuses
// that string-cents-shaped slot for whole credits — see BudgetGate.assertCreditsAvailable).
// `cap.year` (effectiveLimitCredits) is always a numeric string for this blocker;
// `remaining.year` (remainingCredits) may be negative once postpaid overage kicks in.
function buildCreditsDescription(
  errData: BudgetExceededErrorDTO,
  t: typeof i18n.t,
): string {
  // WEB-BUG-006: `remaining`/`cap` are non-optional in the DTO type, but that's
  // only a compile-time contract on the wire body — a malformed/partial server
  // response must not throw inside this error-path handler and drop the toast.
  const remainingCredits = Number(errData.remaining?.year ?? '0');
  const capCredits = errData.cap?.year ?? '0';
  // The limit of a day or a week ends by itself, and the balance says nothing about it (svc-021-02).
  const { boundWindow, requiredCredits } = errData;
  const windowLimit = boundWindow === 'DAY' ? 'bodyCreditsDay' : boundWindow === 'WEEK' ? 'bodyCreditsWeek' : undefined;
  if (windowLimit) return `${t(`errors:budgetExceeded.${windowLimit}`)} ${t('errors:budgetExceeded.cta')}`;
  const body = requiredCredits && remainingCredits > 0
    ? t('errors:budgetExceeded.bodyCreditsHold', { requiredCredits, remainingCredits: String(remainingCredits) })
    : remainingCredits < 0
    ? t('errors:budgetExceeded.bodyCreditsOverage', {
        overageCredits: String(Math.abs(remainingCredits)),
        capCredits,
      })
    : t('errors:budgetExceeded.bodyCredits', {
        usedCredits: String(Number(capCredits) - remainingCredits),
        capCredits,
      });
  return body + ' ' + t('errors:budgetExceeded.cta');
}

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
// RES-WEB-4a: axios has no request timeout by default — a hung TCP connection
// left the UI spinning indefinitely, indistinguishable from "still working"
// (resilience audit §1/§5). A timed-out request carries no `response`, so
// httpStatusOf/messageFor already map it to the same 'network' copy as any
// other unreachable-server case — no change needed there.
const apiTimeoutMs = Number(import.meta.env.VITE_API_TIMEOUT_MS) || 20_000;

export const client = axios.create({ baseURL: apiBase, withCredentials: true, timeout: apiTimeoutMs });

// Module-level mirror of "is the admin currently impersonating?". Updated by
// AppShell via an effect on useImpersonationCurrent. The axios interceptor
// reads from this without coupling to React.
let impersonationActive = false;
export function setImpersonationActiveMirror(active: boolean): void {
  impersonationActive = active;
}

declare module 'axios' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, unused-imports/no-unused-vars -- as axios declares it
  interface AxiosRequestConfig<D = any> {
    /** A POST that changes nothing. svc must say the same of the route (`@IsRead()`), else it refuses it during impersonation. */
    isRead?: boolean;
  }
}

function describeRequest(cfg: { method?: string; url?: string }): string {
  return `${(cfg.method ?? 'GET').toUpperCase()} ${cfg.url ?? ''}`;
}

client.interceptors.request.use(async (cfg) => {
  // 1) Auth bearer — preserved from the prior synchronous interceptor.
  const token = useAuthStore.getState().accessToken;
  if (token) {
    cfg.headers = cfg.headers ?? {};
    (cfg.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  // 2) Elevation headers on non-GET requests during impersonation.
  const method = (cfg.method ?? 'get').toLowerCase();
  if (method === 'get' || method === 'head' || method === 'options') return cfg;
  if (!impersonationActive || cfg.isRead) return cfg;

  // Skip control-plane endpoints — impersonation start/end and auth refresh/logout
  // must not require their own elevation header.
  if (cfg.url?.startsWith('/platform/impersonate')) return cfg;
  if (cfg.url?.startsWith('/auth/')) return cfg;

  // F3 (roulette): a 401→refresh→retry re-runs `client.request(original)`,
  // which re-enters THIS SAME interceptor on the SAME config object — one
  // that, on a retry, already carries the elevation headers attached on the
  // first pass. That's a transparent retry of one already-justified user
  // action, not a new write; re-prompting would ask the admin to justify it
  // twice, and a cancel on the second prompt would discard an otherwise-
  // successful retry. If the headers are already attached, keep them and
  // skip the prompt.
  const existingHeaders = cfg.headers as Record<string, string> | undefined;
  if (existingHeaders?.['X-Impersonation-Elevate']) return cfg;

  // WEB-SEC-004: elevation is scoped to a single action — every mutating
  // request prompts fresh; a reason typed for one write is NEVER reused to
  // silently authorize a later, unrelated one. Requests that arrive while a
  // prompt is already open for a different write join the SAME modal
  // (promptElevationReason coalesces concurrent in-flight callers onto one
  // promise — see elevationPrompt.ts), which is the sanctioned "same user
  // action" case (e.g. a bulk operation firing N concurrent requests).
  // Anything that reaches this interceptor after the modal has already
  // closed always re-prompts, so the audit trail's per-write reason can
  // never mis-attribute a write to a justification the admin never gave it.
  const reason = await promptElevationReason(describeRequest(cfg));
  if (!reason) {
    const err = new Error('Elevation canceled by user');
    (err as Error & { code?: string }).code = 'ELEVATION_CANCELED';
    throw err;
  }
  cfg.headers = cfg.headers ?? {};
  (cfg.headers as Record<string, string>)['X-Impersonation-Elevate'] = '1';
  // WEB-BUG-002: base64-encode so non-Latin1 reasons (accents, CJK, emoji,
  // …) survive the HTTP header ByteString restriction instead of throwing
  // out of setRequestHeader. svc decodes the mirror transform before
  // validating/persisting — see impersonationReasonTransport.ts on that side.
  (cfg.headers as Record<string, string>)['X-Impersonation-Reason'] = encodeImpersonationReason(reason);
  return cfg;
});

// When /auth/refresh_token fails, distinguish:
//   - 401/403  → the refresh cookie is genuinely invalid. Logout + redirect.
//   - 5xx / network error / no response → the svc or its backing store is
//     unreachable. Setting dbUnavailable lets resilient routes (e.g.
//     /platform/health) render a banner instead of bouncing to /login.
//     The original request still throws so callers see the failure; we
//     just don't destroy the in-memory session.
function isAuthInvalidRefreshFailure(e: unknown): boolean {
  const status = (e as AxiosError | undefined)?.response?.status;
  return status === 401 || status === 403;
}

client.interceptors.response.use(undefined, async (err: AxiosError) => {
  // 422 BUDGET_EXCEEDED — surface a localized toast before propagating.
  const errData = err.response?.data as (BudgetExceededErrorDTO & { statusCode?: number }) | undefined;
  if (err.response?.status === 422 && errData?.code === 'BUDGET_EXCEEDED') {
    const t = i18n.t.bind(i18n);
    const blockedBy = errData.blockedBy;
    let description: string;
    if (blockedBy === TokenBudgetBlockerENUM.CREDITS) {
      description = buildCreditsDescription(errData, t);
    } else if (blockedBy === TokenBudgetBlockerENUM.BILLING) {
      // F2 review Finding 1: BILLING is a subscription-inactive cutoff, not a
      // day/week/month/year cap — it carries no cap/remaining numbers to
      // render, so it gets its own dedicated copy rather than falling through
      // to the period-map lookups below (which have no BILLING entry and
      // previously rendered the raw i18n key literally, e.g.
      // "errors:budgetExceeded.bodyundefinedNoCap"). The string is
      // self-contained (includes its own call-to-action), so the generic
      // `cta` key is not appended here.
      description = t('errors:budgetExceeded.bodyBilling');
      // F2 (roulette): plain `in` walks the prototype chain — an off-contract
      // `blockedBy` equal to an inherited key ('toString', 'constructor', …)
      // would wrongly match `blockedBy in PERIOD_KEY` and render a garbled
      // i18n key. hasOwnProperty restricts the check to PERIOD_KEY's own
      // DAY/WEEK/MONTH/YEAR entries.
    } else if (Object.prototype.hasOwnProperty.call(PERIOD_KEY, blockedBy)) {
      const periodKey = PERIOD_KEY[blockedBy];
      const suffix = PERIOD_BODY_SUFFIX[blockedBy];
      const capCents = errData.cap?.[periodKey] ?? null;
      const remainingCents = Number(errData.remaining?.[periodKey] ?? '0');
      // Derive used = cap - remaining so the toast shows "X used of Y", not "X remaining of Y".
      // BudgetExceededErrorDTO.remaining is "cents remaining" (not consumed). See web-03-F1.
      const usedCents = capCents != null ? Number(capCents) - remainingCents : 0;
      const currentUsd = (usedCents / 100).toFixed(2);
      const capUsd = capCents != null ? (Number(capCents) / 100).toFixed(2) : null;
      const bodyKey = capUsd != null
        ? `errors:budgetExceeded.body${suffix}`
        : `errors:budgetExceeded.body${suffix}NoCap`;
      description = (capUsd != null
        ? t(bodyKey, { currentUsd, capUsd })
        : t(bodyKey)) + ' ' + t('errors:budgetExceeded.cta');
    } else {
      // Future-proofing (F2 review recommendation): an unrecognized blocker
      // value (e.g. a new enum member the client hasn't caught up to yet)
      // must never render an undefined i18n key literally — fall back to the
      // server-provided human message.
      description = errData.message || t('errors:unknown');
    }
    useAlertStore.getState().push({
      variant: 'error',
      title: t('errors:budgetExceeded.title'),
      description,
    });
    throw err;
  }

  // CONSENT_REQUIRED: a gate appeared (or a version bumped) mid-session — refresh
  // the pending-consents cache so the blocking modal mounts. Rethrow for the caller.
  // Literal key (not the usePendingConsents CONSENT_PENDING_KEY export) on purpose —
  // importing that module here would cycle back to this file via its `client` import.
  if (err.response?.status === 403 && (err.response.data as { code?: string } | undefined)?.code === 'CONSENT_REQUIRED') {
    void queryClient.invalidateQueries({ queryKey: ['consent', 'pending'] });
    throw err;
  }

  // IMPERSONATION_READ_ONLY: this tab did not know of the impersonation, so nobody was asked for a
  // reason. Ask who is impersonated now: the next try asks for one. The key is literal as above.
  if (err.response?.status === 403 && (err.response.data as { code?: string } | undefined)?.code === 'IMPERSONATION_READ_ONLY') {
    void queryClient.invalidateQueries({ queryKey: ['platform', 'impersonation', 'current'] });
    throw err;
  }

  // PASSWORD_CHANGE_REQUIRED: belt-and-braces — normal navigation is already
  // gated client-side by RequirePasswordChanged (every route but /change-password
  // wraps in that guard). This only fires if a call slips through some other
  // path (e.g. a stale tab, or a route added later that forgets the gate) and
  // svc's guard 403s the request instead. Redirect and rethrow — assign() does
  // not stop JS execution, so the caller must still see the rejection.
  if (
    err.response?.status === 403 &&
    (err.response.data as { code?: string } | undefined)?.code === 'PASSWORD_CHANGE_REQUIRED' &&
    window.location.pathname !== '/change-password'
  ) {
    window.location.assign('/change-password');
    throw err;
  }

  const original = err.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
  if (!original || err.response?.status !== 401 || original._retry) throw err;
  // WEB-BUG-001: /auth/change-password's 401 means "wrong current password" —
  // a genuine auth-flow answer, not a stale-token signal. Treating it as the
  // latter silently refreshes + retries, masking the real error from the
  // user. (Audited the rest of the /auth/* surface: password-reset/confirm
  // returns 400 for an invalid/expired token per svc's auth.controller.ts,
  // never 401, so it doesn't share this class.)
  if (
    original.url?.includes('/auth/refresh_token') ||
    original.url?.includes('/auth/login') ||
    original.url?.includes('/auth/change-password')
  ) {
    throw err;
  }

  original._retry = true;
  // The store owns the single in-flight refresh promise (coalesced across the
  // interceptor and every SSE hook). We only layer the auth-failure-vs-outage
  // branching on top of its result.
  try {
    await useAuthStore.getState().refreshAccessToken();
  } catch (e) {
    if (isAuthInvalidRefreshFailure(e)) {
      await useAuthStore.getState().logout(loginPageForReturn());
    } else {
      useAuthStore.getState().setDbUnavailable(true);
    }
    throw e;
  }
  return client.request(original);
});
