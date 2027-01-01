import type { TFunction } from 'i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { formatValidationError } from '@/lib/saveErrors';
import { stepNames } from '@/lib/stepNames';
import { redactRunText } from '@/lib/redactRunOutput';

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

const RUNNER_COMPONENT_RE = /^Component '([^']+)' at vertex '([^']+)' threw:\s*/;
const RUN_MAPPING_RE = /^runMapping:\s*([^\s:]+)\s*(?:→|->)\s*([^\s:]+):\s*/;
const RUN_PIPELINE_RE = /^runPipeline:\s*step\s+\d+\s*(?:\([^)]+\))?\s*failed:\s*/i;
const EMPTY_VALUE_RE = /\bcannot read propert(?:y\s+['"]?[^'"]+['"]?\s+of|ies\s+of)\s+(?:undefined|null)\b/i;

/** The namespaces of the texts, for `useTranslation` of who calls `runFailureOf`. */
export const RUN_FAILURE_NAMESPACES = ['runs', 'canvas', 'errors'];

function resolveStepLabel(
  vertexId: string | undefined,
  componentId: string | undefined,
  steps: readonly { id: string; data?: unknown }[],
  manifests: readonly ComponentManifestDTO[],
): string | undefined {
  if (vertexId && steps.some((s) => s.id === vertexId)) {
    return stepNames(steps, manifests)(vertexId);
  }
  if (componentId) {
    const manifest = manifests.find((m) => m.componentId === componentId);
    if (manifest?.displayName) return manifest.displayName;
  }
  return undefined;
}

function formatRunnerMessage(
  rawMessage: string,
  errorType: string,
  vertexId: string | undefined,
  t: TFunction,
  steps: readonly { id: string; data?: unknown }[],
  manifests: readonly ComponentManifestDTO[],
): { text: string; vertexId?: string } | null {
  let body = rawMessage.trim();
  const runnerMatch = RUNNER_COMPONENT_RE.exec(body);
  let componentId: string | undefined;
  let effectiveVertexId = vertexId;
  if (runnerMatch) {
    componentId = runnerMatch[1];
    effectiveVertexId = effectiveVertexId ?? runnerMatch[2];
    body = body.slice(runnerMatch[0].length);
  }

  let field: string | undefined;
  const mappingMatch = RUN_MAPPING_RE.exec(body);
  if (mappingMatch) {
    const target = mappingMatch[2] || mappingMatch[1] || '';
    field = target.replace(/^\$\./, '') || undefined;
    body = body.slice(mappingMatch[0].length);
  }

  const pipelineMatch = RUN_PIPELINE_RE.exec(body);
  if (pipelineMatch) {
    body = body.slice(pipelineMatch[0].length);
  }

  const isScriptContext = Boolean(pipelineMatch || runnerMatch) || /^(?:TypeError|ScriptError|JsError|DataMapperError)$/i.test(errorType);
  const addEmptyHint = isScriptContext && EMPTY_VALUE_RE.test(body);

  if (!runnerMatch && !mappingMatch && !pipelineMatch && !addEmptyHint) {
    return null;
  }

  let message = body.trim() || rawMessage.trim();
  if (addEmptyHint) {
    const sep = /[.!?]$/.test(message) ? ' ' : '. ';
    message = `${message}${sep}${t('failure.emptyValueHint', { ns: 'runs' })}`;
  }

  const step = resolveStepLabel(effectiveVertexId, componentId, steps, manifests);
  const text =
    step && field
      ? t('failure.stepField', { ns: 'runs', step, field, message })
      : step
        ? t('failure.stepMessage', { ns: 'runs', step, message })
        : field
          ? t('failure.fieldMessage', { ns: 'runs', field, message })
          : message;

  return { text: redactRunText(text), vertexId: effectiveVertexId };
}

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
  if (!userMessage && typeof message === 'string') {
    const formatted = formatRunnerMessage(message, type, vertexId, t, steps, manifests);
    if (formatted) {
      return { text: formatted.text, details: [], translated: true, vertexId: formatted.vertexId };
    }
  }
  const text = userMessage || message || type;
  return text ? { text: redactRunText(text), details: [], translated: false, vertexId } : null;
}
