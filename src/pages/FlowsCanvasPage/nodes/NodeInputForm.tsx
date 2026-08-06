import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Braces } from 'lucide-react';
import type { ComponentManifestDTO, InputDefinitionDTO, DropdownInputDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { InputRow } from './inputs/InputRow';
import { MultilineStringInput } from './inputs/MultilineStringInput';
import { DropdownInput } from './inputs/DropdownInput';
import { renderInput } from './inputs/inputRenderer';
import { useWebhookSecret, useWebhookPollingKey } from '@/canvas/WebhookSecretCacheContext';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { RotatePollingKeyButton } from '../RotatePollingKeyButton';
import { isInputActive } from '../canvasHelpers';
import { TemplatePickerModal, DecodedPreview } from './inputs/TemplatePickerModal';

interface IncomingEdgeInfo {
  upstreamLabel: string;
  sourceHandle: string;
  upstreamNodeId: string;
}

interface Props {
  manifest: ComponentManifestDTO;
  data: Record<string, unknown>;
  organizationId: string;
  errors?: ReadonlyMap<string, string>;
  /** Map from inputName → incoming edge info. Empty when no edges target this node. */
  incomingByInput?: Map<string, IncomingEdgeInfo>;
  /** Substituted into string/multilineString values for inputs declaring
   *  readOnly: true. Used by trigger nodes (Webhook) so the user sees the
   *  actual endpoint URL + curl instead of literal {{flowId}} / {{triggerId}}
   *  placeholders. */
  placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
  /** Canvas node id — needed for cache lookup on webhook trigger apiKey. */
  nodeId?: string;
  /** Owning flow id — needed by RotateApiKeyButton and RotatePollingKeyButton. */
  flowId?: string;
  readOnly?: boolean;
  onChange: (inputName: string, value: unknown) => void;
  /**
   * Called instead of `onChange` when a DROPDOWN input auto-corrects its value
   * (value not in option list). Callers that track dirty state should supply
   * this to avoid false-positive "unsaved changes" on node inspector open.
   * Falls back to `onChange` when omitted.
   */
  onNormalize?: (inputName: string, value: unknown) => void;
  onUpstreamSelect?: (upstreamNodeId: string) => void;
  /** All canvas nodes — required to enumerate upstream nodes in the template picker. */
  allNodes?: Array<{ id: string; type?: string; data: Record<string, unknown> }>;
  /** All canvas edges — required for upstream BFS in the template picker. */
  allEdges?: Array<{ source: string; target: string }>;
  /** All component manifests keyed by componentId — for the template picker field tree. */
  manifests?: ReadonlyMap<string, ComponentManifestDTO>;
}

const TEMPLATE_PICKER_TYPES = new Set([
  InputTypeENUM.STRING,
  InputTypeENUM.MULTILINE_STRING,
  InputTypeENUM.DATA,
]);

/**
 * GitHub and Zendesk single-event-type authoring (web-triggerfire).
 *
 * Unlike Slack/Stripe/ADP/monday/Notion/GitLab (an `eventTypes` array input the
 * runner manifest declares and the generic form renders via MULTISELECT), the
 * GitHub and Zendesk runner triggers declare NO canvas input for this at all —
 * their `configSchema.eventType` is dev-facing documentation only, never read
 * by the engine or svc. There is nothing in `manifest.inputs` to render
 * generically, so this block is a bespoke addition (same pattern as the
 * signing-secret / polling-key reveal blocks below).
 *
 * This is a REQUIRED single value, not an optional filter: svc's ingress
 * controllers gate on it as an identity check before any event-type
 * comparison — `if (!cfg?.['eventType']) throw new UnauthorizedException()`
 * (svc/src/connectors/github/github-webhook-trigger.controller.ts,
 * .../zendesk/zendesk-events-trigger.controller.ts). A missing `eventType`
 * 401s EVERY delivery — there is no "leave it empty to accept everything"
 * case for these two vendors (unlike every other connector webhook trigger).
 * The DropdownInput below auto-corrects an unset/invalid value to the first
 * option (same behavior every other DROPDOWN input already has), so the field
 * can never be saved empty.
 *
 * Mirror of the options declared in runner's SUPPORTED_EVENT_TYPES:
 *   - src/connectors/github/github-webhook.trigger.ts
 *   - src/connectors/zendesk/zendesk-events.trigger.ts
 * Keep in sync with those files.
 */
const GITHUB_EVENT_TYPES = [
  'push',
  'pull_request.opened',
  'pull_request.closed',
  'issues.opened',
  'issues.closed',
  'issue_comment.created',
] as const;
const ZENDESK_EVENT_TYPES = ['ticket.created', 'ticket.updated', 'comment.created'] as const;
const EVENT_TYPE_OPTIONS_BY_COMPONENT_ID: Record<string, readonly string[]> = {
  'github.github_webhook_trigger': GITHUB_EVENT_TYPES,
  'zendesk.zendesk_events_trigger': ZENDESK_EVENT_TYPES,
};

type InputWithAuth = InputDefinitionDTO & { auth?: { scope?: string } };

function isConnectorAuthInput(input: InputDefinitionDTO): boolean {
  return (input as InputWithAuth).auth?.scope === 'connector';
}

/**
 * True when the input declares `templateExpressions: false` — its `{{…}}` is
 * the component's own dialect (Handlebars in Template Render, `{{key}}` in
 * Logger), not a flow-level node reference. Such a field must not get the
 * template-picker affordance (it would insert a ref that no longer resolves)
 * and must not render the DecodedPreview, which would mislabel Handlebars
 * variables as node-ref chips. Read defensively: manifests come from the API
 * and an svc on a runner pin predating the flag simply omits it. (BUG-QA-2)
 */
function ownsItsOwnBraces(input: InputDefinitionDTO): boolean {
  return (input as { templateExpressions?: unknown }).templateExpressions === false;
}

export function NodeInputForm({ manifest, data, organizationId, errors, incomingByInput, placeholders, nodeId, flowId, readOnly, onChange, onNormalize, onUpstreamSelect, allNodes, allEdges, manifests }: Props) {
  const { t } = useTranslation('canvas');
  const { t: tPicker } = useTranslation('template-picker');

  // Template picker state: which input is open + caret position
  const [pickerState, setPickerState] = useState<{ inputName: string; caretOffset: number } | null>(null);

  const visible = manifest.inputs.filter(
    (i: InputDefinitionDTO) =>
      !('advanced' in i && i.advanced === true) && !isConnectorAuthInput(i) && isInputActive(i, data),
  );
  // Webhook trigger gets two reveal blocks: signing secret (existing apiKey input)
  // and polling API key (new block rendered after the main input list).
  const isWebhookTrigger = manifest.componentId === 'generic.webhook_trigger';
  const isManualTrigger = manifest.componentId === 'generic.manual_trigger';
  const webhookSecret = useWebhookSecret(nodeId ?? '');
  const webhookPollingKey = useWebhookPollingKey(nodeId ?? '');

  // Connector webhook triggers (ADP, Slack Events) declare webhookSignature: true
  // but have NO apiKey canvas input — they get a dedicated signing-secret reveal block.
  // The generic webhook_trigger keeps its apiKey-input reveal path unchanged.
  const providesSigningSecret = manifest.webhookSignature === true;
  const hasApiKeyInput = manifest.inputs.some((i: InputDefinitionDTO) => i.name === 'apiKey');
  const eventTypeOptions = EVENT_TYPE_OPTIONS_BY_COMPONENT_ID[manifest.componentId];

  if (isManualTrigger) {
    return (
      <div data-input-form className="flex flex-col gap-2 px-2.5 py-2 border-b border-border">
        <p className="text-sm text-muted-foreground py-2">
          {t('input.manualTrigger.info')}
        </p>
      </div>
    );
  }

  const hasPicker = Boolean(allNodes && allEdges && manifests && nodeId);

  function nodeDisplayName(nodeId: string): string {
    if (!allNodes || !manifests) return nodeId;
    const node = allNodes.find((n) => n.id === nodeId);
    if (!node) return nodeId;
    const componentId = node.data.componentId as string | undefined;
    const manifest = componentId ? manifests.get(componentId) : undefined;
    return manifest?.displayName ?? componentId ?? nodeId;
  }

  return (
    <div data-input-form className="flex flex-col gap-2 px-2.5 py-2 border-b border-border">
      {visible.map((input) => {
        const incoming = incomingByInput?.get(input.name);
        const isApiKey = providesSigningSecret && input.name === 'apiKey';
        const rotateSlot = isApiKey && nodeId && flowId
          ? <RotateApiKeyButton orgId={organizationId} flowId={flowId} vertexId={nodeId} readOnly={readOnly} />
          : undefined;

        const showPickerButton =
          hasPicker &&
          !incoming &&
          !readOnly &&
          !('readOnly' in input && (input as { readOnly?: boolean }).readOnly) &&
          !ownsItsOwnBraces(input) &&
          TEMPLATE_PICKER_TYPES.has(input.type);

        const currentValue = data[input.name];
        const showDecodedPreview =
          showPickerButton &&
          typeof currentValue === 'string' &&
          currentValue.includes('{{');

        return (
          <div key={input.name} data-input-row data-input-name={input.name}>
            <InputRow
              label={input.displayName ?? input.name}
              required={'required' in input ? input.required : false}
              info={'info' in input ? (input as { info?: string }).info : undefined}
              error={errors?.get(input.name)}
              connected={
                incoming
                  ? {
                      upstreamLabel: incoming.upstreamLabel,
                      sourceHandle: incoming.sourceHandle,
                      onClick: onUpstreamSelect ? () => onUpstreamSelect(incoming.upstreamNodeId) : undefined,
                    }
                  : undefined
              }
              templatePickerButton={
                showPickerButton ? (
                  <button
                    type="button"
                    title={tPicker('button_tooltip')}
                    aria-label={tPicker('button_tooltip')}
                    onClick={() => setPickerState({ inputName: input.name, caretOffset: typeof currentValue === 'string' ? currentValue.length : 0 })}
                    className="pointer-events-auto ml-auto rounded p-0.5 text-muted-fg hover:bg-muted hover:text-fg"
                  >
                    <Braces size={12} />
                  </button>
                ) : undefined
              }
              decodedPreview={
                showDecodedPreview ? (
                  <DecodedPreview
                    literal={currentValue as string}
                    nodeDisplayName={nodeDisplayName}
                  />
                ) : undefined
              }
            >
              {renderInput(input, data[input.name], (v) => onChange(input.name, v), organizationId, {
                nodeData: data,
                componentName: manifest.name,
                placeholders,
                webhookSecret: isApiKey ? webhookSecret : undefined,
                webhookSecretPlaceholder: isApiKey ? t('input.webhookSecret.masked') : undefined,
                rotateSlot,
                onNormalize: onNormalize ? (v) => onNormalize(input.name, v) : undefined,
              })}
            </InputRow>
          </div>
        );
      })}

      {/* GitHub / Zendesk single event-type picker — see EVENT_TYPE_OPTIONS_BY_COMPONENT_ID
          above for why this can't be a manifest-driven input yet. */}
      {eventTypeOptions && (
        <div data-input-row data-input-name="eventType">
          <InputRow
            label={t('input.eventType.label')}
            required
            info={t('input.eventType.info')}
          >
            <DropdownInput
              def={{
                type: InputTypeENUM.DROPDOWN,
                name: 'eventType',
                displayName: t('input.eventType.label'),
                options: [...eventTypeOptions],
                required: true,
              } satisfies DropdownInputDTO}
              value={typeof data['eventType'] === 'string' ? (data['eventType'] as string) : ''}
              onChange={(v) => onChange('eventType', v)}
              onNormalize={onNormalize ? (v) => onNormalize('eventType', v) : undefined}
              nodeData={data}
              orgId={organizationId}
              componentName={manifest.name}
            />
          </InputRow>
        </div>
      )}

      {/* Polling API key reveal block — only for webhook trigger nodes */}
      {isWebhookTrigger && nodeId && flowId && (
        <div data-input-row data-input-name="pollingApiKey" className="flex flex-col gap-1">
          <InputRow
            label={t('input.pollingKey.label')}
            required={false}
            info={t('input.pollingKey.info')}
          >
            <div className="flex flex-col gap-1">
              {webhookPollingKey ? (
                <textarea
                  readOnly
                  value={webhookPollingKey}
                  rows={2}
                  className="w-full resize-none rounded border border-input bg-muted px-2 py-1 text-xs font-mono"
                  aria-label={t('input.pollingKey.ariaLabel')}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('input.pollingKey.notGenerated')}
                </p>
              )}
              <RotatePollingKeyButton orgId={organizationId} flowId={flowId} vertexId={nodeId} readOnly={readOnly} />
            </div>
          </InputRow>
        </div>
      )}

      {/* Signing-secret reveal block — for connector webhook triggers (ADP, Slack)
          that declare webhookSignature but have no apiKey canvas input. The generic
          webhook trigger keeps its apiKey-input reveal path above. */}
      {providesSigningSecret && !hasApiKeyInput && nodeId && flowId && (
        <div data-input-row data-input-name="signingSecret" data-testid="signing-secret-block" className="flex flex-col gap-1">
          <InputRow
            label={t('input.signingSecret.label')}
            required={false}
            info={t('input.signingSecret.info')}
          >
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <MultilineStringInput
                  value={webhookSecret ?? ''}
                  placeholder={webhookSecret ? undefined : t('input.webhookSecret.masked')}
                  onChange={() => {}}
                  readOnly
                  copyButton={!!webhookSecret}
                  aria-label={t('input.signingSecret.label')}
                />
              </div>
              <RotateApiKeyButton orgId={organizationId} flowId={flowId} vertexId={nodeId} readOnly={readOnly} />
            </div>
          </InputRow>
        </div>
      )}

      {/* Template picker modal — rendered outside the label tree to avoid nesting issues */}
      {hasPicker && pickerState && nodeId && allNodes && allEdges && manifests && (
        <TemplatePickerModal
          open={true}
          onClose={() => setPickerState(null)}
          currentNodeId={nodeId}
          nodes={allNodes}
          edges={allEdges}
          manifests={manifests}
          onInsert={(expr) => {
            const inputName = pickerState.inputName;
            const existing = typeof data[inputName] === 'string' ? data[inputName] as string : '';
            const caret = pickerState.caretOffset;
            const next = existing.slice(0, caret) + expr + existing.slice(caret);
            onChange(inputName, next);
          }}
          orgId={organizationId}
          flowId={flowId ?? ''}
        />
      )}
    </div>
  );
}
