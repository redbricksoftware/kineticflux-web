import { useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { useRunNodeStatusContext } from './RunEventsContext';
import { RunErrorModal } from './RunErrorModal';

interface Props {
  orgId: string;
  flowRunId: string;
  steps?: readonly { id: string; data?: unknown }[];
  manifests?: readonly ComponentManifestDTO[];
  onJumpToVertex: (vertexId: string) => void;
  onClear?: () => void;
}

export function RunErrorPill({ orgId, flowRunId, steps, manifests, onJumpToVertex, onClear }: Props) {
  const { t } = useTranslation('canvas');
  const { runStatus } = useRunNodeStatusContext();
  const [open, setOpen] = useState(false);
  if (runStatus !== 'failed' && runStatus !== 'timed_out') return null;
  const color = runStatus === 'failed' ? 'bg-red-600' : 'bg-orange-500';
  const label = runStatus === 'failed' ? t('run.failed') : t('run.timedOut');
  return (
    <>
      <span className={`inline-flex items-center rounded-full text-xs font-medium text-white ${color}`}>
        {/* eslint-disable-next-line no-restricted-syntax -- state-machine pill whose className switches across run statuses (failed=red/timed_out=orange); no intent variant covers this multi-color run-status pill */}
        <button
          type="button"
          data-testid="run-error-pill"
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-1 rounded-full py-1 text-xs font-medium text-white ${onClear ? 'pl-2.5 pr-1.5' : 'px-2.5'}`}
        >
          <AlertTriangle size={12} />
          {label}
        </button>
        {onClear && (
          // eslint-disable-next-line no-restricted-syntax -- inline dismiss button inside run error chip
          <button
            type="button"
            data-testid="clear-run-button"
            title={t('run.clear')}
            aria-label={t('run.clear')}
            onClick={onClear}
            className="mr-1 inline-flex items-center justify-center rounded-full p-0.5 text-white/90 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </span>
      {open && (
        <RunErrorModal
          orgId={orgId}
          flowRunId={flowRunId}
          steps={steps}
          manifests={manifests}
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
