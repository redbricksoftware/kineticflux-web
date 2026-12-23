import { holdsWrittenCredential } from '@kineticflux/shared-dto/templates/writtenCredential';
import { redactRunPayload } from '@/lib/redactRunOutput';
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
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
import { WarningBlock } from './blocks/WarningBlock';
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
import { laterResults } from './lib/laterResults';
import { answeredCalls } from './lib/answeredCalls';
import { undoRefusalOf, useAssistUndo } from './hooks/useAssistUndo';
import { AssistMessageRoleENUM, AssistToolNameENUM } from '../../api/assist/types';
import type { PanelBlock } from '../../api/assist/types';

interface Props {
  orgId: string;
  flowId: string;
}

type ToolCallBlockT = Extract<PanelBlock, { kind: 'tool-call' }>;
type ToolResultBlockT = Extract<PanelBlock, { kind: 'tool-result' }>;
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
  | { kind: 'block'; block: PanelBlock }
  | { kind: 'tool-group'; pairs: ToolPair[] }
  // `reason`/`code`/`message` are null when the wire payload didn't carry a
  // usable string; renderItem substitutes a translated fallback (it holds `t`,
  // groupBlocks is pure).
  | { kind: 'pro-quote'; reason: string | null }
  | { kind: 'pro-quote-error'; code: string | null; message: string | null };

/** Reads `result.reason` only when it is genuinely a string (never `String(obj)`). */
function readProQuoteReason(result: unknown): string | null {
  if (result === null || typeof result !== 'object') return null;
  const reason = (result as { reason?: unknown }).reason;
  return typeof reason === 'string' ? reason : null;
}

