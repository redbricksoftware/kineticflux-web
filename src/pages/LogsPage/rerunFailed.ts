import type { TFunction } from 'i18next';
import { httpStatusOf, isAnswerLost, messageFor } from '@/lib/httpError';
import type { Alert } from '@/stores/alertStore';

/**
 * svc takes no more runs in one request. It starts as many as the organization has left in
 * this minute, and names the others in `deferred`.
 */
export const RERUN_LIMIT = 100;

/** svc's `BulkRerunResponseDTO`: lists, not counts. An older svc sends no `code`. */
export interface BulkRerunResponse {
  accepted?: string[];
  rejected?: Array<{ flowRunId: string; reason: string; code?: string; rerunFlowRunId?: string }>;
  /** Not looked at, because they were over the limit of new runs per minute. */
  deferred?: string[];
}

const REASON_KEYS: Readonly<Record<string, string>> = {
  ALREADY_RERUN: 'alreadyRerun',
  RUN_NOT_TERMINAL: 'notFinished',
  RUN_SUCCEEDED: 'succeeded',
  RUN_TRIGGER_GONE: 'triggerGone',
  RUN_KIND_NOT_RERUNNABLE: 'notWholeFlow',
  NOT_FOUND: 'notFound',
  FLOW_NOT_PUBLISHED: 'notPublished',
  FLOW_DISABLED: 'disabled',
  FLOW_INPUT_VALIDATION_FAILED: 'inputs',
  BUDGET_EXCEEDED: 'budget',
  ORG_SUSPENDED: 'suspended',
  ORG_NOT_FOUND: 'orgGone',
  VAULT_LOCKED: 'vaultLocked',
  TIER_NOT_AVAILABLE: 'tierNotAvailable',
  AGENT_SECRETS_OFF: 'agentSecretsOff',
  AGENT_NOT_ENROLLED: 'agentNotEnrolled',
  SECRET_NOT_ALLOWED: 'secretNotAllowed',
  SECRET_UNAVAILABLE: 'secretUnavailable',
};

/** Each reason once, with the number of runs. */
function reasonsOf(rejected: NonNullable<BulkRerunResponse['rejected']>, t: TFunction): string {
  const counts = new Map<string, number>();
  for (const { code, reason } of rejected) {
    const text = code !== undefined && Object.hasOwn(REASON_KEYS, code) ? t(`runs:rerunAllFailed.reason.${REASON_KEYS[code]!}`) : reason;
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return [...counts].map(([text, count]) => t('runs:rerunAllFailed.reasonCount', { text, count })).join(' ');
}

/** The newer runs of those that were rerun already, each once. An older svc does not name them. */
function newerRunsOf(rejected: NonNullable<BulkRerunResponse['rejected']>): string[] {
  return [...new Set(rejected.flatMap((r) => (r.rerunFlowRunId ? [r.rerunFlowRunId] : [])))];
}

const restAction = (rest: string[], t: TFunction, rerunRest: (runIds: string[]) => void) => ({
  label: t('runs:rerunAllFailed.rerunRest', { count: rest.length }),
  onClick: () => rerunRest(rest),
});

/** The lists are optional: svc answered, so runs were started, and a body of another form costs the counts only. */
export function rerunAlertFor(
  { accepted = [], rejected = [], deferred = [] }: BulkRerunResponse,
  t: TFunction,
  showRuns: (runIds: string[]) => void,
  rerunRest: (runIds: string[]) => void,
): Omit<Alert, 'id'> {
  if (deferred.length > 0) {
    return {
      variant: 'warning',
      title:
        accepted.length === 0
          ? t('runs:rerunAllFailed.noneStarted')
          : rejected.length === 0
            ? t('runs:rerunAllFailed.success', { accepted: accepted.length })
            : t('runs:rerunAllFailed.partial', { accepted: accepted.length, rejected: rejected.length }),
      description: [t('runs:rerunAllFailed.deferred', { count: deferred.length }), ...(rejected.length > 0 ? [reasonsOf(rejected, t)] : [])].join(' '),
      ttl: null,
      action: restAction(deferred, t, rerunRest),
    };
  }
  if (rejected.length === 0) {
    return accepted.length === 0
      ? { variant: 'info', title: t('runs:rerunAllFailed.none') }
      : { variant: 'success', title: t('runs:rerunAllFailed.success', { accepted: accepted.length }) };
  }
  const newerRuns = newerRunsOf(rejected);
  const counts = { accepted: accepted.length, rejected: rejected.length };
  return {
    ...(accepted.length === 0
      ? { variant: 'error' as const, title: t('runs:rerunAllFailed.noneAccepted', counts) }
      : { variant: 'warning' as const, title: t('runs:rerunAllFailed.partial', counts) }),
    description: reasonsOf(rejected, t),
    ttl: null,
    ...(newerRuns.length > 0 && {
      action: { label: t('runs:rerunAllFailed.showNewer', { count: newerRuns.length }), onClick: () => showRuns(newerRuns) },
    }),
  };
}

/**
 * Without an answer the runs may have been started. svc starts none of them a second time.
 * `rest`: the runs that a request before had to leave. Refused for the limit again, they keep their button.
 */
export function rerunErrorAlertFor(err: unknown, t: TFunction, rest?: { runIds: string[]; rerun: (runIds: string[]) => void }): Omit<Alert, 'id'> {
  if (isAnswerLost(err)) {
    return { variant: 'warning', title: t('runs:rerunAllFailed.answerLost'), description: t('runs:rerunAllFailed.answerLostDescription'), ttl: null };
  }
  const status = httpStatusOf(err);
  if (status === undefined) return { variant: 'error', title: t('runs:rerunAllFailed.error') };
  return {
    variant: 'error',
    title: t('runs:rerunAllFailed.refused'),
    description: status === 429 ? t('runs:rerunAllFailed.tooMany') : messageFor(err, t),
    ttl: null,
    ...(status === 429 && rest && { action: restAction(rest.runIds, t, rest.rerun) }),
  };
}
