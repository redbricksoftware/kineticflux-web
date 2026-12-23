import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useFlow } from '@/api/flows/useFlow';
import { useVertexOutput } from '@/api/runs/useVertexOutput';
import { CANVAS_TERMINAL_RUN_STATUSES } from '@/lib/runStatus';
import { useTranslatedManifest } from '@/hooks/useTranslatedManifests';
import { redactRunPayload, redactRunText } from '@/pages/RunInspectPage/redactRunOutput';
import { JsonTree } from '@/pages/FlowsCanvasPage/runs/JsonTree';
import { useAssistantStore } from '@/stores/assistantStore';
import { IconButton, SecondaryButton } from '@/components/ui';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowVersionDetailDTO } from '@kineticflux/shared-dto/runs/flowVersion.entity';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { usePipelineRunContext } from './PipelineRunContext';

interface Props {
  orgId: string;
  flowId: string;
  vertexId: string;
  onClose: () => void;
}

type Tab = 'input' | 'output' | 'error';

function resolveGraph(
  flow: { draftVersion?: unknown; publishedVersion?: unknown } | undefined,
  snapshot: FlowGraph | null,
): FlowGraph | null {
  if (snapshot) return snapshot;
  if (!flow) return null;
  const draft = flow.draftVersion as FlowVersionDetailDTO | null | undefined;
  const published = flow.publishedVersion as FlowVersionDetailDTO | null | undefined;
  if (draft?.data) return draft.data;
  if (published?.data) return published.data;
  return null;
}

/**
 * Slide-over drawer for per-vertex inspection. Tabs: Input | Output | Error.
 * - Input shows the node's authored data (manifest inputs as JSON).
 * - Output is fetched on-demand from the run-results endpoint.
 * - Error is hidden unless the vertex's status is failed / failed-handled.
 *
 * On failure, the footer exposes "Ask Assist to fix" which writes a
 * templated, contextual message to assistantStore.composerDraft. The
 * Composer is responsible for focusing on a 0 → >0 draft transition
 * (see web/src/modals/AssistantPanel/composer.tsx).
 */
