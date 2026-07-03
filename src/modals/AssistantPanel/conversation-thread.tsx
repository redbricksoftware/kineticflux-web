import { useRef, useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Wrench, Check, AlertTriangle } from 'lucide-react';
import { useAssistantStore } from '../../stores/assistantStore';
import { useAlertStore } from '../../stores/alertStore';
import { flowQueryKey } from '@/api/flows/useFlow';
import { IconButton } from '@/components/ui';
import { TextBlock } from './blocks/TextBlock';
import { ErrorBlock } from './blocks/ErrorBlock';
import { FormPromptBlock } from './blocks/FormPromptBlock';
import { FormSubmissionBlock } from './blocks/FormSubmissionBlock';
import { ConfirmationBlock } from './blocks/ConfirmationBlock';
import { TriggerSecretRevealBlock } from './blocks/TriggerSecretRevealBlock';
import { ProServiceQuoteSuggestionCard } from '../../components/proServiceQuote/ProServiceQuoteSuggestionCard';
import { ProServiceQuoteSubmitModal } from '../../components/proServiceQuote/ProServiceQuoteSubmitModal';
import { humanizeAssistError } from './humanizeAssistError';
import {
  summarizeToolGroup,
  type SummaryFragment,
  type ToolPairForSummary,
} from './lib/summarizeToolGroup';
import { diffFlowGraphs } from './lib/diffFlowGraphs';
import type { FlowGraphDiff } from './lib/diffFlowGraphs';
import { useAssistUndo } from './hooks/useAssistUndo';
import { AssistMessageRoleENUM, AssistToolNameENUM } from '../../api/assist/types';
import type { AssistMessageBlock, PanelBlock } from '../../api/assist/types';

interface Props {
  orgId: string;
  flowId: string;
}

type ToolCallBlockT = Extract<AssistMessageBlock, { kind: 'tool-call' }>;
type ToolResultBlockT = Extract<AssistMessageBlock, { kind: 'tool-result' }>;
type ToolPair = { call: ToolCallBlockT; result?: ToolResultBlockT };

/** Failure is an envelope-level fact: the tool-result block's `isError` flag. */
function toolResultFailed(resultBlock: { isError?: boolean } | undefined): boolean {
  return resultBlock?.isError === true;
}

/**
 * Extracts a human-readable error message from a tool-result's `result` field
 * for display purposes. Called only when `toolResultFailed` returns true.
 *
 * Covers two wire shapes:
 *   - `{ error: { code: string; message: string } }` — per-tool RBAC gate
 *   - `{ error: string }` — plain string errors
 */
