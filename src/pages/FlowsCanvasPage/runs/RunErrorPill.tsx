import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRunNodeStatusContext } from './RunEventsContext';
import { RunErrorModal } from './RunErrorModal';

interface Props {
  orgId: string;
  flowRunId: string;
  onJumpToVertex: (vertexId: string) => void;
}

export function RunErrorPill({ orgId, flowRunId, onJumpToVertex }: Props) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const [open, setOpen] = useState(false);
  if (runStatus !== 'failed' && runStatus !== 'timed_out') return null;
  const color = runStatus === 'failed' ? 'bg-red-600' : 'bg-orange-500';
  const label = runStatus === 'failed' ? t('run.failed') : t('run.timedOut');
  return (
    <>
      {/* eslint-disable-next-line no-restricted-syntax -- state-machine pill whose className switches across run statuses (failed=red/timed_out=orange); no intent variant covers this multi-color run-status pill */}
      <button
        type="button"
        data-testid="run-error-pill"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-white ${color}`}
      >
        <AlertTriangle size={12} />
        {label}
      </button>
      {open && (
        <RunErrorModal
          orgId={orgId}
          flowRunId={flowRunId}
          onClose={() => setOpen(false)}
          onJumpToVertex={(v) => {
            setOpen(false);
            onJumpToVertex(v);
          }}
        />
      )}
    </>
  );
}