export function VertexInspectorDrawer({ orgId, flowId, vertexId, onClose }: Props) {
  const { t } = useTranslation('assist');
  const { data: flow } = useFlow(orgId, flowId);
  const latestFlowSnapshot = useAssistantStore((s) => s.latestFlowSnapshot);
  const setComposerDraft = useAssistantStore((s) => s.setComposerDraft);
  const setComposerAutoSend = useAssistantStore((s) => s.setComposerAutoSend);
  const { testRunId, runStatus, vertexStatus, vertexError, vertexDurationMs } = usePipelineRunContext();
  // web-16-F3: removed the `void accessToken` subscription that served no
  // purpose. useVertexOutput's query key does not include the token, and the
  // axios client reads the live token on each request independently — no
  // store subscription is needed to trigger a refetch on token rotation.

  const status = vertexStatus.get(vertexId);
  const isFailed = status === 'failed' || status === 'failed-handled';
  const isBuilt = status === 'built';
  // svc has the outputs only once the run is over.
  const hasOutput = isBuilt && CANVAS_TERMINAL_RUN_STATUSES.has(runStatus);
  // `userTab` is null until the user clicks a tab — until then we derive
  // the active tab from props (errors auto-surface). This avoids a
  // setState-in-effect to "switch to error tab on failure".
  const [userTab, setUserTab] = useState<Tab | null>(null);
  const tab: Tab = userTab ?? (isFailed ? 'error' : 'input');

  const { node, manifestId } = useMemo(() => {
    const graph = resolveGraph(flow as { draftVersion?: unknown; publishedVersion?: unknown } | undefined, latestFlowSnapshot);
    const n = graph?.nodes?.find((x) => x.id === vertexId);
    return {
      node: n,
      manifestId: n ? (n.data as ComponentNodeData).componentId : null,
    };
  }, [flow, latestFlowSnapshot, vertexId]);

  const manifest = useTranslatedManifest(manifestId ?? '');
  const vertexName = manifest?.displayName ?? vertexId;

  // Authored inputs = the node's data minus the componentId metadata
  const inputJson = useMemo(() => {
    if (!node) return null;
    const data = node.data as Record<string, unknown>;
    const { componentId: _ignored, ...rest } = data;
    void _ignored;
    return rest;
  }, [node]);

  const outputQ = useVertexOutput({
    orgId,
    flowRunId: testRunId,
    vertexId,
    status,
    enabled: hasOutput && tab === 'output' && Boolean(testRunId),
  });

  const error = vertexError.get(vertexId);
  const durationMs = vertexDurationMs.get(vertexId);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onAskAssist = () => {
    // The draft goes to a model vendor and into the stored conversation.
    const errorMessage = redactRunText(error?.message ?? '');
    const template = t('pipeline.askAssist.template', {
      vertexName,
      errorMessage,
      inputJson: redactRunText(JSON.stringify(redactRunPayload(inputJson ?? {}), null, 2)),
    });
    setComposerDraft(template);
  };

  const onFixAutonomously = () => {
    setComposerDraft(t('pipeline.autonomousFix.template', { vertexName }));
    setComposerAutoSend(true);
  };

  const hasNoRun = !testRunId;

  return (
    <aside
      data-testid="vertex-inspector-drawer"
      className="absolute inset-y-0 right-0 z-10 flex w-[max(360px,50%)] flex-col border-l border-border bg-card-bg shadow-lg"
    >
      <header className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="truncate text-sm font-semibold">{vertexName}</h2>
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('pipeline.drawer.close')}
          className="rounded p-1 text-muted-fg hover:bg-muted"
        >
          <X size={14} />
        </IconButton>
      </header>

      {hasNoRun ? (
        <div className="flex-1 p-4 text-sm italic text-muted-fg">{t('pipeline.empty.runFirst')}</div>
      ) : (
        <>
          <nav role="tablist" className="flex border-b border-border bg-muted/40 text-xs">
            <TabButton tab="input" active={tab} onSelect={setUserTab} label={t('pipeline.drawer.tabInput')} />
            <TabButton tab="output" active={tab} onSelect={setUserTab} label={t('pipeline.drawer.tabOutput')} />
            {isFailed && (
              <TabButton tab="error" active={tab} onSelect={setUserTab} label={t('pipeline.drawer.tabError')} />
            )}
          </nav>

          <div className="flex-1 overflow-y-auto p-3">
            {tab === 'input' && (inputJson != null ? <JsonTree value={inputJson} rootLabel="input" /> : null)}

            {tab === 'output' && (
              hasOutput ? (
                outputQ.isLoading ? (
                  <div className="text-xs italic text-muted-fg">{t('pipeline.drawer.loading')}</div>
                ) : outputQ.isError ? (
                  <div role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {t('pipeline.drawer.outputFailed')}
                  </div>
                ) : (
                  outputQ.data && <JsonTree value={outputQ.data.output} rootLabel="output" />
                )
              ) : (
                <div className="text-xs italic text-muted-fg">{t('pipeline.drawer.outputNotReady')}</div>
              )
            )}

            {tab === 'error' && error && (
              <div className="space-y-1 rounded bg-red-50 p-2 font-mono text-[11px] text-red-900 dark:bg-red-950/40 dark:text-red-200">
                <div className="font-semibold">{error.errorType}</div>
                <div>{redactRunText(error.message)}</div>
                {error.userMessage && error.userMessage !== error.message && (
                  <div className="font-sans">{redactRunText(error.userMessage)}</div>
                )}
              </div>
            )}
          </div>

          <footer className="flex items-center justify-between border-t border-border bg-muted/40 px-3 py-2 text-xs text-muted-fg">
            <span>
              {durationMs != null
                ? t('pipeline.drawer.duration', { ms: durationMs })
                : t('pipeline.drawer.durationUnknown')}
            </span>
            {isFailed && (
              <div className="flex gap-2 pointer-events-auto">
                <SecondaryButton
                  type="button"
                  data-testid="ask-assist-to-fix"
                  onClick={onAskAssist}
                  className="rounded-md border border-border bg-card-bg px-2 py-1 text-xs hover:bg-muted"
                >
                  {t('pipeline.drawer.askAssist')}
                </SecondaryButton>
                <SecondaryButton
                  type="button"
                  data-testid="fix-autonomously"
                  onClick={onFixAutonomously}
                  className="rounded-md border border-border bg-card-bg px-2 py-1 text-xs hover:bg-muted"
                >
                  {t('pipeline.drawer.fixAutonomously')}
                </SecondaryButton>
              </div>
            )}
          </footer>
        </>
      )}
    </aside>
  );
}

function TabButton({
  tab,
  active,
  onSelect,
  label,
}: {
  tab: Tab;
  active: Tab;
  onSelect: (t: Tab) => void;
  label: string;
}) {
  const isActive = tab === active;
  return (
    // eslint-disable-next-line no-restricted-syntax -- native ARIA tabs pattern (role="tab" + aria-selected); no Catalyst intent equivalent
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      onClick={() => onSelect(tab)}
      className={[
        'px-3 py-1.5',
        isActive ? 'border-b-2 border-primary font-medium text-fg' : 'text-muted-fg hover:text-fg',
      ].join(' ')}
    >
      {label}
    </button>
  );
}