function extractToolResultError(
  result: unknown,
): { code: string | null; message: string } | null {
  if (result === null || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  if (!('error' in r)) return null;
  const err = r['error'];
  if (typeof err === 'string') return { code: null, message: err };
  if (err !== null && typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const code = typeof e['code'] === 'string' ? e['code'] : null;
    // web-16-F4: String(err) on a plain object yields '[object Object]'.
    // Fall back to JSON.stringify so the caller gets something useful, or a
    // generic sentinel if that also fails.
    let message: string;
    if (typeof e['message'] === 'string') {
      message = e['message'];
    } else {
      try {
        message = JSON.stringify(err);
      } catch {
        message = 'Unknown error';
      }
    }
    return { code, message };
  }
  return null;
}

type RenderItem =
  | { kind: 'block'; block: AssistMessageBlock }
  | { kind: 'tool-group'; pairs: ToolPair[] }
  | { kind: 'pro-quote'; reason: string };

// Buckets consecutive tool-call / tool-result blocks into a single tool-group
// so a multi-iteration tool loop renders as one collapsed row instead of N×2.
// SUGGEST_PRO_SERVICE_QUOTE is excluded because its result is a CTA card the
// user must see, not a buried entry.
function groupBlocks(blocks: AssistMessageBlock[]): RenderItem[] {
  const out: RenderItem[] = [];
  let current: ToolPair[] | null = null;
  const proQuoteCallIds = new Set<string>();
  const closeGroup = () => {
    current = null;
  };

  for (const b of blocks) {
    if (b.kind === 'tool-call') {
      if (b.toolName === AssistToolNameENUM.SUGGEST_PRO_SERVICE_QUOTE) {
        closeGroup();
        proQuoteCallIds.add(b.callId);
        continue;
      }
      if (!current) {
        current = [];
        out.push({ kind: 'tool-group', pairs: current });
      }
      current.push({ call: b });
      continue;
    }
    if (b.kind === 'tool-result') {
      if (proQuoteCallIds.has(b.callId)) {
        closeGroup();
        const r = b.result as { reason?: string } | null;
        out.push({ kind: 'pro-quote', reason: String(r?.reason ?? '') });
        continue;
      }
      const slot = current?.find((p) => p.call.callId === b.callId && !p.result);
      if (slot) slot.result = b;
      continue;
    }
    closeGroup();
    out.push({ kind: 'block', block: b });
  }
  return out;
}

export function ConversationThread({ orgId, flowId }: Props) {
  const { t } = useTranslation('assist');
  const messages = useAssistantStore((s) => s.messages);
  const streaming = useAssistantStore((s) => s.streaming);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const undo = useAssistUndo(orgId, flowId);

  const containerRef = useRef<HTMLDivElement>(null);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);

  const lastBlocksLength = messages.at(-1)?.blocks.length ?? 0;

  useEffect(() => {
    if (pinnedToBottom && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, lastBlocksLength, pinnedToBottom, streaming]);

  const onScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setPinnedToBottom(distanceFromBottom < 50);
  };

  const openQuoteModal = useCallback(() => setQuoteModalOpen(true), []);

  // Refetch undo availability when a streaming turn completes so the button
  // appears / disappears promptly after each Assist response.
  const wasStreaming = useRef(false);
  useEffect(() => {
    if (wasStreaming.current && !streaming) {
      void queryClient.invalidateQueries({ queryKey: ['assist-undo', orgId, flowId] });
      // #6: an assist turn may have mutated the flow graph server-side (the tools
      // write a new draft version). Invalidate the flow query so the canvas
      // refetches and the flow-load effect re-renders the new nodes/edges —
      // otherwise the canvas stays on the pre-turn graph until a manual page
      // reload. react-query structural sharing makes this a no-op render when the
      // turn didn't actually change the graph.
      void queryClient.invalidateQueries({ queryKey: flowQueryKey(orgId, flowId) });
    }
    wasStreaming.current = Boolean(streaming);
  }, [streaming, queryClient, orgId, flowId]);

  // Show "Thinking…" while a turn is in flight unless a form is awaiting user
  // input — then the user, not the model, is the one expected to act.
  const showThinking = Boolean(streaming && !streaming.pendingFormCallId);

  return (
    <>
      <div ref={containerRef} onScroll={onScroll} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((m) => {
          const isUser = m.role === AssistMessageRoleENUM.USER;
          const items = groupBlocks(m.blocks);

          // Identify the last tool-group index so we only attach the undo
          // handle to that single group (not all groups in the message).
          const undoForMsg = undo.available && undo.messageId === m.id ? undo : undefined;
          const toolGroupIdxs = items
            .map((it, i) => (it.kind === 'tool-group' ? i : -1))
            .filter((i) => i >= 0);
          const lastToolGroupIdx = toolGroupIdxs.length
            ? toolGroupIdxs[toolGroupIdxs.length - 1]
            : -1;

          return (
            <div
              key={m.id}
              data-role={m.role}
              className={isUser ? 'flex flex-col items-end' : 'flex flex-col items-start'}
            >
              <div
                className={
                  isUser
                    ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-fg shadow-sm'
                    : 'max-w-[95%] text-sm text-fg'
                }
              >
                {items.map((it, i) =>
                  renderItem(
                    it,
                    m.id,
                    orgId,
                    flowId,
                    i,
                    openQuoteModal,
                    t,
                    i === lastToolGroupIdx ? undoForMsg : undefined,
                  ),
                )}
              </div>
            </div>
          );
        })}
        {showThinking && (
          <div
            data-testid="assist-thinking"
            className="flex items-center gap-2 px-1 py-1 text-xs text-muted-fg"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            <span>{t('panel.thread.thinking')}</span>
          </div>
        )}
      </div>
      <ProServiceQuoteSubmitModal
        open={quoteModalOpen}
        orgId={orgId}
        flowId={flowId}
        onClose={() => setQuoteModalOpen(false)}
        onSubmitted={(qid) => {
          setQuoteModalOpen(false);
          navigate(`/quotes/${qid}`);
        }}
      />
    </>
  );
}

