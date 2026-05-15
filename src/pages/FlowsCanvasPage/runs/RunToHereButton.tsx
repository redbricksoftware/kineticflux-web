import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRunPartial } from './useRunPartial';
import { usePartialRunPreview } from './usePartialRunPreview';
import { ReusePromptPanel } from './ReusePromptPanel';
import type { PartialRunPreviewResponseDTO } from '@kineticflux/shared-dto/dist/runs/partialRunPreview.dto';

const REUSE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface RunToHereButtonProps {
  orgId: string;
  flowId: string;
  targetVertexId: string;
  /** Called when canvas has unsaved changes; should resolve after save completes. */
  onEnsureSaved: () => Promise<void>;
  /** Called with the new flowRunId so the parent can wire ?run=<id> for SSE. */
  onRunStarted: (flowRunId: string) => void;
  disabled?: boolean;
}

type Phase = 'idle' | 'saving' | 'previewing' | 'awaiting-choice' | 'starting';

export function RunToHereButton(props: RunToHereButtonProps): React.JSX.Element {
  const { t } = useTranslation('canvas');
  const [phase, setPhase] = useState<Phase>('idle');
  const [preview, setPreview] = useState<PartialRunPreviewResponseDTO | null>(null);
  const previewMut = usePartialRunPreview({ orgId: props.orgId, flowId: props.flowId });
  const runMut = useRunPartial({ orgId: props.orgId, flowId: props.flowId });

  const start = async (strategy: 'REUSE' | 'RERUN_ALL') => {
    setPhase('starting');
    try {
      const { flowRunId } = await runMut.mutateAsync({
        targetVertexId: props.targetVertexId,
        reuseStrategy: strategy,
      });
      props.onRunStarted(flowRunId);
    } finally {
      setPhase('idle');
      setPreview(null);
    }
  };

  const onClick = async () => {
    setPhase('saving');
    try {
      await props.onEnsureSaved();
      setPhase('previewing');
      const p = await previewMut.mutateAsync({ targetVertexId: props.targetVertexId });
      const recent =
        !!p.lastRunAt &&
        Date.now() - new Date(p.lastRunAt).getTime() < REUSE_MAX_AGE_MS;
      if (p.reusable.length > 0 && recent) {
        setPreview(p);
        setPhase('awaiting-choice');
        return;
      }
      await start('RERUN_ALL');
    } catch (err) {
      setPhase('idle');
      throw err;
    }
  };

  const label =
    phase === 'saving'
      ? t('run.toHere.saving')
      : phase === 'previewing'
        ? t('run.toHere.checking')
        : phase === 'starting'
          ? t('run.toHere.running')
          : t('run.toHere.idle');

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={props.disabled || phase !== 'idle'}
        className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
      >
        {label}
      </button>
      {phase === 'awaiting-choice' && preview && preview.lastRunAt && (
        <ReusePromptPanel
          reusable={preview.reusable}
          mustReExecute={preview.mustReExecute}
          lastRunAt={preview.lastRunAt}
          onChoose={(strategy) => { void start(strategy); }}
        />
      )}
    </div>
  );
}
