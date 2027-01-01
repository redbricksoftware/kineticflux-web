import { isAxiosError } from 'axios';
import type { TFunction } from 'i18next';

/**
 * Shared HTTP-error classification helpers.
 *
 * `httpStatusOf` is the single primitive the rest of the app uses to decide
 * "auth-invalid vs transient outage" without each call site re-implementing the
 * axios-error shape check. Mirrors the classification already baked into
 * `src/api/client.ts` (401/403 → auth-invalid; everything else, incl. 5xx /
 * network / non-axios → transient). Later remediation waves adopt this helper at
 * those call sites; do NOT diverge the rules here from client.ts.
 *
 * TESTS: this gates on `isAxiosError` (the axios-set brand), so a plain
 * `{ response: { status } }` mock classifies as a network error (undefined). Use
 * `makeAxiosError()` from `src/test/makeAxiosError.ts` to exercise these paths.
 */
export function httpStatusOf(err: unknown): number | undefined {
  return isAxiosError(err) ? err.response?.status : undefined;
}

/** True when svc reports that the upstream billing or spend-breakdown route is not configured. */
export function isBillingNotConfiguredError(err: unknown): boolean {
  if (!isAxiosError(err) || err.response?.status !== 404) return false;
  const code = (err.response.data as { code?: unknown } | null | undefined)?.code;
  return code === 'BILLING_NOT_CONFIGURED';
}

/** Whether the request may have done its work although it failed: no answer came, or one of a server in trouble. */
export function isAnswerLost(err: unknown): boolean {
  const status = httpStatusOf(err);
  return isAxiosError(err) && (status === undefined || status >= 500);
}

/**
 * Extract a safe, user-presentable message the server attached to a 4xx body.
 *
 * Handles BOTH shapes svc answers with: the scalar `{ message: string }` of a
 * hand-thrown exception, and the `{ message: string[] }` of Nest's
 * ValidationPipe — one entry per violated class-validator constraint. The
 * array form was previously discarded, so every DTO-validation 400 in the app
 * collapsed to the generic `errors:badRequest` copy and the user never learned
 * WHICH field the server rejected. Entries are joined with '; ' (rather than
 * ', ') because the constraint strings themselves often contain commas.
 *
 * Non-string entries are dropped, so a nested object still never reaches the
 * UI. Returns undefined when the body carries nothing usable.
 */
export function serverMessageOf(err: unknown): string | undefined {
  if (!isAxiosError(err)) return undefined;
  const data: unknown = err.response?.data;
  if (data === null || typeof data !== 'object') return undefined;
  const message = (data as Record<string, unknown>).message;
  if (typeof message === 'string') return message.length > 0 ? message : undefined;
  if (Array.isArray(message)) {
    const joined = (message as unknown[])
      .filter((m): m is string => typeof m === 'string' && m.length > 0)
      .join('; ');
    return joined.length > 0 ? joined : undefined;
  }
  return undefined;
}

/**
 * A server-authored, user-presentable message from a DELIBERATE application
 * error — a body carrying BOTH a `code` and a `message`.
 *
 * The `code` requirement is what makes this safe to surface for 5xx as well as
 * 4xx: svc's own exceptions always carry one and their messages are written for
 * users (e.g. BUDGET_CHECK_UNAVAILABLE's "Billing service is temporarily
 * unavailable — please try again in a moment"), whereas Nest's default 500 body
 * is a bare `{statusCode, message: 'Internal server error'}` that reads worse
 * than the localized generic copy. Callers decide when to prefer this over
 * `messageFor` — it is deliberately NOT folded into `messageFor`, whose 4xx
 * behavior (any `message` string, no `code` needed) is relied on elsewhere.
 */
export function structuredServerMessageOf(err: unknown): string | undefined {
  if (!isAxiosError(err)) return undefined;
  const data: unknown = err.response?.data;
  if (data === null || typeof data !== 'object') return undefined;
  const { code, message } = data as Record<string, unknown>;
  if (typeof code !== 'string' || code.length === 0) return undefined;
  return typeof message === 'string' && message.length > 0 ? message : undefined;
}

/**
 * The `code` off a body carrying both `code` and `message` (see
 * `structuredServerMessageOf`) — undefined otherwise. Kept private: callers
 * that need the raw message use `structuredServerMessageOf`; callers that
 * need a localized message use `localizedServerMessageOf` below.
 */
export function structuredServerCodeOf(err: unknown): string | undefined {
  if (!isAxiosError(err)) return undefined;
  const data: unknown = err.response?.data;
  if (data === null || typeof data !== 'object') return undefined;
  const { code, message } = data as Record<string, unknown>;
  if (typeof code !== 'string' || code.length === 0) return undefined;
  return typeof message === 'string' && message.length > 0 ? code : undefined;
}

