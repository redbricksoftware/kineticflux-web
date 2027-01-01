import type { NodeProps } from '@xyflow/react';
import { Handle, Position, useReactFlow, useNodeConnections, useUpdateNodeInternals } from '@xyflow/react';
import React, { createElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Plug, Eye, ArrowRightLeft } from 'lucide-react';
import { resolveIcon } from '@/lib/resolveIcon';
import { deriveLlmTierBadge, withModelSource } from '@/lib/tierBadge';
import { TierBadge } from '@/components/common/TierBadge';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { useTranslatedManifestCtx, useTranslatedManifestsCtx } from './TranslatedManifestsContext';
import { advancedInputs } from './advancedInputs';
import { computeMissingRequiredInputs } from './nodeCompleteness';
import { mayBecomeActive } from '../canvasHelpers';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { useFlowComponentDrift } from '@/api/flows/useFlowComponentDrift';
import { useNodePlaceholders } from '../useNodePlaceholders';
import { effectiveAcceptsForInputDef } from '../handle-compat';
import { handleColor } from './handleColors';
import { NodeInputForm } from './NodeInputForm';
import { AssistVertexButton } from './AssistVertexButton';
import { VertexRunButton } from './VertexRunButton';
import { useRunNodeStatusContext } from '../runs/RunEventsContext';
import type { VertexStatus } from '@/lib/runStatus';
import { STATUS_BORDER } from '@/lib/runStatus';
import { useCanvasRunControls } from './CanvasRunControlsContext';
import { useIncomingByInput } from './IncomingByInputContext';
import { useIsCanvasReadOnly } from '@/canvas/CanvasModeContext';
import { OutputPreviewModal } from './OutputPreviewModal';
import { usePublishFailedContext } from '../publishFailedContext';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui';

/**
 * Header height in px — used to offset handle dots from node top.
 * MUST stay in sync with the h-10 (40px) class on <header>.
 */
const HEADER_HEIGHT_PX = 40;

function UnknownNodeFallback({ id }: { id: string }) {
  const { t } = useTranslation('canvas');
  return (
    <div className="rounded-md border-2 border-red-500 bg-card-bg p-2 text-xs text-red-600 dark:text-red-400" role="alert">
      <div className="font-semibold">{t('node.unknown')}</div>
      <div className="font-mono text-[10px]">{id}</div>
    </div>
  );
}

/**
 * Resolves the manifest `icon` field to a Lucide icon (same pattern as PaletteItem).
 * Falls back to `<Plug>` for unknown or missing icon names.
 */
function ComponentIcon({ name }: { name: string }) {
  const Icon = resolveIcon(name);
  if (Icon) return createElement(Icon, { size: 14 });
  return <Plug size={14} />;
}

// ── ComponentNode ─────────────────────────────────────────────────────────────

// orgId/flowId are resolved once by the ComponentNode caller (which already
// calls useActiveOrgId + useParams) and passed in — avoids re-invoking those
// same two hooks a second time per render inside this helper.
function useIsOutdated(vertexId: string, orgId: string, flowId: string): boolean {
  const { data } = useFlowComponentDrift(orgId, flowId, Boolean(orgId && flowId));
  return data?.draft.drift.some((d) => d.vertexId === vertexId) ?? false;
}

function sameOffsets(a: Map<string, number>, b: Map<string, number>): boolean {
  return a.size === b.size && [...a].every(([name, top]) => b.get(name) === top);
}

