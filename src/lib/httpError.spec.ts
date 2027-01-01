import { describe, it, expect } from 'vitest';
import i18n from 'i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import { makeAxiosError } from '@/test/makeAxiosError';
import { httpStatusOf, detailWithNamesOf, messageFor, structuredServerMessageOf, localizedServerMessageOf } from './httpError';

// Real i18next `t`, bound to the global instance (initialized once by
// src/test/setup.ts / setupI18nForTests, safe to call again here). A
// key-echoing stub would certify a broken `t('errors.network')`-style path as
// correct, since it never actually resolves anything (see WEB-XUX-001 /
// WEB-TEST-001) — so these tests assert the real, resolved English copy.
setupI18nForTests();
const t = i18n.t.bind(i18n);

describe('httpStatusOf', () => {
  it('returns the numeric status from an axios error with a response', () => {
    expect(httpStatusOf(makeAxiosError(404))).toBe(404);
    expect(httpStatusOf(makeAxiosError(500))).toBe(500);
    expect(httpStatusOf(makeAxiosError(401))).toBe(401);
  });

  it('returns undefined for an axios network error (no response)', () => {
    expect(httpStatusOf(makeAxiosError())).toBeUndefined();
  });

  it('returns undefined for a plain Error', () => {
    expect(httpStatusOf(new Error('weird'))).toBeUndefined();
  });

  it('returns undefined for a non-error value', () => {
    expect(httpStatusOf('nope')).toBeUndefined();
    expect(httpStatusOf(undefined)).toBeUndefined();
    expect(httpStatusOf(null)).toBeUndefined();
    expect(httpStatusOf({ response: { status: 500 } })).toBeUndefined();
  });
});

describe('messageFor', () => {
  it('maps a network error (undefined status) to the resolved errors:network copy', () => {
    expect(messageFor(makeAxiosError(), t)).toBe(
      "Can't reach the server. Check your connection and try again.",
    );
  });

  it('maps a non-axios error to errors:network copy (no status → treat as outage)', () => {
    expect(messageFor(new Error('weird'), t)).toBe(
      "Can't reach the server. Check your connection and try again.",
    );
  });

  it('maps 401 and 403 to the resolved errors:unauthorized copy', () => {
    expect(messageFor(makeAxiosError(401), t)).toBe("You don't have permission to do that.");
    expect(messageFor(makeAxiosError(403), t)).toBe("You don't have permission to do that.");
  });

  // D33 and D34: "You don't have permission" sent an organization's admin looking
  // for a role that would not have helped.
  it.each([
    [403, 'SUSPENDED_BY_STAFF', /platform team suspended this organization.*contact support/i],
    [409, 'LAST_ADMINISTRATOR', /last active owner or admin.*make another member/i],
    [409, 'LAST_OWNER', /last active owner of an organization.*make another member an owner first/i],
    [409, 'SUBSCRIPTION_EXISTS', /already has a subscription/i],
    [409, 'TEAM_SUBSCRIPTION_EXISTS', /cancel that subscription in stripe first.*saved already/i],
    [409, 'ENTERPRISE_PLAN', /contact kinetic flux to end it/i],
    [409, 'SUBSCRIPTION_CHANGED', /changed at the same moment/i],
    [409, 'CONNECTOR_INSTANCE_CHANGED', /changed by somebody else.*nothing was saved.*reload/i],
    [403, 'SECRET_MANAGE_REQUIRED', /permission to manage secrets/i],
    [400, 'CONNECTOR_HOST_NOT_ALLOWED', /must be valid and public/i],
    [400, 'WEBHOOK_HOST_NOT_FOUND', /does not exist/i],
    [422, 'WEBHOOK_SECRET_NOT_USABLE', /cannot sign the messages of the webhook/i],
    [409, 'LAST_SUPER_ADMIN', /last active super admin.*another user/i],
  ])('explains a %i %s with its own words, not those of the server', (status, code, words) => {
    expect(messageFor(makeAxiosError(status, { code, message: 'raw server words' }), t)).toMatch(words);
  });

  it.each([
    ['VAULT_LOCKED', /vault is locked/i, false],
    ['TIER_NOT_AVAILABLE', /AI tier that cannot be used right now/i, true],
    ['AGENT_SECRETS_OFF', /does not send saved secrets to on-prem agents/i, false],
    ['AGENT_NOT_ENROLLED', /has no key/i, true],
    ['SECRET_NOT_ALLOWED', /not allowed on agents/i, true],
    ['SECRET_UNAVAILABLE', /deleted or turned off/i, true],
    ['PARTIAL_RUN_NEEDS_MASKED_OUTPUT', /saved without its secret values/i, true],
  ])('explains why a run on an agent does not start: %s (D16)', (code, words, named) => {
    const err = makeAxiosError(409, { code, message: 'Secret X' });
    expect(messageFor(err, t)).toMatch(words);
    expect(detailWithNamesOf(err)).toBe(named ? 'Secret X' : undefined);
  });

  it('keeps the general copy for a code it has no words for', () => {
    expect(messageFor(makeAxiosError(403, { code: 'constructor', message: 'raw' }), t)).toBe("You don't have permission to do that.");
  });

  it('maps 404 to the resolved errors:notFound copy', () => {
    expect(messageFor(makeAxiosError(404), t)).toBe("We couldn't find what you were looking for.");
  });

  it('maps other 4xx to the resolved errors:badRequest copy when no server message is present', () => {
    expect(messageFor(makeAxiosError(400), t)).toBe("That request couldn't be completed.");
    expect(messageFor(makeAxiosError(422), t)).toBe("That request couldn't be completed.");
  });

  it('prefers a safe server-provided message for other 4xx when present', () => {
    expect(messageFor(makeAxiosError(400, { message: 'Email already taken' }), t)).toBe(
      'Email already taken',
    );
  });

  // Nest's ValidationPipe answers a failed DTO with `message: string[]` — one
  // entry per violated constraint. Collapsing that to the generic badRequest
  // copy threw away the only text saying WHICH field the server rejected.
  it('joins a Nest ValidationPipe array message into one presentable string', () => {
    expect(
      messageFor(
        makeAxiosError(400, {
          statusCode: 400,
          error: 'Bad Request',
          message: [
            'overageCapCredits must be a number string',
            'rolloverPercent must not be greater than 100',
          ],
        }),
        t,
      ),
    ).toBe('overageCapCredits must be a number string; rolloverPercent must not be greater than 100');
  });

  it('surfaces a single-entry array message without a separator', () => {
    expect(messageFor(makeAxiosError(400, { message: ['allotmentCredits must be a number string'] }), t)).toBe(
      'allotmentCredits must be a number string',
    );
  });

  it('drops non-string entries from an array message so no object reaches the UI', () => {
    expect(
      messageFor(makeAxiosError(400, { message: ['first is bad', { nested: true }, '', 42] }), t),
    ).toBe('first is bad');
  });

  it('falls back to the resolved errors:badRequest copy when an array message has no usable strings', () => {
    expect(messageFor(makeAxiosError(400, { message: [] }), t)).toBe(
      "That request couldn't be completed.",
    );
    expect(messageFor(makeAxiosError(400, { message: [{ nested: true }] }), t)).toBe(
      "That request couldn't be completed.",
    );
  });

  it('ignores a non-string server message and falls back to the resolved errors:badRequest copy', () => {
    expect(messageFor(makeAxiosError(400, { message: { nested: true } }), t)).toBe(
      "That request couldn't be completed.",
    );
    expect(messageFor(makeAxiosError(400, { message: '' }), t)).toBe(
      "That request couldn't be completed.",
    );
  });

  it('maps 5xx to the resolved errors:serverError copy', () => {
    expect(messageFor(makeAxiosError(500), t)).toBe(
      'The server ran into a problem. Please try again shortly.',
    );
    expect(messageFor(makeAxiosError(503), t)).toBe(
      'The server ran into a problem. Please try again shortly.',
    );
  });

  it('falls back to the resolved errors:generic copy for an unexpected status (1xx/2xx/3xx)', () => {
    expect(messageFor(makeAxiosError(204), t)).toBe('Something went wrong. Please try again.');
    expect(messageFor(makeAxiosError(302), t)).toBe('Something went wrong. Please try again.');
  });

  it('never returns an unresolved i18n key path (regression guard for WEB-XUX-001)', () => {
    const cases: unknown[] = [
      makeAxiosError(),
      makeAxiosError(401),
      makeAxiosError(404),
      makeAxiosError(400),
      makeAxiosError(500),
      makeAxiosError(204),
    ];
    for (const err of cases) {
      expect(messageFor(err, t)).not.toMatch(/^errors\./);
    }
  });
});

