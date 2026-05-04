import React, { useState } from 'react';
import { useRunPartial } from './useRunPartial';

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

export function RunToHereButton(props: RunToHereButtonProps): React.JSX.Element {
  const [busy, setBusy] = useState<'idle' | 'saving' | 'starting'>('idle');
  const mutate = useRunPartial({ orgId: props.orgId, flowId: props.flowId });

  const onClick = async () => {
    try {
      setBusy('saving');
      await props.onEnsureSaved();
      setBusy('starting');
      const { flowRunId } = await mutate.mutateAsync({ targetVertexId: props.targetVertexId });
      props.onRunStarted(flowRunId);
    } finally {
      setBusy('idle');
    }
  };

  const label =
    busy === 'saving' ? 'Saving…' :
    busy === 'starting' ? 'Running…' :
    'Run to here';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={props.disabled || busy !== 'idle'}
      className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
    >
      {label}
    </button>
  );
}
