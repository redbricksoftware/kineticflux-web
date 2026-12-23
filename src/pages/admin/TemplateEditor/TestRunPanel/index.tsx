import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { PrimaryButton, CancelButton } from '@/components/ui';
import type { GraphPayloadDTO } from '@kineticflux/shared-dto/templates/graphPayload.dto';
import { useRun } from '@/api/runs/useRun';
import { useRunEvents } from '@/api/runs/useRunEvents';
import { httpStatusOf } from '@/lib/httpError';
import { CANVAS_TERMINAL_RUN_STATUSES } from '@/lib/runStatus';
import { useAlertStore } from '@/stores/alertStore';
import { useStartTemplateTestRunMutation } from '../api/useStartTemplateTestRunMutation';
import { OrgContextPicker } from './OrgContextPicker';
import { RunStatusStrip } from './RunStatusStrip';

interface OrgOption {
  orgId: string;
  orgName: string;
}

interface Props {
  templateId: string;
  graph: GraphPayloadDTO;
  runFlowOrgs: OrgOption[];
  onClose: () => void;
}

const POLL_MS = 5000;

export function TestRunPanel({ templateId, graph, runFlowOrgs, onClose }: Props) {
  const { t } = useTranslation(['admin', 'canvas']);
  const push = useAlertStore((s) => s.push);
  const [orgId, setOrgId] = useState<string | null>(runFlowOrgs[0]?.orgId ?? null);
  const [runId, setRunId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const startMutation = useStartTemplateTestRunMutation(orgId ?? '');
  // The run that is found to be gone. It has ended: svc deletes a test run then.
  const [goneRunId, setGoneRunId] = useState<string | null>(null);
  const gone = runId !== null && goneRunId === runId;

  const run = useRunEvents(orgId ?? '', gone ? null : runId, null, false);
  const ended = gone || CANVAS_TERMINAL_RUN_STATUSES.has(run.runStatus);
  // Asked for besides the events: a short run can be over before the stream is open, and the
  // gateway does not repeat what it has sent.
  const poll = useRun(orgId ?? '', runId ?? '', { enabled: !ended, refetchInterval: POLL_MS });
  // Not right after the start: the replica may not have the run yet. Once it had it, the date stays
  // although the data goes with the 404.
  if (!ended && runId && httpStatusOf(poll.error) === 404 && (poll.dataUpdatedAt > 0 || poll.errorUpdatedAt - startedAt >= POLL_MS)) setGoneRunId(runId);
  // A stream that is refused for good and a run that cannot be read: nothing more will come.
  const lost = run.connectionStatus === 'error' && poll.isError;
  const running = runId !== null && !ended && !lost;

  // PATTERN-KEYREMOUNT: reset runId when the org selection changes so a stale
  // run from the previous org is not shown alongside a new org selection.
  const [lastOrgId, setLastOrgId] = useState<string | null>(orgId);
  if (orgId !== lastOrgId) {
    setLastOrgId(orgId);
    setRunId(null);
  }

  const start = () => {
    if (!orgId) return;
    if (!canBeSaved()) {
      push({ variant: 'error', title: t('canvas:canvas.unreadableField.run') }); // the run would take the value before it
      return;
    }
    startMutation.mutate(
      { templateId, graph },
      {
        onSuccess: (data) => {
          setStartedAt(Date.now());
          setRunId(data.runId);
        },
      },
    );
  };

  return (
    <aside className="w-80 border-l border-zinc-200 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t('templateEditor.testRunPanel.title')}</h3>
        <CancelButton type="button" onClick={onClose}>
          {t('templateEditor.testRunPanel.close')}
        </CancelButton>
      </div>
      <div className="mt-2">
        <OrgContextPicker options={runFlowOrgs} value={orgId} onChange={setOrgId} />
      </div>
      <PrimaryButton
        type="button"
        className="mt-2 w-full"
        disabled={!orgId || startMutation.isPending || running}
        onClick={start}
      >
        {startMutation.isPending
          ? t('templateEditor.testRunPanel.starting')
          : running
            ? t('templateEditor.testRunPanel.running')
            : t('templateEditor.testRunPanel.startButton')}
      </PrimaryButton>
      {runId && (
        <div className="mt-3">
          <RunStatusStrip run={run} gone={gone} graph={graph} />
        </div>
      )}
    </aside>
  );
}
