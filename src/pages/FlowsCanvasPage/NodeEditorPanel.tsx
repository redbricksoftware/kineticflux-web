import { useState, useMemo } from 'react';
import { X, Settings, SlidersHorizontal, Eye } from 'lucide-react';
import type { Edge, Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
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
  flowId?: string;
  nodeId: string;
  nodeData: Record<string, unknown>;
  manifest: ComponentManifestDTO;
  edges: ReadonlyArray<Edge>;
  /**
   * All canvas nodes (used to derive upstream display labels for inputs that
   * are wired). Optional so existing tests + callers don't all need to pass
   * it; when omitted the wired-from indicator just shows "(another node)"
   * instead of the actual upstream label.
   */
  nodes?: ReadonlyArray<Node>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  sseError: RunErrorSummary | undefined;
  outputSummary: VertexOutputSummary | undefined;
  /** Optional initial tab — defaults to 'config'. Used by RunErrorPill to jump to Output. */
  initialTab?: Tab;
  authenticationSelector?: {
    inputName: string;
    selectedProfileId: string;
    options: ReadonlyArray<{ profileId: string; name: string }>;
    onSelect: (profileId: string) => void;
  };
  readOnly?: boolean;
  onClose: () => void;
  onChange: (inputName: string, value: unknown) => void;
}

export function NodeEditorPanel({
  orgId,
  flowRunId,
  flowId,
  nodeId,
  nodeData,
  manifest,
  edges,
  nodes,
  manifestsById,
  sseError,
  outputSummary,
  initialTab,
  authenticationSelector,
  readOnly = false,
  onClose,
  onChange,
}: Props) {
  // Substitution context for inputs that declare readOnly: true and contain
  // {{backendUrl}} / {{flowId}} / {{triggerId}} placeholders (Webhook
  // trigger's endpoint URL + curl example). backendUrl prefers
  // VITE_API_BASE_URL (set to the public svc host in dev/prod so external
  // SaaS callers reach the ingress route directly) and falls back to
  // window.location.origin when the env is unset (same-domain reverse-
  // proxy deployments).
  const placeholders = useMemo(
    () => ({
      backendUrl:
        (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
        (typeof window !== 'undefined' ? window.location.origin : ''),
      flowId: flowId ?? '',
      triggerId: nodeId,
    }),
    [flowId, nodeId],
  );
  const [tab, setTab] = useState<Tab>(initialTab ?? 'config');
  const { vertexStatus } = useRunEventsContext();
  const status = vertexStatus.get(nodeId);

  // Build the "this input is wired from upstream" map so the config form
  // can disable static fields + show the upstream label. Same shape +
  // semantics as ComponentNode's incomingByInput. See meta task #38/#39.
  const incomingByInput = useMemo(() => {
    const map = new Map<string, { upstreamLabel: string; sourceHandle: string; upstreamNodeId: string }>();
    for (const e of edges) {
      if (e.target !== nodeId) continue;
      const upstreamNodeId = e.source;
      let label = '(another node)';
      if (nodes) {
        const upstream = nodes.find((n) => n.id === upstreamNodeId);
        if (upstream) {
          const upstreamData = upstream.data as ComponentNodeData;
          const upstreamManifest = manifestsById?.get(upstreamData.componentId);
          label = upstreamManifest?.displayName ?? upstreamData.componentId ?? label;
        }
      }
      if (typeof e.targetHandle === 'string') {
        map.set(e.targetHandle, {
          upstreamLabel: label,
          sourceHandle: typeof e.sourceHandle === 'string' ? e.sourceHandle : '',
          upstreamNodeId,
        });
      }
    }
    return map;
  }, [edges, nodes, manifestsById, nodeId]);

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
            flowId={flowId}
            nodeId={nodeId}
            onChange={onChange}
            incomingByInput={incomingByInput}
            placeholders={placeholders}
            authenticationSelector={authenticationSelector}
            readOnly={readOnly}
          />
        )}

        {effectiveTab === 'advanced' && advancedCount > 0 && (
          <AdvancedPanel
            manifest={manifest}
            data={nodeData}
            organizationId={orgId}
            onClose={onClose}
            onChange={onChange}
            placeholders={placeholders}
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
            nodes={nodes}
            manifestsById={manifestsById}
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
  flowId?: string;
  nodeId: string;
  onChange: (inputName: string, value: unknown) => void;
  incomingByInput?: Map<string, { upstreamLabel: string; sourceHandle: string; upstreamNodeId: string }>;
  placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
  authenticationSelector?: {
    inputName: string;
    selectedProfileId: string;
    options: ReadonlyArray<{ profileId: string; name: string }>;
    onSelect: (profileId: string) => void;
  };
  readOnly?: boolean;
}

function ConfigTab({ manifest, data, organizationId, flowId, nodeId, onChange, incomingByInput, placeholders, authenticationSelector, readOnly = false }: ConfigTabProps) {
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
      nodeId={nodeId}
      flowId={flowId}
      onChange={onChange}
      incomingByInput={incomingByInput}
      placeholders={placeholders}
      authenticationSelector={authenticationSelector}
      readOnly={readOnly}
    />
  );
}
