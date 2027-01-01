import { useState, useMemo } from 'react';
import { X, Settings, SlidersHorizontal, Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Edge, Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { RunErrorSummary, VertexOutputSummary } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { useInUserLanguage, useTranslatedManifestCtx } from './nodes/TranslatedManifestsContext';
import { NodeInputForm } from './nodes/NodeInputForm';
import { AdvancedPanel } from './nodes/AdvancedPanel';
import { hasAdvancedSettings } from './nodes/advancedInputs';
import { ConnectorToolsetConfigPanel } from './nodes/ConnectorToolsetConfigPanel';
import type { MovedFields } from './flowInterfaceEdges';
import { FlowInputTriggerConfigPanel } from './nodes/FlowInputTriggerConfigPanel';
import { FlowReturnConfigPanel } from './nodes/FlowReturnConfigPanel';
import { LlmModelSourceConfigPanel } from './nodes/config/LlmModelSourceConfigPanel';
import { RunInspectorPanel, VertexStatusDot } from './runs/RunInspectorPanel';
import { useRunNodeStatusContext } from './runs/RunEventsContext';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { useNodePlaceholders } from './useNodePlaceholders';
import { cn } from '@/lib/utils';
import { IconButton } from '@/components/ui';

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
  /** Optional input focus trigger (e.g. clicking a connection badge on the canvas card). */
  focusInput?: { name: string; token: number };
  /** Assigns a connector instance to this step using the same undo/dirty path as the Auth panel. */
  onAssignVertex?: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
  readOnly?: boolean;
  onClose: () => void;
  onChange: (inputName: string, value: unknown, moved?: MovedFields) => void;
  /**
   * Called instead of `onChange` for DROPDOWN auto-corrections (value not in
   * option list → reset to first option). When provided, these normalizations
   * update the node data without marking the canvas dirty. Falls back to
   * `onChange` when omitted.
   */
  onNormalize?: (inputName: string, value: unknown) => void;
}

