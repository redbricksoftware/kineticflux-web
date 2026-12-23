import { useTranslation } from 'react-i18next';
import type { GraphPayloadDTO } from '@kineticflux/shared-dto/templates/graphPayload.dto';
import type { RunEventsState } from '@/api/runs/useRunEvents';
import { useComponentManifests } from '@/hooks/useComponentManifests';
import { CANVAS_TERMINAL_RUN_STATUSES, type RunStatus } from '@/lib/runStatus';
import { stepNames } from '@/lib/stepNames';
import { redactRunText } from '@/pages/RunInspectPage/redactRunOutput';

interface Props {
  run: Pick<RunEventsState, 'runStatus' | 'connectionStatus' | 'vertexErrors'>;
  /** svc removed the run before its outcome got here. */
  gone: boolean;
  /** What was run: names the steps that failed. */
  graph: GraphPayloadDTO;
}

const STATUS_KEY = {
  idle: 'runs:runStatus.QUEUED',
  running: 'runs:runStatus.RUNNING',
  succeeded: 'runs:runStatus.SUCCEEDED',
  failed: 'runs:runStatus.FAILED',
  cancelled: 'runs:runStatus.CANCELLED',
  timed_out: 'runs:runStatus.TIMED_OUT',
} as const satisfies Record<RunStatus, string>;

/**
 * How the test run goes and ended, with the errors of its steps. All that is to be known of it is
 * here: svc deletes a test run as soon as it ends, so there is no page to link to (web-034-07).
 */
export function RunStatusStrip({ run, gone, graph }: Props) {
  const { t } = useTranslation(['admin', 'runs']);
  const nameOf = stepNames(graph.nodes, useComponentManifests(null).data);
  const live = !gone && !CANVAS_TERMINAL_RUN_STATUSES.has(run.runStatus);
  const cutOff = run.connectionStatus === 'reconnecting' || run.connectionStatus === 'error';

  return (
    <div className="rounded border border-border p-2 text-xs text-fg">
      <div role="status">
        {gone ? (
          t('templateEditor.runStatus.gone')
        ) : (
          <>
            <span className="font-medium">{t('templateEditor.runStatus.label')}</span> {t(STATUS_KEY[run.runStatus])}
          </>
        )}
      </div>
      {live && cutOff && <p className="mt-1 text-muted-fg">{t('templateEditor.runStatus.cutOff')}</p>}
      {run.vertexErrors.size > 0 && (
        <ul className="mt-1 space-y-1 text-destructive wrap-anywhere">
          {[...run.vertexErrors].map(([stepId, error]) => (
            <li key={stepId}>
              <span className="font-medium">{nameOf(stepId)}</span>: {redactRunText(error.userMessage ?? error.message)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
