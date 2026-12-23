import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Send, Square } from 'lucide-react';
import { fetchOrgConversationById } from '@/api/orgAssist';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useOrgAssistStream } from './useOrgAssistStream';
import { TextBlock } from '@/modals/AssistantPanel/blocks/TextBlock';
import { ConfirmationDetail } from '@/modals/AssistantPanel/blocks/ConfirmationDetail';
import { ErrorBlock } from '@/modals/AssistantPanel/blocks/ErrorBlock';
import { WarningBlock } from '@/modals/AssistantPanel/blocks/WarningBlock';
import { FormSubmissionBlock } from '@/modals/AssistantPanel/blocks/FormSubmissionBlock';
import { ToolGroup } from '@/modals/AssistantPanel/conversation-thread';
import { Input, Textarea, PrimaryButton, DeleteButton, SaveButton, CancelButton, SecondaryButton, Banner, Select, UnsavedWork } from '@/components/ui';
import { useAutosizeTextarea } from '@/hooks/useAutosizeTextarea';
import { useAlertStore } from '@/stores/alertStore';
import { httpStatusOf } from '@/lib/httpError';
import type {
  PanelBlock,
  AssistFormSubmissionValues,
  AssistConfirmationSubmission,
  AssistFormDescriptor,
} from '@/api/assist/types';
import { AssistMessageRoleENUM } from '@/api/assist/types';
import { AssistToolNameENUM } from '@/api/assist/types';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { FlowsCard } from './cards/FlowsCard';
import { RunsCard } from './cards/RunsCard';
import { StartBuildCard } from './cards/StartBuildCard';
import { isListFlowsResult, isListRunsResult, isStartFlowBuildResult } from './cards/cardTypes';
import { HistoryPane } from './HistoryPane';
import { laterResults, type ToolCallBlock as ToolCallBlockT, type ToolResultBlock as ToolResultBlockT } from '@/modals/AssistantPanel/lib/laterResults';
import { answeredCalls } from '@/modals/AssistantPanel/lib/answeredCalls';