describe('structuredServerMessageOf', () => {
  it('returns the raw message when the body carries both code and message', () => {
    expect(structuredServerMessageOf(makeAxiosError(503, { code: 'X', message: 'nope' }))).toBe(
      'nope',
    );
  });

  it('returns undefined when code is missing', () => {
    expect(structuredServerMessageOf(makeAxiosError(503, { message: 'nope' }))).toBeUndefined();
  });

  it('returns undefined when message is missing', () => {
    expect(structuredServerMessageOf(makeAxiosError(503, { code: 'X' }))).toBeUndefined();
  });

  it('returns undefined for a non-axios error', () => {
    expect(structuredServerMessageOf(new Error('weird'))).toBeUndefined();
  });
});

// web QA P2: BUDGET_CHECK_UNAVAILABLE's raw svc message was English-only,
// violating the project's every-user-facing-string-is-i18n rule. This is
// the first structured code to get a translated `errors:*` key that must
// win over the raw wire message.
describe('localizedServerMessageOf', () => {
  it('resolves the translated errors:budgetCheckUnavailable copy for BUDGET_CHECK_UNAVAILABLE, ignoring the raw server message', () => {
    const err = makeAxiosError(503, {
      code: 'BUDGET_CHECK_UNAVAILABLE',
      message: 'raw svc wording that must NOT win',
    });
    expect(localizedServerMessageOf(err, t)).toBe(
      'Billing service is temporarily unavailable — your credit balance could not be checked. Please try again in a moment.',
    );
  });

  it('falls back to the raw server message for a structured code with no localized key', () => {
    const err = makeAxiosError(503, { code: 'SOME_OTHER_CODE', message: 'nope' });
    expect(localizedServerMessageOf(err, t)).toBe('nope');
  });

  it('returns undefined when the body has no code (nothing structured to localize or fall back to)', () => {
    expect(localizedServerMessageOf(makeAxiosError(503, { message: 'nope' }), t)).toBeUndefined();
  });

  it('returns undefined for a non-axios error', () => {
    expect(localizedServerMessageOf(new Error('weird'), t)).toBeUndefined();
  });

  it('never returns an unresolved i18n key path (regression guard for WEB-XUX-001)', () => {
    const err = makeAxiosError(503, { code: 'BUDGET_CHECK_UNAVAILABLE', message: 'nope' });
    expect(localizedServerMessageOf(err, t)).not.toMatch(/^budgetCheckUnavailable$/);
    expect(localizedServerMessageOf(err, t)).not.toMatch(/^errors\./);
  });
});