// Buckets consecutive tool-call / tool-result blocks into a single tool-group
// so a multi-iteration tool loop renders as one collapsed row instead of N×2.
// SUGGEST_PRO_SERVICE_QUOTE is excluded because its result is a CTA card the
// user must see, not a buried entry.
function groupBlocks(blocks: PanelBlock[], later: ReturnType<typeof laterResults>): RenderItem[] {
  const out: RenderItem[] = [];
  let current: ToolPair[] | null = null;
  const proQuoteCallIds = new Set<string>();
  // A tool-result can arrive AFTER its group was closed: svc emits every
  // parallel tool-call before any result, so a batch containing
  // SUGGEST_PRO_SERVICE_QUOTE (or any group-closing block) strands the other
  // calls' results. Matching only against the open group dropped them, leaving
  // the call pulsing "pending" forever. Index every slot by callId so a late
  // result still lands on its call — the group it belongs to stays put.
  const slotsByCallId = new Map<string, ToolPair[]>();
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
      const pair: ToolPair = { call: b, result: later.get(b) };
      current.push(pair);
      const slots = slotsByCallId.get(b.callId);
      if (slots) slots.push(pair);
      else slotsByCallId.set(b.callId, [pair]);
      continue;
    }
    if (b.kind === 'tool-result') {
      if (proQuoteCallIds.has(b.callId)) {
        closeGroup();
        // A failed dispatch (RBAC denial, inputSchema rejection) must surface as
        // an error, not as a suggestion card with an empty body.
        if (toolResultFailed(b)) {
          const err = extractToolResultError(b.result);
          out.push({
            kind: 'pro-quote-error',
            code: err?.code ?? null,
            message: err?.message ?? null,
          });
          continue;
        }
        out.push({ kind: 'pro-quote', reason: readProQuoteReason(b.result) });
        continue;
      }
      const slot = slotsByCallId.get(b.callId)?.find((p) => !p.result);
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

  // Group once per store update rather than on every render, and record which
  // tool-group is last in each message — the undo handle attaches only there,
  // never to earlier groups in the same message.
  const renderMessages = useMemo(
    () => {
      const later = laterResults(messages);
      return messages.map((m) => {
        const items = groupBlocks(m.blocks, later);
        let lastToolGroupIdx = -1;
        items.forEach((it, i) => {
          if (it.kind === 'tool-group') lastToolGroupIdx = i;
        });
        return { message: m, items, lastToolGroupIdx };
      });
    },
    [messages],
  );
  const answered = useMemo(() => answeredCalls(messages), [messages]);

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
        {renderMessages.map(({ message: m, items, lastToolGroupIdx }) => {
          const isUser = m.role === AssistMessageRoleENUM.USER;
          const undoForMsg = undo.available && undo.messageId === m.id ? undo : undefined;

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
                  renderItem({
                    item: it,
                    messageId: m.id,
                    orgId,
                    flowId,
                    answered,
                    idx: i,
                    onRequestQuote: openQuoteModal,
                    t,
                    undo: i === lastToolGroupIdx ? undoForMsg : undefined,
                  }),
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

// Named props rather than a positional list: messageId / orgId / flowId are
// three adjacent strings, and a transposition there is invisible at the call
// site and silent at runtime.
interface RenderItemArgs {
  item: RenderItem;
  messageId: string;
  orgId: string;
  flowId: string;
  answered: ReadonlySet<string>;
  idx: number;
  onRequestQuote: () => void;
  t: ReturnType<typeof useTranslation>['t'];
  undo?: ReturnType<typeof useAssistUndo>;
}

function renderItem({
  item: it,
  messageId,
  orgId,
  flowId,
  answered,
  idx,
  onRequestQuote,
  t,
  undo,
}: RenderItemArgs) {
  if (it.kind === 'tool-group') {
    return <ToolGroup key={idx} pairs={it.pairs} t={t} undo={undo} />;
  }
  if (it.kind === 'pro-quote') {
    return (
      <ProServiceQuoteSuggestionCard
        key={idx}
        reason={it.reason ?? t('panel.thread.proQuote.reasonFallback')}
        onRequest={onRequestQuote}
      />
    );
  }
  if (it.kind === 'pro-quote-error') {
    return (
      <ErrorBlock
        key={idx}
        code={it.code ?? 'tool_error'}
        message={it.message ?? t('panel.thread.proQuote.errorFallback')}
      />
    );
  }
  const b = it.block;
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
          answered={answered.has(b.callId)}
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
          answered={answered.has(b.callId)}
        />
      );
    case 'form-submission':
      return <FormSubmissionBlock key={idx} values={b.values} />;
    case 'error':
      return <ErrorBlock key={idx} code={b.code} message={b.message} />;
    case 'warning':
      // Non-fatal advisory streamed mid-turn; live-only, never persisted.
      return <WarningBlock key={idx} code={b.code} message={b.message} />;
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
    case 'tool-call':
    case 'tool-result':
      // Grouped into tool-group RenderItems by groupBlocks and never reach here
      // as bare `{ kind: 'block' }` items — named explicitly so the exhaustiveness
      // check below covers the full PanelBlock union rather than hiding them.
      return null;
    default: {
      // Exhaustiveness guard: a NEW PanelBlock.kind makes this assignment a
      // compile error (TS2322), forcing a render arm to be added. It stays
      // non-throwing at runtime because this is an SSE-fed render path — a
      // malformed/unknown block must render nothing, not crash the whole panel.
      const _exhaustive: never = b;
      void _exhaustive;
      return null;
    }
  }
}

/** Longest config value rendered inline in a diff row before it is elided. */
const DIFF_VALUE_MAX_LEN = 80;

/**
 * Renders one side of a config field change. `diffFlowGraphs` types field
 * values as `unknown`, so an object or array reaches `String()` and prints
 * '[object Object]' — the same class as the web-16-F4 fix in
 * `extractToolResultError`. JSON-encode those instead, and cap the length so a
 * single large value can't blow the diff row out of the panel.
 */
function formatDiffValue(field: string, v: unknown): string {
  if (holdsWrittenCredential(field, v)) return '••••••••';
  if (v === null || v === undefined) return '';
  let s: string;
  if (typeof v === 'string') {
    s = v;
  } else if (typeof v === 'object') {
    try {
      s = JSON.stringify(redactRunPayload(v)) ?? String(v);
    } catch {
      // Circular or otherwise non-encodable — better a lossy label than a crash.
      s = String(v);
    }
  } else {
    s = String(v);
  }
  return s.length > DIFF_VALUE_MAX_LEN ? `${s.slice(0, DIFF_VALUE_MAX_LEN)}…` : s;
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

  const summaryFragments = useMemo(() => {
    const summaryPairs: ToolPairForSummary[] = pairs.map((p) => ({
      toolName: p.call.toolName,
      hasResult: Boolean(p.result),
      isFailed: toolResultFailed(p.result),
      result: p.result?.result,
    }));
    return summarizeToolGroup(summaryPairs);
  }, [pairs]);

  // Compute the structural diff once — only when undo is available and both
  // graphs are present. Read off `undo` first: the React Compiler only accepts
  // plain identifiers as manual deps, not optional-chained member reads.
  const undoAvailable = undo?.available ?? false;
  const undoPreGraph = undo?.preGraph;
  const undoCurrentGraph = undo?.currentGraph;
  const diff: FlowGraphDiff | null = useMemo(
    () =>
      undoAvailable && undoPreGraph && undoCurrentGraph
        ? diffFlowGraphs(undoPreGraph, undoCurrentGraph)
        : null,
    [undoAvailable, undoPreGraph, undoCurrentGraph],
  );

  const undoChangeCount = diff
    ? diff.nodesAdded.length +
      diff.nodesRemoved.length +
      diff.nodesChanged.length +
      diff.edgesAdded.length +
      diff.edgesRemoved.length
    : 0;

  // The second of two fast clicks comes before the button is rendered as disabled.
  const undoSent = useRef(false);
  const handleUndoClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (undoSent.current) return;
    undoSent.current = true;
    void undo!
      .performUndo()
      .then(() => {
        useAlertStore.getState().push({
          variant: 'success',
          title: t('panel.thread.undo.success', { count: undoChangeCount }),
        });
      })
      .catch((err: unknown) => {
        const code = undoRefusalOf(err);
        useAlertStore.getState().push({
          variant: 'error',
          title:
            code === 'undo_conflict' || code === 'no_undo'
              ? t('panel.thread.undo.conflict')
              : code === 'turn_in_progress'
                ? t('panel.thread.undo.stillWorking')
                : t('panel.thread.undo.error'),
        });
      })
      .finally(() => {
        undoSent.current = false;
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
            aria-busy={undo.isUndoing}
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
                        old: formatDiffValue(fc.field, fc.old),
                        new: formatDiffValue(fc.field, fc.new),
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
          // Humanizing a code discards the server's message, and an UNMAPPED
          // code humanizes to "Assistant error: <code>" — which would leave the
          // only real diagnostic invisible. Keep it as a secondary
          // `code: message` line, the same shape ErrorBlock uses in this panel.
          const errorDetail =
            toolError?.code && toolError.message ? `${toolError.code}: ${toolError.message}` : null;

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
                <>
                  <p
                    className="mt-0.5 text-[10px] text-destructive"
                    data-testid="assist-tool-error-message"
                  >
                    {errorMessage}
                  </p>
                  {errorDetail && (
                    <p
                      className="text-[10px] text-destructive/80"
                      data-testid="assist-tool-error-detail"
                    >
                      {errorDetail}
                    </p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
