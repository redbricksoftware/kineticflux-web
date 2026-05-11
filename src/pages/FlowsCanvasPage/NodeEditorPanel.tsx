import { useState, useMemo } from 'react';
import { X, Settings, SlidersHorizontal, Eye } from 'lucide-react';
import type { Edge } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { RunErrorSummary, VertexOutputSummary } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { NodeInputForm } from './nodes/NodeInputForm';
import { AdvancedPanel } from './nodes/AdvancedPanel';
import { RunInspectorPanel, VertexStatusDot } from './runs/RunInspectorPanel';
import { useRunEventsContext } from './runs/RunEventsContext';
import { cn } from '@/lib/utils';

type Tab = 'config' | 'advanced' | 'output';

interface Props {
  orgId: string;
  flowRunId: string | null;
  nodeId: string;
  nodeData: Record<string, unknown>;
  manifest: ComponentManifestDTO;
  edges: ReadonlyArray<Edge>;
  sseError: RunErrorSummary | undefined;
  outputSummary: VertexOutputSummary | undefined;
  /** Optional initial tab — defaults to 'config'. Used by RunErrorPill to jump to Output. */
  initialTab?: Tab;
  onClose: () => void;
  onChange: (inputName: string, value: unknown) => void;
}

export function NodeEditorPanel({
  orgId,
  flowRunId,
  nodeId,
  nodeData,
  manifest,
  edges,
  sseError,
  outputSummary,
  initialTab,
  onClose,
  onChange,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'config');
  const { vertexStatus } = useRunEventsContext();
  const status = vertexStatus.get(nodeId);

  const advancedCount = useMemo(
    () =>
      manifest.inputs.filter(
        (i) => i.type !== InputTypeENUM.HANDLE && 'advanced' in i && i.advanced === true,
      ).length,
    [manifest],
  );

  const hasOutput = !!flowRunId && (!!outputSummary || !!sseError || status === 'built' || status === 'failed' || status === 'failed-handled');

  // If the active tab disappears (no advanced fields, or no run), fall back to config.
  // Note: state is reset on node change via key={nodeId} from the parent.
  const effectiveTab: Tab = (() => {
    if (tab === 'advanced' && advancedCount === 0) return 'config';
    if (tab === 'output' && !hasOutput) return 'config';
    return tab;
  })();

  return (
    <aside
      // Wider default + media-query bump for laptop+ since JSON outputs are
      // commonly deep (per meta task #30). w-80 felt cramped — w-[28rem]
      // (~448px) gives room without dominating the canvas.
      className="w-[28rem] lg:w-[34rem] shrink-0 border-l border-border bg-card-bg flex flex-col overflow-hidden shadow-lg select-text"
      data-testid="node-editor-panel"
    >
      {/* Header */}
      <div className="shrink-0 border-b border-border px-3 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg truncate">{manifest.displayName}</p>
          <div className="flex items-center gap-2">
            <p className="font-mono text-[10px] text-muted-fg truncate">{nodeId}</p>
            {status && <VertexStatusDot status={status} />}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close editor"
          className="shrink-0 text-muted-fg hover:text-fg"
        >
          <X size={14} />
        </button>
      </div>

      {/* Tabs */}
      <div className="shrink-0 flex border-b border-border bg-muted">
        <TabButton
          icon={<Settings size={14} />}
          label="Config"
          active={effectiveTab === 'config'}
          onClick={() => setTab('config')}
        />
        {advancedCount > 0 && (
          <TabButton
            icon={<SlidersHorizontal size={14} />}
            label="Advanced"
            active={effectiveTab === 'advanced'}
            onClick={() => setTab('advanced')}
          />
        )}
        {hasOutput && (
          <TabButton
            icon={<Eye size={14} />}
            label="Output"
            active={effectiveTab === 'output'}
            onClick={() => setTab('output')}
          />
        )}
      </div>

      {/* Tab content — stop wheel propagation so scrolling the JSON tree
          doesn't pan/zoom the underlying ReactFlow canvas (meta task #30). */}
      <div
        className="min-h-0 flex-1 overflow-y-auto p-3"
        onWheel={(e) => e.stopPropagation()}
      >
        {effectiveTab === 'config' && (
          <ConfigTab
            manifest={manifest}
            data={nodeData}
            organizationId={orgId}
            onChange={onChange}
          />
        )}

        {effectiveTab === 'advanced' && advancedCount > 0 && (
          <AdvancedPanel
            manifest={manifest}
            data={nodeData}
            organizationId={orgId}
            onClose={onClose}
            onChange={onChange}
          />
        )}

        {effectiveTab === 'output' && flowRunId && (
          <RunInspectorPanel
            orgId={orgId}
            flowRunId={flowRunId}
            nodeId={nodeId}
            nodeData={nodeData}
            manifest={manifest}
            edges={edges}
            sseError={sseError}
            outputSummary={outputSummary}
          />
        )}
      </div>
    </aside>
  );
}

// ── Tab button ────────────────────────────────────────────────────────────

interface TabButtonProps {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}

function TabButton({ icon, label, active, onClick }: TabButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors border-b-2',
        active
          ? 'border-primary text-fg'
          : 'border-transparent text-muted-fg hover:text-fg',
      )}
      title={label}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

// ── Config tab — non-advanced, non-HANDLE inputs ─────────────────────────

interface ConfigTabProps {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  organizationId: string;
  onChange: (inputName: string, value: unknown) => void;
}

function ConfigTab({ manifest, data, organizationId, onChange }: ConfigTabProps) {
  const nonAdvanced = manifest.inputs.filter(
    (i) => i.type !== InputTypeENUM.HANDLE && (!('advanced' in i) || i.advanced !== true),
  );

  if (nonAdvanced.length === 0) {
    return <p className="text-xs italic text-muted-fg">No basic inputs.</p>;
  }

  return (
    <NodeInputForm
      manifest={{ ...manifest, inputs: nonAdvanced }}
      data={data}
      organizationId={organizationId}
      onChange={onChange}
    />
  );
}