// ---------------------------------------------------------------------------
// Tool-result rendering — DU11 card renderers
// ---------------------------------------------------------------------------
function renderToolResult(toolName: string, result: unknown): React.ReactNode {
  switch (toolName) {
    case AssistToolNameENUM.LIST_FLOWS:
      if (isListFlowsResult(result)) return <FlowsCard result={result} />;
      return null;
    case AssistToolNameENUM.LIST_RUNS_ACROSS_FLOWS:
      if (isListRunsResult(result)) return <RunsCard result={result} />;
      return null;
    case AssistToolNameENUM.START_FLOW_BUILD:
      if (isStartFlowBuildResult(result)) return <StartBuildCard result={result} />;
      return null;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Inline form-prompt block scoped to the org stream
// ---------------------------------------------------------------------------

interface OrgFormPromptBlockProps {
  callId: string;
  form: AssistFormDescriptor;
  orgId: string;
  answered: boolean;
  submitForm: (
    callId: string,
    values: AssistFormSubmissionValues | AssistConfirmationSubmission,
  ) => Promise<void>;
}

/**
 * Renders a form requested by the assistant via the `request_user_input` tool,
 * scoped to the ORG surface.
 *
 * SECURITY INVARIANT — the same one the flow-panel sibling documents ("secret
 * fields NEVER traverse the LLM"), enforced here by REFUSAL rather than by
 * storage. The sibling upholds it by POSTing each secret to
 * `/assist/secrets/from-form` and submitting only the returned
 * `{ variableName }` reference. That endpoint is FLOW-scoped
 * (`/organizations/:orgId/flows/:flowId/assist/secrets/from-form`) at every
 * layer — a `ParseUUIDPipe`'d `:flowId` route param, a conversation lookup
 * that filters on that `flowId`, and `SecretRefsService.createFromForm(orgId,
 * flowId, …)` — while ORG conversations carry a NULL `flowId` by design. So
 * this surface has no way to mint a reference, and the only way to honor the
 * invariant is to never capture the value in the first place:
 *
 *   - a secret-kind field renders NO value-bearing control, so nothing can be
 *     typed, held in component state, or read at submit time;
 *   - a banner says why and points at the surfaces that CAN take a credential;
 *   - the payload builder skips secret fields unconditionally, before the
 *     required check, so a required secret cannot wedge the form either (the
 *     composer is disabled while a form prompt is pending, so an unsubmittable
 *     form would trap the conversation).
 *
 * This is latent today — `request_user_input` is `surfaces: ['flow']`, so no
 * org turn can emit a form-prompt at all — but the block is reachable the
 * moment that changes. Wiring the real mechanism needs an svc-side org-scoped
 * intake endpoint (and a nullable-flowId path through `createFromForm`); when
 * that lands, restore the sibling's `messageId` prop, which the endpoint needs
 * to locate the form-prompt block it is minting against.
 */
function OrgFormPromptBlock({ callId, form, orgId, answered, submitForm }: OrgFormPromptBlockProps) {
  const { t } = useTranslation(['org-assist', 'assist']);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: connectorInstances } = useConnectorInstances(orgId);

  const hasSecretField = form.fields.some((f) => f.kind === 'secret');

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload: AssistFormSubmissionValues = {};
      for (const f of form.fields) {
        // See the SECURITY INVARIANT above: a secret never reaches the LLM
        // context or the persisted transcript from this surface. Skipped ahead
        // of the required check so a required secret doesn't block the rest.
        if (f.kind === 'secret') continue;
        const raw = values[f.name];
        if (!raw && f.required) {
          throw new Error(t('assist:panel.form.fieldRequired', { label: f.label }));
        }
        if (raw !== undefined) payload[f.name] = raw;
      }
      await submitForm(callId, payload);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (answered) {
    return (
      <div className="my-2 rounded-lg border border-border bg-card-bg p-3 shadow-sm">
        {form.title && <div className="mb-1 text-sm font-semibold text-fg">{form.title}</div>}
        {form.description && <div className="mb-2 text-xs text-muted-fg">{form.description}</div>}
        <div className="text-xs text-muted-fg">{t('assist:panel.answered')}</div>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="my-2 rounded-lg border border-border bg-card-bg p-3 shadow-sm"
    >
      <UnsavedWork active={Object.values(values).some(Boolean)} />
      {form.title && <div className="mb-1 text-sm font-semibold text-fg">{form.title}</div>}
      {form.description && (
        <div className="mb-2 text-xs text-muted-fg">{form.description}</div>
      )}
      {hasSecretField && (
        <Banner intent="warning" className="mb-2" data-testid="org-assist-form-secret-refused">
          {t('org-assist:form.secretRefused.banner')}
        </Banner>
      )}
      <div className="space-y-2.5">
        {form.fields.map((f) =>
          f.kind === 'secret' ? (
            // Rendered as a plain <div>, not a <label>: there is deliberately
            // no control to associate with, and a dangling label would suggest
            // one exists.
            <div key={f.name} className="text-sm">
              <span className="font-medium text-fg">{f.label}</span>
              {f.description && (
                <span className="mt-0.5 block text-[11px] text-muted-fg">{f.description}</span>
              )}
              <p className="mt-1 rounded border border-dashed border-border px-2 py-1 text-[11px] text-muted-fg">
                {t('org-assist:form.secretRefused.field')}
              </p>
            </div>
          ) : (
            <label key={f.name} className="block text-sm">
              <span className="font-medium text-fg">
                {f.label}
                {f.required ? <span className="ml-0.5 text-destructive">*</span> : ''}
              </span>
              {f.description && (
                <span className="mt-0.5 block text-[11px] text-muted-fg">{f.description}</span>
              )}
              {f.kind === 'select' ? (
                <Select
                  className="mt-1"
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                >
                  <option value="" disabled>
                    {t('assist:panel.form.choose')}
                  </option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : f.kind === 'connectorInstance' ? (
                <Select
                  className="mt-1"
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                >
                  <option value="" disabled>
                    {t('assist:panel.form.choose')}
                  </option>
                  {(connectorInstances ?? [])
                    .filter((i) => i.connectorVendor === f.vendor && i.enabled)
                    .map((i) => (
                      <option key={i.connectorInstanceId} value={i.connectorInstanceId}>
                        {i.name}
                      </option>
                    ))}
                </Select>
              ) : (
                <Input
                  type="text"
                  className="mt-1"
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              )}
            </label>
          ),
        )}
      </div>
      {error && (
        <Banner intent="danger" role="alert" className="mt-2">
          {error}
        </Banner>
      )}
      <SaveButton type="submit" disabled={submitting} className="mt-3">
        {submitting ? t('assist:panel.form.submitting') : (form.submitLabel ?? t('assist:panel.form.submit'))}
      </SaveButton>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Inline confirmation block scoped to the org stream
// ---------------------------------------------------------------------------

interface OrgConfirmationBlockProps {
  callId: string;
  summary: { title: string; detail: string };
  answered: boolean;
  submitForm: (callId: string, values: AssistConfirmationSubmission) => Promise<void>;
}

function OrgConfirmationBlock({ callId, summary, answered, submitForm }: OrgConfirmationBlockProps) {
  const { t } = useTranslation('assist');
  const [submitted, setSubmitted] = useState(false);

  const handleAction = (confirmed: boolean) => {
    if (submitted) return;
    setSubmitted(true);
    void submitForm(callId, { __confirmation: true, confirmed }).catch(() => setSubmitted(false));
  };

  return (
    <div
      role="group"
      aria-label={t('panel.confirmation.ariaLabel')}
      className="my-2 max-w-sm rounded-lg border border-border bg-card-bg p-3 shadow-sm"
    >
      <div className="mb-1 text-sm font-semibold text-fg">{summary.title}</div>
      <ConfirmationDetail detail={summary.detail} />
      {answered ? (
        <div className="text-xs text-muted-fg">{t('panel.answered')}</div>
      ) : (
        <div className="flex gap-2">
          <PrimaryButton type="button" disabled={submitted} onClick={() => handleAction(true)}>
            {t('panel.confirmation.confirm')}
          </PrimaryButton>
          <CancelButton type="button" disabled={submitted} onClick={() => handleAction(false)}>
            {t('panel.confirmation.cancel')}
          </CancelButton>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Conversation thread (reads from orgAssistStore)
// ---------------------------------------------------------------------------

type ToolPair = { call: ToolCallBlockT; result?: ToolResultBlockT };

type RenderItem =
  | { kind: 'block'; block: PanelBlock }
  | { kind: 'tool-group'; pairs: ToolPair[] }
  | { kind: 'tool-card'; node: React.ReactNode };

/** A tool-call's pair together with the group array it currently lives in. */
type ToolSlot = { pair: ToolPair; group: ToolPair[] };

function groupBlocks(blocks: PanelBlock[], later: ReadonlyMap<ToolCallBlockT, ToolResultBlockT>): RenderItem[] {
  const out: RenderItem[] = [];
  let current: ToolPair[] | null = null;
  // A tool-result can arrive AFTER its group was closed: svc emits every
  // parallel tool-call before any result, and mid-turn warning / form-prompt
  // blocks are appended in wire order between the two. Matching a result only
  // against the OPEN group therefore dropped it silently — the call pulsed
  // "pending" forever and a custom card was lost. Index every slot by callId
  // so a late result still lands on its call, and the group it belongs to
  // stays where it is. Ported from the flow panel's conversation-thread.
  const slotsByCallId = new Map<string, ToolSlot[]>();

  for (const b of blocks) {
    if (b.kind === 'tool-call') {
      const laterResult = later.get(b);
      const laterCard = laterResult && renderToolResult(b.toolName, laterResult.result);
      if (laterCard) {
        current = null;
        out.push({ kind: 'tool-card', node: laterCard });
        continue;
      }
      if (!current) {
        current = [];
        out.push({ kind: 'tool-group', pairs: current });
      }
      const pair: ToolPair = { call: b, result: laterResult };
      current.push(pair);
      const slots = slotsByCallId.get(b.callId);
      if (slots) slots.push({ pair, group: current });
      else slotsByCallId.set(b.callId, [{ pair, group: current }]);
      continue;
    }
    if (b.kind === 'tool-result') {
      const slot = slotsByCallId.get(b.callId)?.find((s) => !s.pair.result);
      if (!slot) continue; // no matching call in this message — nothing to attach to
      // Marking the pair resolved is also what stops a second result for the
      // same callId from re-claiming this slot, card path included.
      slot.pair.result = b;
      const customCard = renderToolResult(slot.pair.call.toolName, b.result);
      if (customCard) {
        // The card IS this call's rendering. Pull the pair out of its group so
        // the same result doesn't ALSO show as a collapsed disclosure entry;
        // a group emptied that way is dropped below.
        const i = slot.group.indexOf(slot.pair);
        if (i !== -1) slot.group.splice(i, 1);
        out.push({ kind: 'tool-card', node: customCard });
      }
      continue;
    }
    current = null;
    out.push({ kind: 'block', block: b });
  }
  // `renderToolResult` returns null for an unrecognized or failed payload, so a
  // card-backed call whose result didn't validate keeps its group entry and
  // stays visible. Only groups emptied by card substitution disappear.
  return out.filter((it) => it.kind !== 'tool-group' || it.pairs.length > 0);
}

interface OrgConversationThreadProps {
  orgId: string;
  /** The by-id fetch is in flight — distinguishes "still loading" from
   *  "genuinely empty", which otherwise both render as zero messages. */
  loading: boolean;
  submitForm: (
    callId: string,
    values: AssistFormSubmissionValues | AssistConfirmationSubmission,
  ) => Promise<void>;
}

export function OrgConversationThread({ orgId, loading, submitForm }: OrgConversationThreadProps) {
  const { t } = useTranslation('org-assist');
  // assistT is scoped to the 'assist' namespace so it can be passed to ToolGroup,
  // which uses keys like panel.thread.toolGroup from that namespace.
  const { t: assistT } = useTranslation('assist');
  const messages = useOrgAssistStore((s) => s.messages);
  const streaming = useOrgAssistStore((s) => s.streaming);
  const containerRef = useRef<HTMLDivElement>(null);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);

  const lastBlocksLength = messages.at(-1)?.blocks.length ?? 0;

  // Group once per store update rather than on every render: during streaming
  // every text delta re-rendered this component, which re-grouped every block
  // of every message. Mirrors the flow panel's ConversationThread.
  const renderMessages = useMemo(() => {
    const later = laterResults(messages);
    return messages.map((m) => ({ message: m, items: groupBlocks(m.blocks, later) }));
  }, [messages]);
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

  const showThinking = Boolean(streaming && !streaming.pendingFormCallId);

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      className="flex-1 space-y-3 overflow-y-auto p-4"
      data-testid="org-assist-thread"
    >
      {/* "Loading" and "genuinely empty" both read as zero messages; only the
          second one deserves the empty-state copy. */}
      {loading && messages.length === 0 && (
        <p
          className="mt-8 text-center text-sm text-muted-fg"
          data-testid="org-assist-thread-loading"
        >
          {t('org-assist:thread.loading')}
        </p>
      )}
      {!loading && messages.length === 0 && !streaming && (
        <p
          className="mt-8 text-center text-sm text-muted-fg"
          data-testid="org-assist-empty-state"
        >
          {t('org-assist:page.emptyState')}
        </p>
      )}
      {renderMessages.map(({ message: m, items }) => {
        const isUser = m.role === AssistMessageRoleENUM.USER;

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
              {items.map((it, i) => {
                if (it.kind === 'tool-group') {
                  return <ToolGroup key={i} pairs={it.pairs} t={assistT} />;
                }
                if (it.kind === 'tool-card') {
                  return <div key={i}>{it.node}</div>;
                }
                const b = it.block;
                switch (b.kind) {
                  case 'text':
                    return <TextBlock key={i} text={b.text} />;
                  case 'form-prompt':
                    return (
                      <OrgFormPromptBlock
                        key={i}
                        callId={b.callId}
                        form={b.form}
                        orgId={orgId}
                        answered={answered.has(b.callId)}
                        submitForm={submitForm}
                      />
                    );
                  case 'confirmation-required':
                    return (
                      <OrgConfirmationBlock
                        key={i}
                        callId={b.callId}
                        summary={b.summary}
                        answered={answered.has(b.callId)}
                        submitForm={submitForm}
                      />
                    );
                  case 'form-submission':
                    return <FormSubmissionBlock key={i} values={b.values} />;
                  case 'error':
                    return <ErrorBlock key={i} code={b.code} message={b.message} />;
                  case 'warning':
                    // Non-fatal advisory streamed mid-turn; live-only.
                    return <WarningBlock key={i} code={b.code} message={b.message} />;
                  default:
                    return null;
                }
              })}
            </div>
          </div>
        );
      })}
      {showThinking && (
        <div
          data-testid="org-assist-thinking"
          className="flex items-center gap-2 px-1 py-1 text-xs text-muted-fg"
        >
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
          </span>
          <span>{t('org-assist:thread.thinking')}</span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Composer scoped to the org stream
// ---------------------------------------------------------------------------

interface OrgComposerProps {
  sendUserText: (text: string) => void;
  abort: () => void;
  onRefetch: () => void;
}

function OrgComposer({ sendUserText, abort, onRefetch }: OrgComposerProps) {
  const { t } = useTranslation('org-assist');
  const draft = useOrgAssistStore((s) => s.composerDraft);
  const setComposerDraft = useOrgAssistStore((s) => s.setComposerDraft);
  const streaming = useOrgAssistStore((s) => s.streaming);
  const disabled = streaming !== null;
  const streamingNoForm = streaming !== null && !streaming.pendingFormCallId;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useAutosizeTextarea(inputRef, draft);

  const submit = () => {
    if (!draft.trim() || disabled) return;
    const msg = draft;
    setComposerDraft('');
    sendUserText(msg);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submit();
  };

  const onStop = () => {
    abort();
    onRefetch();
  };

  const placeholder = streaming?.pendingFormCallId
    ? t('composer.disabledPlaceholder')
    : streaming
      ? t('composer.streamingPlaceholder')
      : t('composer.placeholder');

  return (
    <form
      onSubmit={onSubmit}
      className="flex items-end gap-2 border-t border-border bg-sidebar-bg p-3"
      data-testid="org-assist-composer"
    >
      <Textarea
        ref={inputRef}
        rows={1}
        resizable={false}
        value={draft}
        onChange={(e) => setComposerDraft(e.target.value)}
        onKeyDown={(e) => {
          // An IME confirms its candidate with Enter — that keypress belongs to
          // the composition, not to sending, or a CJK user ships a half-composed
          // draft. `isComposing` is the standard signal; keyCode 229 is the
          // legacy one some IMEs still emit instead of setting it.
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={t('composer.inputAriaLabel')}
        className="flex-1"
        data-testid="org-assist-input"
      />
      {streamingNoForm ? (
        <DeleteButton
          type="button"
          onClick={onStop}
          aria-label={t('composer.stopAriaLabel')}
        >
          <Square size={13} aria-hidden="true" />
          {t('composer.stop')}
        </DeleteButton>
      ) : (
        <PrimaryButton
          type="submit"
          disabled={disabled || !draft.trim()}
          aria-label={t('composer.send')}
        >
          <Send size={13} aria-hidden="true" />
          {t('composer.send')}
        </PrimaryButton>
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Blank landing state (no conversation started yet)
// ---------------------------------------------------------------------------

function BlankState({ onChip }: { onChip: (text: string) => void }) {
  const { t } = useTranslation('org-assist');
  const chips = [t('blank.chip.failures'), t('blank.chip.build'), t('blank.chip.connectors')];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6" data-testid="org-assist-blank-state">
      <h2 className="text-lg font-semibold text-fg">{t('blank.heading')}</h2>
      <div className="flex flex-wrap justify-center gap-2">
        {chips.map((c) => (
          // eslint-disable-next-line no-restricted-syntax -- suggestion-chip pill; intent buttons' fixed backgrounds/padding don't fit this bordered pill affordance
          <button
            key={c}
            type="button"
            onClick={() => onChip(c)}
            className="rounded-full border border-border bg-card-bg px-3 py-1.5 text-sm text-fg shadow-sm transition-colors hover:bg-muted"
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function OrgAssistPage() {
  const { t } = useTranslation('org-assist');
  const orgId = useActiveOrgId() ?? '';
  const navigate = useNavigate();
  const { conversationId: paramConversationId } = useParams<{ conversationId: string }>();
  const setConversation = useOrgAssistStore((s) => s.setConversation);
  const resetConversation = useOrgAssistStore((s) => s.resetConversation);
  const streaming = useOrgAssistStore((s) => s.streaming);
  const { sendUserText, submitForm, abort, leave } = useOrgAssistStream(orgId);

  // URL → store sync. /assist (no id) is always a blank new chat; /assist/:id
  // claims that id so the by-id query below fetches it. Declared BEFORE the
  // store → URL effect so a lazily-created conversation id (claimed mid-stream
  // via the conversation-meta SSE frame) doesn't get immediately reset by this
  // effect re-running on the resulting navigation.
  //
  // FIX (final-review R1, CRITICAL): claiming a new conversationId used to
  // leave `messages` untouched — setConversationId only ever wrote the id.
  // Switching /assist/conv-A (say, 10 messages) → /assist/conv-B (2 messages)
  // then hit the settle-effect's anti-shrink guard below (same conversationId
  // + store has MORE messages than the fetch → skip) once conv-B's fetch
  // resolved, because by then this effect had already set conversationId to
  // conv-B while A's 10 messages were still sitting in the store untouched —
  // the guard read that as "SSE is ahead of a lagging fetch for THIS
  // conversation" and silently kept A's transcript on screen under
  // /assist/conv-B forever (sends would have appended to B while showing A).
  // Fix: only skip touching messages when the store ALREADY equals the new
  // param — the lazy-create sync case, where the messages genuinely do
  // belong to this conversation (they're the live SSE stream that's still
  // running). A genuine switch to a DIFFERENT id claims the new id AND blanks
  // messages atomically via setConversation(id, []), so the settle effect
  // always starts from a clean slate per conversation and can never confuse
  // one conversation's messages for another's.
  useEffect(() => {
    if (!paramConversationId) {
      leave();
      resetConversation(); // /assist is always a blank new chat
      return;
    }
    if (useOrgAssistStore.getState().conversationId === paramConversationId) {
      return; // already claimed — leave the live-streamed messages alone
    }
    leave();
    setConversation(paramConversationId, []);
  }, [paramConversationId, resetConversation, setConversation, leave]);

  // Store → URL (lazy-create CLAIM only): once the server assigns a
  // conversation id for a brand-new chat, replace the URL to /assist/:id so a
  // refresh or share link resumes the same conversation.
  //
  // FIX (defect in this file's own design, caught in final pre-ship review —
  // never reached production — reproduced both ways):
  //  1. Switching /assist/conv-A → /assist/conv-B looped forever: this effect
  //     used to compare against `storeConversationId`, the RENDER-TIME closure
  //     value. On the render that first sees paramConversationId=conv-B, the
  //     closure's storeConversationId is still conv-A (the store→conv-B write
  //     from the URL→store effect above hasn't been read back into a new
  //     render yet) — so this effect saw conv-A !== conv-B and navigated BACK
  //     to conv-A, which flipped paramConversationId back to conv-A next
  //     render, which flipped the store back to conv-B, ad infinitum
  //     ("Maximum update depth exceeded").
  //  2. SPA-navigating to bare /assist (e.g. a NavLink) while the store still
  //     held a prior conversationId bounced straight back to
  //     /assist/<old-id> — defeating "/assist is always blank" for anyone who
  //     didn't go through HistoryPane's explicit resetConversation() path.
  //
  // Both defects trace to using the closure value instead of the store's
  // CURRENT state at effect-execution time. The fix: never act at all when an
  // explicit conversationId is already in the URL (that URL is the source of
  // truth; the URL→store effect above already reconciles it), and when acting
  // on a bare /assist, read the store fresh via getState() rather than the
  // stale render-time closure — by the time this effect runs, the URL→store
  // effect (declared first, same commit) has already reset it to null if this
  // really is a fresh blank landing, so the fresh read correctly sees null and
  // no navigation fires. `storeConversationId` stays a dependency so this
  // effect still re-runs when a lazy-create id is claimed mid-stream.
  const storeConversationId = useOrgAssistStore((s) => s.conversationId);
  useEffect(() => {
    if (paramConversationId) return; // never fight an explicit URL
    const claimed = useOrgAssistStore.getState().conversationId; // fresh read, not the render closure
    if (claimed) {
      void navigate(`/assist/${claimed}`, { replace: true });
    }
  }, [storeConversationId, paramConversationId, navigate]);

  // Load the conversation by id and feed it into the store. `refetchOnMount:
  // 'always'` + `staleTime: 0` so that *returning* to an existing conversation
  // reflects the server's current state instead of a stale cached snapshot.
  const q = useQuery({
    queryKey: ['org-assist-conversation', orgId, paramConversationId],
    queryFn: () => fetchOrgConversationById(orgId, paramConversationId!),
    enabled: Boolean(orgId && paramConversationId),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });

  // ERROR TAXONOMY. Only a genuine 404 means "this conversation is gone" — the
  // bounce to blank /assist plus the "no longer available" alert destroys the
  // user's navigation, and a single 5xx or network blip used to trigger it
  // because the bounce keyed on bare `q.isError`. Everything that is not a 404
  // (5xx, transport failure, a non-axios throw) is treated as transient and
  // surfaces a retryable error in place of the thread instead.
  //
  // `retry: false` stays deliberately: an automatic backoff would park the
  // user on a blank screen for seconds and, when it exhausted, land in exactly
  // this state anyway — an explicit Try again is both faster and honest about
  // what happened.
  const isNotFound = q.isError && httpStatusOf(q.error) === 404;

  // FIX (final-review R2, IMPORTANT): a 404 from a lagging read replica right
  // after a mid-stream lazy-create navigate used to bounce straight to blank
  // + this alert WHILE the assistant was still actively streaming into the
  // conversation the fetch just failed to find — jarring, and pointless,
  // since the transcript is already live via SSE regardless of whether this
  // fetch ever succeeds. HistoryPane now locks conversation-switching while
  // streaming (see its disabled row nav), so `streaming` here reliably means
  // "streaming for the conversation currently on screen" — safe to suppress
  // the bounce while it's true.
  //
  // FIX (final-review R6, micro-round): suppressing the bounce isn't enough
  // on its own — `q.isError` persists (retry:false, no auto-refetch) until
  // something explicitly retries, so the moment `streaming` flips back to
  // null at turn-end, this effect re-ran and fired the bounce + alert
  // POST-turn, by which time the replica has usually caught up and the
  // "no longer available" alert is simply wrong. Ref-tracked `wasStreaming`
  // distinguishes "streaming just ended" from "wasn't streaming a moment
  // ago": when the turn just ended on an errored query, refetch once instead
  // of bouncing immediately, and only bounce if THAT refetch also fails.
  // `refetchQueryRef` holds the latest `q.refetch` via a ref (rather than in
  // the dependency array) so this effect only re-runs on a genuine isError/
  // streaming change, not on every render from refetch's identity churning.
  const refetchQueryRef = useRef(q.refetch);
  useEffect(() => {
    refetchQueryRef.current = q.refetch;
  });
  const wasStreamingRef = useRef(false);
  useEffect(() => {
    const wasStreaming = wasStreamingRef.current;
    wasStreamingRef.current = streaming !== null;
    // Only a 404 bounces (see the taxonomy above); transient failures fall
    // through to the retryable error state and leave the URL intact.
    if (!isNotFound) return;
    if (streaming) return; // still streaming — suppress entirely (R2)
    if (wasStreaming) {
      // The turn just ended on a query that was erroring during it — give
      // the replica one more chance before treating this as a real 404.
      void refetchQueryRef.current().then((result) => {
        if (result.isError && httpStatusOf(result.error) === 404) {
          useAlertStore.getState().push({ variant: 'error', title: t('error.conversationNotFound') });
          void navigate('/assist', { replace: true });
        }
      });
      return;
    }
    useAlertStore.getState().push({ variant: 'error', title: t('error.conversationNotFound') });
    void navigate('/assist', { replace: true });
  }, [isNotFound, streaming, navigate, t]);

  useEffect(() => {
    // Apply only settled server data: skip while a refetch is in flight (so a
    // stale cached value can't flash in), never clobber an in-flight stream, and
    // never shrink the same conversation's in-memory view (the store is fed live
    // by SSE and can be ahead of a lagging fetch).
    if (!paramConversationId) return;
    if (!q.isSuccess || q.isFetching || !q.data) return;
    const st = useOrgAssistStore.getState();
    if (st.streaming) return;
    if (st.conversationId === q.data.id && st.messages.length > q.data.messages.length) return;
    setConversation(q.data.id, q.data.messages);
  }, [paramConversationId, q.isSuccess, q.isFetching, q.data, setConversation]);

  // Auto-build handoff: when the assistant runs start_flow_build, the stream
  // hook stashes `pendingBuild`. Once the org turn finishes streaming, navigate
  // into the flow builder seeded with the prompt so the canvas auto-opens and
  // auto-sends it. Waiting for the stream to end avoids unmounting mid-turn.
  const pendingBuild = useOrgAssistStore((s) => s.pendingBuild);
  const clearPendingBuild = useOrgAssistStore((s) => s.clearPendingBuild);
  useEffect(() => {
    if (!pendingBuild || streaming) return;
    const { flowId, seedPrompt } = pendingBuild;
    clearPendingBuild();
    void navigate(`/flows/${flowId}`, { state: { assistSeedPrompt: seedPrompt } });
  }, [pendingBuild, streaming, clearPendingBuild, navigate]);

  // Clean up store when orgId changes (stale messages from prior org).
  //
  // FIX (final-review R5, fix-before-ship): this used to reset the store
  // without navigating, so landing on a blank /assist after an org switch
  // depended entirely on the OLD org's by-id query 404ing (a conversation id
  // in the URL that belongs to a different org isn't found under the new
  // org) — which surfaced a misleading "conversation is no longer available"
  // alert on a routine org switch, not an actual missing-conversation error.
  // Navigate explicitly instead: org switch always resets to /assist.
  //
  // FIX (roulette 2026-08-13-orgassistpag-1-7): `useActiveOrgId` resolves
  // ASYNCHRONOUSLY — it reads `useImpersonationCurrent`, a react-query with no
  // initialData — so an impersonating platform admin mounts this page with
  // orgId '' and only sees the real org once that query settles. Seeding the
  // ref from the first render's value made ''→real look like a switch, and the
  // effect destroyed their deep link to /assist/:conversationId. A null
  // sentinel marks "not observed yet", and a transition OUT of the unresolved
  // '' state is first resolution, not a user switching orgs. Both are ignored;
  // every genuine switch between two real orgs still resets.
  const prevOrgIdRef = useRef<string | null>(null);
  useEffect(() => {
    const prevOrgId = prevOrgIdRef.current;
    prevOrgIdRef.current = orgId;
    if (prevOrgId === null || prevOrgId === '') return;
    if (prevOrgId === orgId) return;
    leave();
    resetConversation();
    void navigate('/assist', { replace: true });
  }, [orgId, resetConversation, navigate, leave]);

  const messages = useOrgAssistStore((s) => s.messages);
  const showBlank = !paramConversationId && messages.length === 0 && !streaming;
  // Show the retryable failure only when there is genuinely nothing else to
  // show: a live SSE transcript stays on screen regardless of what the by-id
  // fetch is doing (same reasoning as the R2 bounce suppression above).
  const showLoadError = q.isError && !isNotFound && !streaming && messages.length === 0;

  return (
    <div className="flex h-full" data-testid="org-assist-page">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center border-b border-border bg-bg px-4">
          <h1 className="text-sm font-semibold text-fg">{t('page.title')}</h1>
        </header>
        {showBlank ? (
          <BlankState onChip={sendUserText} />
        ) : showLoadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6">
            <Banner intent="danger" role="alert" data-testid="org-assist-load-error">
              {t('error.loadRetryable')}
            </Banner>
            {/* `isError` stays true through the refetch, so without this the
                retry gives no feedback at all until it settles. */}
            <SecondaryButton
              type="button"
              disabled={q.isFetching}
              onClick={() => void q.refetch()}
            >
              {t('error.retry')}
            </SecondaryButton>
          </div>
        ) : (
          <OrgConversationThread orgId={orgId} loading={q.isFetching} submitForm={submitForm} />
        )}
        <OrgComposer sendUserText={sendUserText} abort={abort} onRefetch={() => void q.refetch()} />
      </div>
      <HistoryPane orgId={orgId} activeConversationId={paramConversationId ?? null} />
    </div>
  );
}
