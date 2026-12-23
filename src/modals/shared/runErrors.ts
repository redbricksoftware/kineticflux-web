import type { TFunction } from 'i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { formatValidationError } from '@/lib/saveErrors';
import { stepNames } from '@/lib/stepNames';
import { redactRunText } from '@/pages/RunInspectPage/redactRunOutput';

/** `FlowRun.error`, as the runner and svc write it. */
interface RunError {
  type?: string;
  message?: string;
  /** The names of `type` and `message` in older runs. */
  errorType?: string;
  errorMessage?: string;
  /** For the person, from the component that failed. */
  userMessage?: string;
  /** What is wrong with the flow, or the step that failed. */
  details?: ValidationError[] | { vertexId?: string };
}

export interface RunFailure {
  text: string;
  /** One line for each thing that is wrong with the flow. */
  details: string[];
  /** The text is ours, and not that of the server. */
  translated: boolean;
  /** The step that failed. Without one, the run failed as a whole. */
  vertexId?: string;
}

const KEYS: Readonly<Record<string, string>> = {
  ValidationError: 'failure.invalidFlow',
  timeout: 'failure.timeout',
  worker_lost: 'failure.serverLost',
  svc_restart: 'failure.serverLost',
  enqueue_lost: 'failure.notStarted',
  enqueue_failed: 'failure.notStarted',
  agent_stale_heartbeat: 'failure.agentLost',
  agent_offline: 'failure.agentOffline',
  AgentExecutionMisroute: 'failure.agentMisroute',
  VaultLockedRunError: 'failure.vaultLocked',
  VaultUnreachableRunError: 'failure.vaultUnreachable',
  VaultMigrationInProgressRunError: 'failure.vaultMigration',
};

/** The namespaces of the texts, for `useTranslation` of who calls `runFailureOf`. */
export const RUN_FAILURE_NAMESPACES = ['runs', 'canvas', 'errors'];

/** Why a run failed, in the language of the user where we have words for it; otherwise what the server says. */
export function runFailureOf(error: object | null | undefined, t: TFunction, steps: readonly { id: string; data?: unknown }[] = [], manifests: readonly ComponentManifestDTO[] = []): RunFailure | null {
  if (!error) return null;
  const { errorType = '', errorMessage, type = errorType, message = errorMessage, userMessage, details } = error as RunError;
  const wrong = Array.isArray(details) ? details : [];
  const vertexId = Array.isArray(details) ? undefined : details?.vertexId;
  const ours = (text: string, lines: string[] = []): RunFailure => ({ text, details: lines, translated: true, vertexId });

  // The runner passes on what svc answered, as text: `svc resolve-secrets 403: {"code":…}`.
  if (typeof message === 'string' && /\bSECRET_RESERVED\b/.test(message)) return ours(t('secretReserved', { ns: 'errors' }));
  if (wrong.some((d) => d.code === 'EMPTY_GRAPH')) return ours(t('inspect.emptyPublishedVersion', { ns: 'runs' }));
  if (vertexId === undefined && Object.hasOwn(KEYS, type)) {
    const nameOf = stepNames(steps, manifests);
    const inCanvas = ((key: string, options?: object) => t(key, { ns: 'canvas', ...options })) as unknown as TFunction;
    return ours(t(KEYS[type]!, { ns: 'runs' }), wrong.map((d) => redactRunText(formatValidationError(d, inCanvas, nameOf))));
  }
  const text = userMessage || message || type;
  return text ? { text: redactRunText(text), details: [], translated: false, vertexId } : null;
}