export const ComponentNode = React.memo(function ComponentNode({
  id,
  data,
  selected,
}: NodeProps & { data: ComponentNodeData }) {
  const { t } = useTranslation('canvas');
  const componentId = (data as ComponentNodeData).componentId;
  const manifest = useTranslatedManifestCtx(componentId);
  const { setNodes, getNodes, getEdges } = useReactFlow();
  const organizationId = useActiveOrgId() ?? '';
  const isReadOnly = useIsCanvasReadOnly();
  const { vertexStatus, vertexOutputSummaries, loopProgress } = useRunNodeStatusContext();
  const { activeFlowRunId, onNodeInputChange, onNodeInputNormalize } = useCanvasRunControls();
  const status: VertexStatus = vertexStatus.get(id) ?? 'pending';
  const outputSummary = vertexOutputSummaries.get(id);
  const loopEntry = loopProgress.get(id);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { isFailed, neverRuns, clear: clearFailed } = usePublishFailedContext();
  const publishFailed = isFailed(id);

  // Close the output preview when the run is put away or another one takes its place.
  // This node stays mounted then (xyflow has no run-keyed remount), so the preview
  // would show, or open again for, a run that the user did not choose.
  const [previewedRunId, setPreviewedRunId] = useState(activeFlowRunId);
  if (previewedRunId !== activeFlowRunId) {
    setPreviewedRunId(activeFlowRunId);
    setPreviewOpen(false);
  }

  // ── Incoming-edges map ──────────────────────────────────────────────────────
  // Computed once per graph change in FlowsCanvasPage via IncomingByInputProvider
  // (O(E) total), then read per-node via useIncomingByInput (O(1)).
  // Eliminates the prior O(E×N) per-node per-render iteration (WC-7).
  //
  // allNodes/allEdges are read via the imperative getNodes()/getEdges() getters
  // (stable references off useReactFlow(), not the useNodes()/useEdges() store
  // hooks) so this node does not subscribe to — and re-render on — every node/edge
  // change elsewhere in the graph (WEB-PERF-005). They're only actually consumed
  // by NodeInputForm for the on-demand template picker and decoded-preview text.
  const allNodes = getNodes();
  const allEdges = getEdges();
  const manifestsById = useTranslatedManifestsCtx();
  const { id: routeFlowId } = useParams<{ id: string }>();
  const placeholders = useNodePlaceholders(organizationId, routeFlowId, id);

  // Narrow, reactive subscription for THIS node's own source-side connections
  // only (used for the error-port opacity below) — avoids scanning the full
  // edges array on every render.
  const sourceConnections = useNodeConnections({ id, handleType: 'source' });
  const connectedSourceHandles = useMemo(
    () => new Set(sourceConnections.map((c) => c.sourceHandle).filter((h): h is string => h != null)),
    [sourceConnections],
  );

  const incomingByInput = useIncomingByInput(id) as Map<string, { upstreamLabel: string; sourceHandle: string; upstreamNodeId: string }>;

  // ── Handle-dot row anchoring (inputs) ──────────────────────────────────────
  // r.offsetTop is measured relative to the row's offsetParent — the xyflow
  // `react-flow__node` wrapper, since nothing between it and the row has
  // `position` set. xyflow's <Handle> is also positioned-absolute against that
  // same wrapper, so the raw `r.offsetTop + r.offsetHeight/2` is already the
  // correct `top` value for the handle (no header-height offset to add).
  const formRef = useRef<HTMLDivElement>(null);
  const [rowOffsets, setRowOffsets] = useState<Map<string, number>>(new Map());

  useLayoutEffect(() => {
    const root = formRef.current;
    if (!root) return;

    const measure = () => {
      const rows = root.querySelectorAll<HTMLElement>('[data-input-row][data-input-name]');
      const next = new Map<string, number>();
      for (const r of Array.from(rows)) {
        const name = r.getAttribute('data-input-name');
        if (name) next.set(name, r.offsetTop + r.offsetHeight / 2);
      }
      setRowOffsets((prev) => (sameOffsets(prev, next) ? prev : next));
    };

    measure();

    let rafId: number | null = null;
    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(root);
    // Also observe each row so row-internal height changes (e.g., error messages
    // appearing/disappearing, text-wrap changes) trigger re-measure.
    const rows = root.querySelectorAll<HTMLElement>('[data-input-row]');
    rows.forEach((r) => ro.observe(r));

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [manifest?.inputs]); // depend on manifest.inputs reference so reorder still triggers

  // ── Handle-dot row anchoring (outputs) ─────────────────────────────────────
  const outputFooterRef = useRef<HTMLDivElement>(null);
  const [outputRowOffsets, setOutputRowOffsets] = useState<Map<string, number>>(new Map());

  useLayoutEffect(() => {
    const root = outputFooterRef.current;
    if (!root) return;

    const measure = () => {
      // Each row's offsetTop is relative to the same xyflow node wrapper that
      // <Handle>s are positioned against, so it's already the correct top value
      // — no need to add the footer's offset on top.
      const rows = root.querySelectorAll<HTMLElement>('[data-output-row][data-output-name]');
      const next = new Map<string, number>();
      for (const r of Array.from(rows)) {
        const name = r.getAttribute('data-output-name');
        if (name) next.set(name, r.offsetTop + r.offsetHeight / 2);
      }
      setOutputRowOffsets((prev) => (sameOffsets(prev, next) ? prev : next));
    };

    measure();

    let rafId: number | null = null;
    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(root);
    const rows = root.querySelectorAll<HTMLElement>('[data-output-row]');
    rows.forEach((r) => ro.observe(r));
    // The form stands above these rows: when its height changes, they move without a change of their own size.
    if (formRef.current) ro.observe(formRef.current);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [manifest?.outputs]); // depend on manifest.outputs reference so reorder still triggers

  // xyflow measures the handles of a node only when its size changes, and before
  // the offsets above are applied. Without this no edge can start or end at the
  // handle of a declared field, and an edge keeps its end where a handle was before it moved.
  const updateNodeInternals = useUpdateNodeInternals();
  const { __inputs, __fields } = data as { __inputs?: { name: string }[]; __fields?: { name: string }[] };
  const declaredHandles = JSON.stringify([__inputs, __fields].map((fields) => fields?.map((f) => f.name)));
  useEffect(() => updateNodeInternals(id), [id, declaredHandles, rowOffsets, outputRowOffsets, updateNodeInternals]);

  const setInputValue = useCallback(
    (inputName: string, value: unknown) => {
      // Route through onNodeInputChange from CanvasRunControlsContext so that
      // in-canvas inline edits mark the flow dirty (finding #1). The context
      // callback does all that an edit entails in the parent FlowsCanvasInner.
      onNodeInputChange(id, inputName, value);
    },
    [id, onNodeInputChange],
  );

  const isOutdated = useIsOutdated(id, organizationId, routeFlowId ?? '');
  const { data: orgDetail } = useGetOrg(componentId === 'generic.schedule_trigger' ? organizationId : undefined);

  const shownData = useMemo(() => withModelSource(manifest?.name, (data as Record<string, unknown>) ?? {}), [manifest, data]);
  const missingInputs = useMemo(
    () => (manifest ? computeMissingRequiredInputs(manifest, shownData, incomingByInput) : []),
    [manifest, shownData, incomingByInput],
  );
  const missingCount = missingInputs.length;
  const visibleMissing = missingInputs.slice(0, 5);
  const overflowCount = Math.max(0, missingCount - 5);

  if (!manifest) return <UnknownNodeFallback id={componentId} />;

  const tierBadge = deriveLlmTierBadge(manifest.name, data as Record<string, unknown>);

  const advancedCount = advancedInputs(manifest).length;
  const isBuilt = status === 'built';
  const showPreviewEye = isBuilt && !!activeFlowRunId;

  // Inputs that get a handle dot: non-advanced, currently ACTIVE (its
  // activeWhen gate is satisfied), AND wirable per the same compat rules
  // buildIsValidConnection enforces. Deriving from effectiveAcceptsForInputDef
  // (instead of a local type list) guarantees a dot renders iff a wire can
  // actually attach — it returns null for noHandle inputs and for never-wirable
  // types (SECRET, SECRET_FILE, CONNECTOR_INSTANCE, TABLE, TAB,
  // DATA_MAPPER_CONFIG, JSON_SCHEMA). The mayBecomeActive check keeps handle
  // rendering in sync with NodeInputForm's row rendering (which also hides
  // inactive inputs): an input hidden by an unmet activeWhen has no measured
  // row, so without this filter its handle collapsed to a dead floating dot
  // near the header. Reactive — when activeWhen later becomes satisfied (e.g. a
  // mode change), `data` changes, this recomputes, and the handle reappears.
  const isDelayStep = manifest.componentId === 'core.delay';
  const delayMode = shownData.mode === 'until' ? 'until' : 'duration';
  const wirableInputs = manifest.inputs.filter(
    (i) =>
      !('advanced' in i && i.advanced === true) &&
      !(isDelayStep && ((delayMode === 'until' && i.name === 'durationMs') || (delayMode !== 'until' && i.name === 'untilIso'))) &&
      mayBecomeActive(i, shownData, manifest.inputs, incomingByInput) &&
      effectiveAcceptsForInputDef(i) !== null,
  );

  return (
    <>
      <div
        data-status={status}
        className={[
          'relative rounded-md border-2 bg-card-bg shadow-sm overflow-hidden w-72',
          STATUS_BORDER[status],
          status === 'building' ? 'kf-running-pulse' : '',
          selected ? 'ring-2 ring-indigo-200 dark:ring-indigo-800' : '',
          publishFailed ? 'ring-2 ring-red-500' : '',
        ].join(' ')}
      >
        {publishFailed && (
          <span
            aria-hidden="true"
            data-testid="node-publish-failed-pulse"
            className="pointer-events-none absolute inset-0 z-10 rounded-[4px] ring-2 ring-red-500 ring-inset motion-safe:animate-pulse"
          />
        )}
        {isOutdated && (
          <span
            role="img"
            aria-label={t('updateComponents.badgeAriaLabel')}
            title={t('updateComponents.badgeTitle')}
            className="absolute -top-1.5 -right-1.5 h-3 w-3 rounded-full bg-orange-500 ring-2 ring-white dark:ring-zinc-900 z-10"
          />
        )}
        {/* h-10 = 40px — MUST stay in sync with HEADER_HEIGHT_PX constant above */}
        <header className="h-10 flex items-center gap-2 px-2.5 py-2 bg-linear-to-r from-blue-50 to-card-bg dark:from-[#1E2A3A] dark:to-card-bg border-b border-border">
          <span className="w-5 h-5 bg-card-bg rounded flex items-center justify-center text-muted-fg">
            <ComponentIcon name={manifest.icon} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold leading-tight text-fg">{manifest.displayName}</div>
            <div className="text-[10px] text-muted-fg leading-tight">
              {t('node.categoryVersion', {
                category: t(`node.category.${manifest.category.toLowerCase()}`, { defaultValue: manifest.category.toLowerCase() }),
                version: manifest.version,
              })}
            </div>
          </div>
          {tierBadge && (
            <TierBadge tier={tierBadge.tier} versionPin={tierBadge.versionPin} className="shrink-0" />
          )}
          {/* Hide the Assist edit-affordance in read-only mode. AssistVertexButton
              drives the apply path (applyConfigPatchToVertex → setDirty), so it
              must respect the same read-only contract that hides inline edits. */}
          {!isReadOnly && <AssistVertexButton vertexId={id} assistEnabled={manifest.assistEnabled} />}
          {/* Hide the Run affordance in read-only mode too, matching the sibling
              AssistVertexButton above. VertexRunButton fires a partial run
              (useRunPartial → creates FlowRun rows + consumes org budget); a
              read-only canvas (platform-admin support-view OR a flow locked by
              another user) must not let even a FLOW_EXECUTE holder trigger one.
              The button's internal canExecute (FLOW_EXECUTE) gate still applies
              in edit mode. */}
          {!isReadOnly && <VertexRunButton vertexId={id} />}
          {missingCount > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  role="img"
                  tabIndex={0}
                  aria-label={t('node.missingInputsBadgeAria', { count: missingCount })}
                  data-testid="node-incompleteness-badge"
                  className="inline-flex h-4 min-w-[16px] cursor-default items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  !{missingCount}
                </span>
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                align="end"
                data-testid="node-incompleteness-tooltip"
              >
                <div className="font-semibold">{t('node.missingInputsTooltip')}</div>
                <ul className="mt-1 space-y-0.5">
                  {visibleMissing.map((m) => (
                    <li key={m.name}>• {m.displayName}</li>
                  ))}
                </ul>
                {overflowCount > 0 && (
                  <div className="mt-1 text-muted-fg">
                    {t('node.missingInputsMore', { count: overflowCount })}
                  </div>
                )}
              </TooltipContent>
            </Tooltip>
          )}
          {/* QA finding #10: the red publish-error ring used to self-clear the
              moment the user selected the node — before they'd changed
              anything — leaving no way to tell whether the error was still
              live. It now persists until the node is edited (onNodeInputChange
              of the page) or explicitly dismissed here, mirroring the amber
              missing-inputs badge's info+tooltip shape. */}
          {publishFailed && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-testid="node-publish-failed-badge"
                  aria-label={t('node.publishFailedBadgeAria')}
                  onClick={(e) => {
                    e.stopPropagation();
                    clearFailed(id);
                  }}
                  className="pointer-events-auto inline-flex h-4 min-w-[16px] cursor-pointer items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm outline-none hover:bg-red-600 focus-visible:ring-2 focus-visible:ring-red-300"
                >
                  !
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end" data-testid="node-publish-failed-tooltip">
                {t('node.publishFailedTooltip')}
              </TooltipContent>
            </Tooltip>
          )}
          {neverRuns(id) && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  data-testid="node-never-runs-badge"
                  aria-label={t('node.neverRunsBadgeAria')}
                  onClick={(e) => {
                    e.stopPropagation();
                    clearFailed(id);
                  }}
                  className="pointer-events-auto inline-flex h-4 min-w-[16px] cursor-pointer items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-none text-white shadow-sm outline-none hover:bg-amber-600 focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  !
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end" data-testid="node-never-runs-tooltip">
                {t('node.neverRunsTooltip')}
              </TooltipContent>
            </Tooltip>
          )}
        </header>

        <div ref={formRef}>
          {/* Pass nodeId so a cached webhook signing secret (set after Save or
              Rotate via WebhookSecretCacheContext) renders in the in-canvas
              body just like in the side panel. flowId is intentionally
              omitted — Rotate lives only in the panel to keep the canvas
              uncluttered. */}
          <NodeInputForm
            manifest={manifest}
            data={shownData}
            organizationId={organizationId}
            incomingByInput={incomingByInput}
            placeholders={placeholders}
            nodeId={id}
            flowId={routeFlowId}
            allNodes={allNodes as Array<{ id: string; type?: string; data: Record<string, unknown> }>}
            allEdges={allEdges}
            manifests={manifestsById}
            minScheduleIntervalSeconds={
              manifest.componentId === 'generic.schedule_trigger'
                ? orgDetail?.runsMinScheduleIntervalSeconds
                : undefined
            }
            readOnly={isReadOnly}
            onChange={isReadOnly ? () => { /* no-op: canvas is read-only */ } : setInputValue}
            onNormalize={(name, value) => onNodeInputNormalize(id, name, value)}
            onUpstreamSelect={(upstreamId) =>
              setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === upstreamId })))
            }
          />
        </div>

        {/* Output anchor rows — one per output, measured for handle placement.
            Visually minimal: just a small label strip on the right side of the node.
            Each row is measured so the source handle aligns with its label center. */}
        {manifest.outputs.length > 0 && (
          <div ref={outputFooterRef} className="border-t border-border bg-muted/50">
            {manifest.outputs.map((o) => {
              const isErrorPort = o.type === 'HANDLE' && 'errorPort' in o && (o as { errorPort?: boolean }).errorPort === true;
              return (
                <div
                  key={o.name}
                  data-output-row
                  data-output-name={o.name}
                  className={[
                    'flex items-center justify-end px-2.5 py-1 text-[11px]',
                    isErrorPort ? 'text-red-400 italic' : 'text-muted-fg',
                  ].join(' ')}
                >
                  <span className="truncate">{o.displayName ?? o.name}</span>
                  <span
                    className="ml-1 inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ background: isErrorPort ? '#ef4444' : handleColor(o.type === 'HANDLE' ? o.handleType : 'data') }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Footer icon bar */}
        <footer className="flex items-center border-t border-border bg-muted px-2 py-1">
          {/* Inputs count */}
          <div
            className="flex flex-1 items-center gap-1 text-[11px] text-muted-fg"
            title={`${t('node.inputs.count', { count: manifest.inputs.length })}${advancedCount > 0 ? t('node.inputs.advanced', { count: advancedCount }) : ''}`}
          >
            <Plug size={12} />
            <span>{manifest.inputs.length}</span>
          </div>

          {/* Preview eye — only when built */}
          {showPreviewEye && (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label={t('node.previewOutput')}
              title={outputSummary ? t('node.previewOutput.with_summary', { keys: outputSummary.keys.join(', '), size: outputSummary.size }) : t('node.previewOutput')}
              className="flex items-center justify-center rounded p-1 text-green-600 hover:bg-border dark:text-green-400"
            >
              <Eye size={13} />
            </button>
          )}
          {!showPreviewEye && <div className="flex-none w-6" />}

          {/* Outputs count */}
          <div
            className="flex flex-1 items-center justify-end gap-1 text-[11px] text-muted-fg"
            title={manifest.outputs.map((o) => o.name).join(', ') || t('node.noOutputs')}
          >
            <span>{manifest.outputs.length}</span>
            <ArrowRightLeft size={12} />
          </div>
        </footer>

        {/* Target handles — one per wirable input, anchored to its row */}
        {wirableInputs.map((i) => {
          const offset = rowOffsets.get(i.name);
          // Fallback (just below the header) until layout runs
          const topPx = offset != null ? offset : HEADER_HEIGHT_PX + 8;
          const color =
            i.type === InputTypeENUM.HANDLE
              ? handleColor((i as { accepts: string | readonly string[] }).accepts)
              : handleColor('data');
          return (
            <Handle
              key={i.name}
              id={i.name}
              type="target"
              position={Position.Left}
              style={{
                top: topPx,
                background: color,
                width: 12,
                height: 12,
                border: '2px solid var(--color-card-bg)',
              }}
            />
          );
        })}

        {/* Loop iteration pill — rendered while the loop is actively running */}
        {loopEntry && !loopEntry.finished && (
          <span className="pointer-events-none absolute -bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-blue-500 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">
            {t('loop.iterationPill', { current: loopEntry.current, total: loopEntry.total })}
          </span>
        )}

        {/* Source handles — one per output, anchored to its output footer row.
            Falls back to stacked center until ResizeObserver fires. */}
        {manifest.outputs.map((o, idx) => {
          const offset = outputRowOffsets.get(o.name);
          // Fallback: distribute evenly if offsets not yet measured
          const topPx = offset ?? HEADER_HEIGHT_PX + 8 + idx * 24;
          const isErrorPort = o.type === 'HANDLE' && 'errorPort' in o && (o as { errorPort?: boolean }).errorPort === true;
          const isConnected = connectedSourceHandles.has(o.name);
          const errorHandleOpacity = isConnected ? 1 : 0.4;
          return (
            <Handle
              key={o.name}
              id={o.name}
              type="source"
              position={Position.Right}
              title={isErrorPort ? t('node.errorHandle.tooltip') : undefined}
              style={{
                top: topPx,
                background: isErrorPort ? '#ef4444' : handleColor(o.type === 'HANDLE' ? o.handleType : 'data'),
                opacity: isErrorPort ? errorHandleOpacity : undefined,
                width: 14,
                height: 14,
                border: '2px solid var(--color-card-bg)',
              }}
            />
          );
        })}

        {/* Per-instance source handles for FlowInputTrigger.
            The static manifest declares no outputs; handles are derived from
            data.__inputs (the user-defined input fields of the subflow).
            Dedupe by name and drop empty names so a transiently-bad data shape
            can't render duplicate handle ids. */}
        {componentId === 'generic.flow_input_trigger' &&
          (() => {
            const seen = new Set<string>();
            return ((data as { __inputs?: { name: string }[] }).__inputs ?? [])
              .filter((f) => f.name !== '' && !seen.has(f.name) && seen.add(f.name))
              .map((field, idx) => (
                <Handle
                  key={field.name}
                  id={field.name}
                  type="source"
                  position={Position.Right}
                  style={{
                    top: HEADER_HEIGHT_PX + 8 + idx * 24,
                    background: handleColor('data'),
                    width: 14,
                    height: 14,
                    border: '2px solid var(--color-card-bg)',
                  }}
                />
              ));
          })()}

        {/* Per-instance target handles for FlowReturn.
            The static manifest declares no inputs; handles are derived from
            data.__fields (the user-defined output fields of the subflow).
            Dedupe by name and drop empty names so a transiently-bad data shape
            can't render duplicate handle ids. */}
        {componentId === 'core.flow_return' &&
          (() => {
            const seen = new Set<string>();
            return ((data as { __fields?: { name: string }[] }).__fields ?? [])
              .filter((f) => f.name !== '' && !seen.has(f.name) && seen.add(f.name))
              .map((field, idx) => (
                <Handle
                  key={field.name}
                  id={field.name}
                  type="target"
                  position={Position.Left}
                  style={{
                    top: HEADER_HEIGHT_PX + 8 + idx * 24,
                    background: handleColor('data'),
                    width: 12,
                    height: 12,
                    border: '2px solid var(--color-card-bg)',
                  }}
                />
              ));
          })()}
      </div>

      {/* Output preview modal */}
      {previewOpen && activeFlowRunId && (
        <OutputPreviewModal
          orgId={organizationId}
          flowRunId={activeFlowRunId}
          vertexId={id}
          displayName={manifest.displayName}
          status={status}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </>
  );
});