export function NodeEditorPanel({
  orgId,
  flowRunId,
  flowId,
  nodeId,
  nodeData,
  manifest: givenManifest,
  edges,
  nodes,
  manifestsById: givenManifestsById,
  sseError,
  outputSummary,
  initialTab,
  focusInput,
  onAssignVertex,
  readOnly = false,
  onClose,
  onChange,
  onNormalize,
}: Props) {
  const manifest = useTranslatedManifestCtx(givenManifest.componentId) ?? givenManifest;
  const manifestsById = useInUserLanguage(givenManifestsById);
  // Substitution context for inputs that declare readOnly: true and contain
  // {{backendUrl}} / {{flowId}} / {{triggerId}} placeholders (Webhook
  // trigger's endpoint URL + curl example). `triggerId` is resolved from
  // the Trigger row matching `nodeId` (= vertexId) — see useNodePlaceholders.
  const placeholders = useNodePlaceholders(orgId, flowId, nodeId);
  const { t } = useTranslation('canvas');
  const [tab, setTab] = useState<Tab>(initialTab ?? 'config');
  // nodeeditorpa-1-2: re-select the tab when the parent hands us a NEW explicit
  // `initialTab` (e.g. jumpToVertex → Output on an already-open node — the panel
  // is keyed by nodeId, so a same-node jump does NOT remount and the initial
  // useState above no longer runs). Track the previous initialTab so an
  // UNRELATED re-render (initialTab unchanged/absent) never clobbers the user's
  // manual tab pick. Adjust-during-render (see
  // adjust-state-during-render-sentinel-init), but the sentinel starts AT
  // initialTab — not undefined — because useState already seeds `tab` from
  // initialTab on mount, so no redundant first-render re-sync is needed.
  const [prevInitialTab, setPrevInitialTab] = useState<Tab | undefined>(initialTab);
  if (initialTab !== undefined && initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setTab(initialTab);
  }
  const [prevFocusToken, setPrevFocusToken] = useState<number | undefined>(focusInput?.token);
  if (focusInput?.token !== undefined && focusInput.token !== prevFocusToken) {
    setPrevFocusToken(focusInput.token);
    setTab('config');
  }
  const { vertexStatus } = useRunNodeStatusContext();
  const status = vertexStatus.get(nodeId);

  // Build the "this input is wired from upstream" map so the config form
  // can disable static fields + show the upstream label. Same shape +
  // semantics as ComponentNode's incomingByInput. See meta task #38/#39.
  const incomingByInput = useMemo(() => {
    const map = new Map<string, { upstreamLabel: string; sourceHandle: string; upstreamNodeId: string }>();
    for (const e of edges) {
      if (e.target !== nodeId) continue;
      const upstreamNodeId = e.source;
      // nodeeditorpa-1-3: user-facing fallback label (rendered via
      // ConnectedInputBadge → t('input.connectedFrom', { label })), so it must
      // be translated, not a bare English literal.
      let label = t('input.anotherNode');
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
  }, [edges, nodes, manifestsById, nodeId, t]);

  const hasAdvanced = hasAdvancedSettings(manifest);

  const hasOutput = !!flowRunId && (!!outputSummary || !!sseError || status === 'built' || status === 'failed' || status === 'failed-handled');

  // If the active tab disappears (no advanced fields, or no run), fall back to config.
  // Note: state is reset on node change via key={nodeId} from the parent.
  const effectiveTab: Tab = (() => {
    if (tab === 'advanced' && !hasAdvanced) return 'config';
    if (tab === 'output' && !hasOutput) return 'config';
    return tab;
  })();

  return (
    <aside
      // Wider default + media-query bump for laptop+ since JSON outputs are
      // commonly deep (per meta task #30). w-80 felt cramped — w-[28rem]
      // (~448px) gives room without dominating the canvas.
      className="max-sm:fixed max-sm:inset-0 max-sm:z-40 max-sm:w-full max-sm:border-l-0 sm:w-[min(28rem,100vw)] lg:w-[min(34rem,100vw)] shrink-0 border-l border-border bg-card-bg flex flex-col overflow-hidden shadow-lg select-text"
      data-testid="node-editor-panel"
      data-step-settings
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
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('node.closeEditor')}
        >
          <X size={14} />
        </IconButton>
      </div>

      {/* Tabs */}
      <div className="shrink-0 flex border-b border-border bg-muted">
        <TabButton
          icon={<Settings size={14} />}
          label={t('node.tab.config')}
          active={effectiveTab === 'config'}
          onClick={() => setTab('config')}
        />
        {hasAdvanced && (
          <TabButton
            icon={<SlidersHorizontal size={14} />}
            label={t('node.tab.advanced')}
            active={effectiveTab === 'advanced'}
            onClick={() => setTab('advanced')}
          />
        )}
        {hasOutput && (
          <TabButton
            icon={<Eye size={14} />}
            label={t('node.tab.output')}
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
            onNormalize={onNormalize}
            incomingByInput={incomingByInput}
            placeholders={placeholders}
            readOnly={readOnly}
            allNodes={nodes}
            allEdges={edges}
            manifestsById={manifestsById}
            focusInput={focusInput}
            onAssignVertex={onAssignVertex}
          />
        )}

        {effectiveTab === 'advanced' && (
          <AdvancedPanel
            manifest={manifest}
            data={nodeData}
            organizationId={orgId}
            onClose={onClose}
            onChange={onChange}
            onNormalize={onNormalize}
            placeholders={placeholders}
            wired={incomingByInput}
            readOnly={readOnly}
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
    // eslint-disable-next-line no-restricted-syntax -- tab button with active/inactive state-machine className; no intent tab-button variant exists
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
  onChange: (inputName: string, value: unknown, moved?: MovedFields) => void;
  onNormalize?: (inputName: string, value: unknown) => void;
  incomingByInput?: Map<string, { upstreamLabel: string; sourceHandle: string; upstreamNodeId: string }>;
  placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
  readOnly?: boolean;
  allNodes?: ReadonlyArray<Node>;
  allEdges?: ReadonlyArray<Edge>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
  focusInput?: { name: string; token: number };
  onAssignVertex?: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
}

function ConfigTab({ manifest, data, organizationId, flowId, nodeId, onChange, onNormalize, incomingByInput, placeholders, readOnly = false, allNodes, allEdges, manifestsById, focusInput, onAssignVertex }: ConfigTabProps) {
  const { t } = useTranslation('canvas');
  const { data: orgDetail } = useGetOrg(manifest.componentId === 'generic.schedule_trigger' ? organizationId : undefined);

  // Bespoke panel: the connector_toolset node has a custom multi-step config UI
  // (vendor → connection → action multiselect) that can't be expressed as generic
  // inputs. Branch here before the generic NodeInputForm path.
  if (manifest.name === 'connector_toolset') {
    return (
      <ConnectorToolsetConfigPanel
        data={data}
        organizationId={organizationId}
        onChange={onChange}
        manifestsById={manifestsById}
        readOnly={readOnly}
      />
    );
  }

  if (manifest.name === 'flow_input_trigger') {
    return <FlowInputTriggerConfigPanel data={data} onChange={onChange} readOnly={readOnly} />;
  }

  // FlowReturnConfigPanel is a read-only DISPLAY of the trigger's declared
  // outputs (a <ul> mirror kept in sync by an effect) — it has NO user-editable
  // controls, so there is nothing to gate on `readOnly` (nodeeditorpa-1-1).
  if (manifest.name === 'flow_return') {
    return <FlowReturnConfigPanel data={data} onChange={onChange} />;
  }

  if (manifest.name === 'llm') {
    return (
      <LlmModelSourceConfigPanel
        manifest={manifest}
        data={data}
        organizationId={organizationId}
        nodeId={nodeId}
        flowId={flowId}
        onChange={onChange}
        onNormalize={onNormalize}
        incomingByInput={incomingByInput}
        placeholders={placeholders}
        readOnly={readOnly}
        allNodes={allNodes}
        allEdges={allEdges}
        manifestsById={manifestsById}
        focusInput={focusInput}
        onAssignVertex={onAssignVertex}
      />
    );
  }

  const nonAdvanced = manifest.inputs.filter(
    (i) => i.type !== InputTypeENUM.HANDLE && (!('advanced' in i) || i.advanced !== true),
  );

  if (manifest.componentId === 'generic.schedule_trigger') {
    return (
      <NodeInputForm
        manifest={manifest}
        data={data}
        organizationId={organizationId}
        nodeId={nodeId}
        flowId={flowId}
        onChange={onChange}
        onNormalize={onNormalize}
        incomingByInput={incomingByInput}
        placeholders={placeholders}
        readOnly={readOnly}
        minScheduleIntervalSeconds={orgDetail?.runsMinScheduleIntervalSeconds}
        allNodes={allNodes as Array<{ id: string; type?: string; data: Record<string, unknown> }> | undefined}
        allEdges={allEdges as Array<{ source: string; target: string }> | undefined}
        manifests={manifestsById}
        focusInput={focusInput}
        onAssignVertex={onAssignVertex}
      />
    );
  }

  if (nonAdvanced.length === 0) {
    return <p className="text-xs italic text-muted-fg">{t('node.noInputs')}</p>;
  }

  return (
    <NodeInputForm
      manifest={{ ...manifest, inputs: nonAdvanced }}
      data={data}
      organizationId={organizationId}
      nodeId={nodeId}
      flowId={flowId}
      onChange={onChange}
      onNormalize={onNormalize}
      incomingByInput={incomingByInput}
      placeholders={placeholders}
      readOnly={readOnly}
      allNodes={allNodes as Array<{ id: string; type?: string; data: Record<string, unknown> }> | undefined}
      allEdges={allEdges as Array<{ source: string; target: string }> | undefined}
      manifests={manifestsById}
      focusInput={focusInput}
      onAssignVertex={onAssignVertex}
    />
  );
}