function renderItem(
  it: RenderItem,
  messageId: string,
  orgId: string,
  flowId: string,
  idx: number,
  onRequestQuote: () => void,
  t: ReturnType<typeof useTranslation>['t'],
  undo?: ReturnType<typeof useAssistUndo>,
) {
  if (it.kind === 'tool-group') {
    return <ToolGroup key={idx} pairs={it.pairs} t={t} undo={undo} />;
  }
  if (it.kind === 'pro-quote') {
    return (
      <ProServiceQuoteSuggestionCard key={idx} reason={it.reason} onRequest={onRequestQuote} />
    );
  }
  // Cast to PanelBlock to handle the live-only `trigger-secret` variant (which
  // carries the plaintext signing secret and is never persisted by the server).
  const b = it.block as PanelBlock;
  switch (b.kind) {
    case 'text':
      return <TextBlock key={idx} text={b.text} />;
    case 'form-prompt':
      return (
        <FormPromptBlock
          key={idx}
          messageId={messageId}
          callId={b.callId}
          form={b.form}
          orgId={orgId}
          flowId={flowId}
        />
      );
    case 'confirmation-required':
      return (
        <ConfirmationBlock
          key={idx}
          callId={b.callId}
          toolName={b.toolName}
          summary={b.summary}
          orgId={orgId}
          flowId={flowId}
        />
      );
    case 'form-submission':
      return <FormSubmissionBlock key={idx} values={b.values} />;
    case 'error':
      return <ErrorBlock key={idx} code={b.code} message={b.message} />;
    case 'trigger-secret':
      // Live-only: plaintext delivered via SSE, never persisted by web.
      return (
        <TriggerSecretRevealBlock
          key={idx}
          componentId={b.componentId}
          signingSecret={b.signingSecret}
        />
      );
    case 'trigger-secret-delivered':
      // Persisted marker (no plaintext): renders the muted "shown once" note.
      return <TriggerSecretRevealBlock key={idx} componentId={b.componentId} />;
  }
  return null;
}

// Translates + joins summary fragments into the collapsed tool-group label.
// Lower-case clause strings are authored in i18n; the first letter is upper-cased here.
function renderToolSummary(
  fragments: SummaryFragment[],
  t: ReturnType<typeof useTranslation>['t'],
): string {
  const parts = fragments.map((f) =>
    t(`panel.thread.summary.${f.key}`, { count: f.count, ...(f.vars ?? {}) }),
  );
  const joined = parts.join(' · ');
  return joined.length > 0 ? joined.charAt(0).toUpperCase() + joined.slice(1) : joined;
}