/** The field that svc refused, when it names one (`errors[0].property`). */
export function refusedPropertyOf(err: unknown): string | undefined {
  const errors = isAxiosError(err) ? (err.response?.data as { errors?: unknown } | null | undefined)?.errors : undefined;
  const property = Array.isArray(errors) ? (errors[0] as { property?: unknown } | null | undefined)?.property : undefined;
  return typeof property === 'string' ? property : undefined;
}

/**
 * Codes with a translated i18n key that should win over svc's own (English)
 * wording — see `localizedServerMessageOf`. Add an entry here + the matching
 * `errors:<key>` string in en/fr/es as each structured code earns a proper
 * translation; every other code keeps falling back to the raw server message.
 *
 * BUDGET_CHECK_UNAVAILABLE (568ea9ee / BUG-QA-4) was the first case: honest
 * but English-only, since svc's message string is never run through i18next.
 */
const LOCALIZED_SERVER_ERROR_KEYS: Readonly<Record<string, string>> = {
  BUDGET_CHECK_UNAVAILABLE: 'budgetCheckUnavailable',
  SUSPENDED_BY_STAFF: 'suspendedByStaff',
  LAST_ADMINISTRATOR: 'lastAdministrator',
  LAST_OWNER: 'lastOwner',
  LAST_SUPER_ADMIN: 'lastSuperAdmin',
  PASSWORD_ALREADY_SET: 'passwordAlreadySet',
  ACCOUNT_CLOSED: 'accountClosed',
  FIRST_OWNER_ALREADY_NAMED: 'firstOwnerAlreadyNamed',
  FIRST_OWNER_NO_ACCOUNT: 'firstOwnerNoAccount',
  FIRST_OWNER_HAS_STAFF_PASSWORD: 'firstOwnerHasStaffPassword',
  FIRST_OWNER_IS_STAFF: 'firstOwnerIsStaff',
  SINGLE_ORGANIZATION_ONLY: 'singleOrganizationOnly',
  SECRET_IN_USE: 'secretInUse',
  SECRET_RESERVED: 'secretReserved',
  IMPERSONATION_READ_ONLY: 'impersonationReadOnly',
  SECRET_MANAGE_REQUIRED: 'secretManageRequired',
  CONNECTOR_INSTANCE_CHANGED: 'connectorInstanceChanged',
  SIGN_IN_ACCOUNT_UNKNOWN: 'signInAccountUnknown',
  SUBSCRIPTION_EXISTS: 'subscriptionExists',
  TEAM_SUBSCRIPTION_EXISTS: 'teamSubscriptionExists',
  ENTERPRISE_PLAN: 'enterprisePlan',
  SUBSCRIPTION_CHANGED: 'subscriptionChanged',
  VAULT_LOCKED: 'vaultLocked',
  TIER_NOT_AVAILABLE: 'tierNotAvailable',
  TIER_VERSION_EXISTS: 'tierVersionExists',
  TIER_DRAFT_CHANGED: 'tierDraftChanged',
  TIER_NOT_A_DRAFT: 'tierNotADraft',
  ZUORA_BASE_URL_INVALID: 'zuoraBaseUrlInvalid',
  CONNECTOR_HOST_NOT_ALLOWED: 'hostNotAllowed',
  WEBHOOK_HOST_NOT_FOUND: 'webhookHostNotFound',
  WEBHOOK_SECRET_NOT_USABLE: 'webhookSecretNotUsable',
  COMPONENT_VERSION_NEWER: 'componentVersionNewer',
  // Why a run on an on-prem agent does not start (D16).
  AGENT_SECRETS_UNAVAILABLE: 'agentSecretsUnavailable',
  AGENT_SECRETS_OFF: 'agentSecretsOff',
  AGENT_NOT_ENROLLED: 'agentNotEnrolled',
  SECRET_NOT_ALLOWED: 'secretNotAllowed',
  SECRET_UNAVAILABLE: 'secretUnavailable',
  PARTIAL_RUN_NEEDS_MASKED_OUTPUT: 'partialRunNeedsMaskedOutput',
  MAIL_NOT_SET_UP: 'mailNotSetUp',
  IMPERSONATION_NOT_ALLOWED: 'impersonationNotAllowed',
  INVITATION_ALREADY_EXISTS: 'invitationAlreadyExists',
  INVITATION_RATE_LIMITED: 'invitationRateLimited',
  ALREADY_MEMBER: 'alreadyMember',
};

/**
 * The secrets for which svc refused to save a flow (a 422 without a code): a flow must
 * not use them, or they are gone. Empty for every other error.
 */
