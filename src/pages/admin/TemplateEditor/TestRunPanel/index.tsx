import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { GraphPayloadDTO } from '@kineticflux/shared-dto/dist/templates/graphPayload.dto';
import { useStartTemplateTestRunMutation } from '../api/useStartTemplateTestRunMutation';
import { useTestRunSSE } from '../hooks/useTestRunSSE';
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

export function TestRunPanel({ templateId, graph, runFlowOrgs, onClose }: Props) {
  const { t } = useTranslation('admin');
  const [orgId, setOrgId] = useState<string | null>(runFlowOrgs[0]?.orgId ?? null);
  const [runId, setRunId] = useState<string | null>(null);
  const startMutation = useStartTemplateTestRunMutation(orgId ?? '');
  const sse = useTestRunSSE(orgId, runId);

  const start = () => {
    if (!orgId) return;
    startMutation.mutate(
      { templateId, graph },
      { onSuccess: (data) => setRunId(data.runId) },
    );
  };

  return (
    <aside className="w-80 border-l border-zinc-200 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t('templateEditor.testRunPanel.title')}</h3>
        <Button type="button" variant="link" size="sm" onClick={onClose}>
          {t('templateEditor.testRunPanel.close')}
        </Button>
      </div>
      <div className="mt-2">
        <OrgContextPicker options={runFlowOrgs} value={orgId} onChange={setOrgId} />
      </div>
      <Button
        type="button"
        className="mt-2 w-full"
        size="sm"
        disabled={!orgId || startMutation.isPending || !!runId}
        onClick={start}
      >
        {startMutation.isPending
          ? t('templateEditor.testRunPanel.starting')
          : runId
            ? t('templateEditor.testRunPanel.running')
            : t('templateEditor.testRunPanel.startButton')}
      </Button>
      {runId && (
        <div className="mt-3">
          <RunStatusStrip
            status={sse.status}
            events={sse.events}
            orgId={orgId}
            runId={runId}
          />
        </div>
      )}
    </aside>
  );
}
