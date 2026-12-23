import { useState } from 'react';
import { PipelineRunContext } from './PipelineRunContext';
import { usePipelineRun } from './usePipelineRun';
import { TestHeader } from './TestHeader';
import { MiniCanvas } from './MiniCanvas';
import { VertexInspectorDrawer } from './VertexInspectorDrawer';

interface Props {
  orgId: string;
  flowId: string;
  /** The canvas behind the panel has edits that are not saved. */
  canvasDirty: boolean;
}

/**
 * Container for the fullscreen Assistant's right column. Owns
 * `selectedVertexId` (drives the inspector drawer) and the
 * PipelineRunContext provider used by the mini-canvas + drawer.
 */
export function PipelinePane({ orgId, flowId, canvasDirty }: Props) {
  const [selectedVertexId, setSelectedVertexId] = useState<string | null>(null);
  const run = usePipelineRun(orgId, flowId);

  return (
    <PipelineRunContext.Provider value={run}>
      <div className="flex h-full flex-col" data-testid="pipeline-pane">
        <TestHeader orgId={orgId} flowId={flowId} canvasDirty={canvasDirty} />
        <div className="relative flex-1">
          <MiniCanvas
            orgId={orgId}
            flowId={flowId}
            onSelectVertex={setSelectedVertexId}
          />
          {selectedVertexId && (
            <VertexInspectorDrawer
              orgId={orgId}
              flowId={flowId}
              vertexId={selectedVertexId}
              onClose={() => setSelectedVertexId(null)}
            />
          )}
        </div>
      </div>
    </PipelineRunContext.Provider>
  );
}
