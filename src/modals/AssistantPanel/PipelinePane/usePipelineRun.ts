import { useCallback, useMemo } from 'react';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { useRun } from '@/api/runs/useRun';
import { useRunEvents } from '@/api/runs/useRunEvents';
import { useAssistantStore } from '@/stores/assistantStore';
import { useRunFlow } from '@/api/flows/useRunFlow';
import { CANVAS_TERMINAL_RUN_STATUSES } from '@/lib/runStatus';
import type { PipelineRunContextValue } from './PipelineRunContext';

/**
 * Drives the PipelinePane test-run lifecycle:
 *   - follows the run in `assistantStore.testRunId` as the canvas does, so it also
 *     learns what happened before the pane was opened or while the stream was broken
 *   - exposes `kickOff(inputsJson)` which POSTs a run and writes the
 *     resulting flowRunId back into `assistantStore.testRunId`
 */
export function usePipelineRun(orgId: string, flowId: string): PipelineRunContextValue {
  const testRunId = useAssistantStore((s) => s.testRunId);
  const setTestRunId = useAssistantStore((s) => s.setTestRunId);
  const runFlow = useRunFlow(orgId, flowId);
  const { runStatus, vertexStatus, vertexErrors, vertexDurationMs, connectionStatus } = useRunEvents(orgId, testRunId, null, false);
  // useRunEvents asks for the run; this only reads whether it got an answer.
  const { isError } = useRun(orgId, testRunId ?? '', { enabled: false });
  // Neither the stream nor svc tells of the run any more: waiting for its end would lock Test for good.
  const lost = isError && (connectionStatus === 'error' || connectionStatus === 'reconnecting');
  const isInFlight = runFlow.isPending || (testRunId !== null && !lost && !CANVAS_TERMINAL_RUN_STATUSES.has(runStatus));

  const kickOff = useCallback(
    async (inputsJson: string): Promise<string> => {
      let parsed: Record<string, unknown>;
      try {
        const v: unknown = JSON.parse(inputsJson || '{}');
        if (v === null || typeof v !== 'object' || Array.isArray(v)) {
          throw new Error('invalid-json');
        }
        parsed = v as Record<string, unknown>;
      } catch {
        throw new Error('invalid-json');
      }
      if (!canBeSaved()) throw new Error('unreadable-field'); // of the canvas: the run would take the value before it
      const result = await runFlow.mutateAsync({ inputs: parsed, mode: 'test' });
      setTestRunId(result.flowRunId);
      return result.flowRunId;
    },
    [runFlow, setTestRunId],
  );

  return useMemo<PipelineRunContextValue>(
    () => ({ testRunId, runStatus, isInFlight, vertexStatus, vertexError: vertexErrors, vertexDurationMs, kickOff }),
    [testRunId, runStatus, isInFlight, vertexStatus, vertexErrors, vertexDurationMs, kickOff],
  );
}