export function invalidSecretRefIdsOf(err: unknown): string[] {
  const ids = isAxiosError(err) ? (err.response?.data as { invalidSecretRefIds?: unknown } | null | undefined)?.invalidSecretRefIds : undefined;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
}

/** Codes for which svc names the step, the secret or the agent in its message only. */
const NAMED_IN_MESSAGE: ReadonlySet<string | undefined> = new Set(['TIER_NOT_AVAILABLE', 'AGENT_NOT_ENROLLED', 'SECRET_NOT_ALLOWED', 'SECRET_UNAVAILABLE', 'PARTIAL_RUN_NEEDS_MASKED_OUTPUT']);

/** The message of svc (English) to go under the translated one, if only it says which step, secret or agent is meant. */
export function detailWithNamesOf(err: unknown): string | undefined {
  return NAMED_IN_MESSAGE.has(structuredServerCodeOf(err)) ? structuredServerMessageOf(err) : undefined;
}

/** The translated copy for a code we have words for; undefined for every other error. */
function translatedCodeOf(err: unknown, t: TFunction): string | undefined {
  if (invalidSecretRefIdsOf(err).length > 0) return t('secretsNotForFlow', { ns: 'errors' });
  const code = structuredServerCodeOf(err);
  // hasOwn: an off-contract code such as 'constructor' must not match an inherited key.
  return code !== undefined && Object.hasOwn(LOCALIZED_SERVER_ERROR_KEYS, code)
    ? t(LOCALIZED_SERVER_ERROR_KEYS[code]!, { ns: 'errors' })
    : undefined;
}

/** These a person removes on the spot, and then may see the same as before (see `client.ts`). */
const REMOVABLE = new Set(['CONSENT_REQUIRED', 'PASSWORD_CHANGE_REQUIRED']);

/** svc says that this person may not see it, or that it is gone. Asking again gives no other answer. */
export function isRefusal(err: unknown): boolean {
  const status = httpStatusOf(err);
  if (status === 404) return true;
  const code = isAxiosError(err) ? (err.response?.data as { code?: unknown } | null | undefined)?.code : undefined;
  return status === 403 && !(typeof code === 'string' && REMOVABLE.has(code));
}

/**
 * `structuredServerMessageOf`, but a localized string wins over the raw
 * server message when the error's `code` has a translation entry in
 * `LOCALIZED_SERVER_ERROR_KEYS`. Falls back to the raw server message for
 * every other structured code (still safe — svc authors those for users),
 * and to undefined when the body isn't structured at all — same contract as
 * `structuredServerMessageOf`.
 */
export function localizedServerMessageOf(err: unknown, t: TFunction): string | undefined {
  return translatedCodeOf(err, t) ?? structuredServerMessageOf(err);
}

/**
 * Why svc refused (a 4xx), to go under a title that says what failed. Undefined
 * for an outage or a cancelled request: the title is enough then.
 */
export function refusalReasonOf(err: unknown, t: TFunction): string | undefined {
  const status = httpStatusOf(err);
  return status !== undefined && status >= 400 && status < 500 ? messageFor(err, t) : undefined;
}

/**
 * Derive a localized, user-facing message from an unknown error.
 *
 *   - a code in LOCALIZED_SERVER_ERROR_KEYS            → its translated copy, whatever the status
 *   - undefined status (network / timeout / non-axios) → errors:network
 *   - 401 / 403                                        → errors:unauthorized
 *   - 404                                              → errors:notFound
 *   - other 4xx                                        → server-provided message
 *                                                        if safe, else errors:badRequest
 *   - 5xx                                              → errors:serverError
 *   - anything else (1xx/2xx/3xx)                      → errors:generic
 *
 * `t` is the i18next translate fn. The keys live as FLAT entries in the
 * `errors` namespace (mirrored across en/fr/es; locale-parity test enforces
 * this), so every call passes `{ ns: 'errors' }` explicitly rather than a
 * dotted path — i18next's key separator is '.', not the namespace separator,
 * so `t('errors.network')` would resolve inside the CALLER's bound namespace
 * and never find the flat `network` key (mirrors the working pattern in
 * `reportError.ts`).
 */
export function messageFor(err: unknown, t: TFunction): string {
  const translated = translatedCodeOf(err, t);
  if (translated !== undefined) return translated;

  const status = httpStatusOf(err);

  if (status === undefined) return t('network', { ns: 'errors' });
  if (status === 401 || status === 403) return t('unauthorized', { ns: 'errors' });
  if (status === 404) return t('notFound', { ns: 'errors' });
  if (status >= 400 && status < 500) {
    return serverMessageOf(err) ?? t('badRequest', { ns: 'errors' });
  }
  if (status >= 500) return t('serverError', { ns: 'errors' });
  return t('generic', { ns: 'errors' });
}