export function ToolGroup({
  pairs,
  t,
  undo,
}: {
  pairs: ToolPair[];
  t: ReturnType<typeof useTranslation>['t'];
  undo?: ReturnType<typeof useAssistUndo>;
}) {
  // Auto-expand the group when any pair has a failed result so the user sees
  // the reason without having to click to open the disclosure.
  const hasError = pairs.some((p) => toolResultFailed(p.result));

  const summaryPairs: ToolPairForSummary[] = pairs.map((p) => ({
    toolName: p.call.toolName,
    hasResult: Boolean(p.result),
    isFailed: toolResultFailed(p.result),
    result: p.result?.result,
  }));
  const summaryFragments = summarizeToolGroup(summaryPairs);

  // Compute the structural diff once — only when undo is available and both
  // graphs are present.
  const diff: FlowGraphDiff | null =
    undo?.available && undo.preGraph && undo.currentGraph
      ? diffFlowGraphs(undo.preGraph, undo.currentGraph)
      : null;

  const undoChangeCount = diff
    ? diff.nodesAdded.length +
      diff.nodesRemoved.length +
      diff.nodesChanged.length +
      diff.edgesAdded.length +
      diff.edgesRemoved.length
    : 0;

  const handleUndoClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void undo!
      .performUndo()
      .then(() => {
        useAlertStore.getState().push({
          variant: 'success',
          title: t('panel.thread.undo.success', { count: undoChangeCount }),
        });
      })
      .catch((err: unknown) => {
        const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
        useAlertStore.getState().push({
          variant: 'error',
          title:
            code === 'undo_conflict' || code === 'no_undo'
              ? t('panel.thread.undo.conflict')
              : t('panel.thread.undo.error'),
        });
      });
  };

  return (
    <details
      data-testid="assist-tool-group"
      open={hasError || undefined}
      className="group my-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-muted-fg"
    >
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium">
        <ChevronRight
          size={12}
          aria-hidden="true"
          className="transition-transform group-open:rotate-90"
        />
        <Wrench size={12} aria-hidden="true" />
        <span>
          {summaryFragments.length > 0
            ? renderToolSummary(summaryFragments, t)
            : t('panel.thread.toolGroup', { count: pairs.length })}
        </span>
        {undo?.available && (
          <IconButton
            data-testid="assist-undo-button"
            className="ml-auto rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
            title={t('panel.thread.undo.tooltip')}
            disabled={undo.isUndoing}
            onClick={handleUndoClick}
          >
            {undo.isUndoing ? t('panel.thread.undo.busy') : t('panel.thread.undo.button')}
          </IconButton>
        )}
      </summary>
      {diff !== null && (
        <div data-testid="assist-undo-diff" className="mt-1 space-y-0.5 border-t border-border/50 pt-1">
          <p className="font-semibold text-[10px] text-muted-fg">{t('panel.thread.diff.heading')}</p>
          <ul className="space-y-0.5 text-[10px] text-muted-fg">
            {diff.nodesAdded.length > 0 && (
              <li>{t('panel.thread.diff.nodesAdded', { count: diff.nodesAdded.length })}</li>
            )}
            {diff.nodesRemoved.length > 0 && (
              <li>{t('panel.thread.diff.nodesRemoved', { count: diff.nodesRemoved.length })}</li>
            )}
            {diff.nodesChanged.length > 0 && (
              <>
                <li>{t('panel.thread.diff.nodesChanged', { count: diff.nodesChanged.length })}</li>
                {diff.nodesChanged.map((nc) =>
                  nc.fieldChanges.map((fc) => (
                    <li key={`${nc.id}-${fc.field}`} className="pl-3">
                      {t('panel.thread.diff.fieldChange', {
                        field: fc.field,
                        old: String(fc.old ?? ''),
                        new: String(fc.new ?? ''),
                      })}
                    </li>
                  )),
                )}
              </>
            )}
            {diff.edgesAdded.length > 0 && (
              <>
                <li>{t('panel.thread.diff.edgesAdded', { count: diff.edgesAdded.length })}</li>
                {diff.edgesAdded.map((e) => (
                  <li key={e.id} className="pl-3">
                    {t('panel.thread.diff.edge', { source: e.sourceLabel, target: e.targetLabel })}
                  </li>
                ))}
              </>
            )}
            {diff.edgesRemoved.length > 0 && (
              <>
                <li>{t('panel.thread.diff.edgesRemoved', { count: diff.edgesRemoved.length })}</li>
                {diff.edgesRemoved.map((e) => (
                  <li key={e.id} className="pl-3">
                    {t('panel.thread.diff.edge', { source: e.sourceLabel, target: e.targetLabel })}
                  </li>
                ))}
              </>
            )}
          </ul>
        </div>
      )}
      <ul className="mt-1 space-y-0.5">
        {pairs.map((p) => {
          const isFailed = toolResultFailed(p.result);
          const toolError = isFailed && p.result ? extractToolResultError(p.result.result) : null;
          const errorMessage = isFailed
            ? (toolError?.code ? humanizeAssistError(toolError.code, t) : (toolError?.message ?? t('error.generic', { code: 'tool_error' })))
            : null;

          return (
            <li
              key={p.call.callId}
              className="pl-4"
              data-testid="assist-tool-pair"
            >
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] text-fg">{p.call.toolName}</span>
                {p.result ? (
                  isFailed ? (
                    <AlertTriangle
                      size={11}
                      aria-hidden="true"
                      className="text-destructive"
                      data-testid="assist-tool-error-icon"
                    />
                  ) : (
                    <Check size={11} aria-hidden="true" className="text-green-600" />
                  )
                ) : (
                  <span className="relative ml-0.5 flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" />
                  </span>
                )}
              </div>
              {isFailed && errorMessage && (
                <p
                  className="mt-0.5 text-[10px] text-destructive"
                  data-testid="assist-tool-error-message"
                >
                  {errorMessage}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
