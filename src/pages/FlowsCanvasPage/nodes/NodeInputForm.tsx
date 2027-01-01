import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Braces } from 'lucide-react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { readJsonTemplate } from '@kineticflux/shared-dto/template-expressions/jsonTemplate';
import { parseTemplate } from '@kineticflux/shared-dto/template-expressions/parser';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { InputRow } from './inputs/InputRow';
import { DelayInputForm } from './DelayInputForm';
import { ScheduleTriggerForm } from './ScheduleTriggerForm';
import { invalidTimeOf, unknownZoneOf } from './scheduleUtils';
import { unevenIntervalOf } from './unevenInterval';
import { invalidUrlOf } from '../preRunValidation';
import { renderInput } from './inputs/inputRenderer';
import { MultilineStringInput } from './inputs/MultilineStringInput';
import { RecentDeliveries } from './RecentDeliveries';
import { SigningSecretBlock } from './SigningSecretBlock';
import { useWebhookSecret, useWebhookPollingKey, useWebhookSecretCacheOptional } from '@/canvas/WebhookSecretCacheContext';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { RotatePollingKeyButton } from '../RotatePollingKeyButton';
import { mayBecomeActive, openConditionsOf, withDefaults } from '../canvasHelpers';
import { DangerConfirmDialog } from '@/components/ui';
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
  /** Organization minimum interval (seconds) between scheduled runs. */
  minScheduleIntervalSeconds?: number;
  /** Optional input focus trigger forwarded to the step connection combobox. */
  focusInput?: { name: string; token: number };
  /** When provided (step panel), CONNECTOR_INSTANCE inputs render an editable picker. */
  onAssignVertex?: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
}

const TEMPLATE_PICKER_TYPES = new Set([
  InputTypeENUM.STRING,
  InputTypeENUM.MULTILINE_STRING,
  InputTypeENUM.DATA,
]);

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

/**
 * What is wrong with the JSON around the variables of a DATA input, whatever they
 * hold. svc refuses to publish it by the same function; a draft may have it.
 */
function brokenJsonOf(input: InputDefinitionDTO, value: unknown): string | undefined {
  if (input.type !== InputTypeENUM.DATA || typeof value !== 'string' || ownsItsOwnBraces(input)) return undefined;
  const template = parseTemplate(value);
  if (!template.ok || !template.segments.some((s) => s.kind === 'ref')) return undefined;
  return readJsonTemplate(template.segments).error;
}

/** The text in the field of an input: its default until something is stored. Undefined for a value that is not text. */
function textShownBy(input: InputDefinitionDTO | undefined, value: unknown): string | undefined {
  const shown = value ?? (input && 'value' in input ? input.value : undefined) ?? '';
  return typeof shown === 'string' ? shown : undefined;
}

export function NodeInputForm({ manifest, data, organizationId, errors, incomingByInput, placeholders, nodeId, flowId, readOnly, onChange, onNormalize, onUpstreamSelect, allNodes, allEdges, manifests, minScheduleIntervalSeconds, focusInput, onAssignVertex }: Props) {
  const { t } = useTranslation('canvas');
  const { t: tPicker } = useTranslation('template-picker');

  // Template picker state: which input is open + caret position
  const [pickerState, setPickerState] = useState<{ inputName: string; caretOffset: number } | null>(null);
  /** An expression that would take the place of a value which is not text. */
  const [replacement, setReplacement] = useState<{ inputName: string; expr: string } | null>(null);

  const wired = incomingByInput ?? new Map<string, IncomingEdgeInfo>();
  const visible = manifest.inputs.filter(
    (i: InputDefinitionDTO) =>
      !('advanced' in i && i.advanced === true) && !isConnectorAuthInput(i) && mayBecomeActive(i, data, manifest.inputs, wired),
  );
  // Webhook trigger gets two reveal blocks: signing secret (existing apiKey input)
  // and polling API key (new block rendered after the main input list).
  const isWebhookTrigger = manifest.componentId === 'generic.webhook_trigger';
  const isScheduleTrigger = manifest.componentId === 'generic.schedule_trigger';
  const isDelayStep = manifest.componentId === 'core.delay';
  const isManualTrigger = manifest.componentId === 'generic.manual_trigger';
  const webhookSecretCache = useWebhookSecretCacheOptional();
  const webhookSecret = useWebhookSecret(nodeId ?? '');
  const webhookPollingKey = useWebhookPollingKey(nodeId ?? '');

  // Connector webhook triggers (ADP, Slack Events) declare webhookSignature: true
  // but have NO apiKey canvas input — they get a dedicated signing-secret reveal block.
  // The generic webhook_trigger keeps its apiKey-input reveal path unchanged.
  const providesSigningSecret = manifest.webhookSignature === true;
  const hasApiKeyInput = manifest.inputs.some((i: InputDefinitionDTO) => i.name === 'apiKey');

  if (isManualTrigger) {
    return (
      <div data-input-form className="flex flex-col gap-2 px-2.5 py-2 border-b border-border">
        <p className="text-sm text-muted-foreground py-2">
          {t('input.manualTrigger.info')}
        </p>
      </div>
    );
  }

  if (isScheduleTrigger) {
    return (
      <ScheduleTriggerForm
        manifest={manifest}
        data={data}
        errors={errors}
        readOnly={readOnly}
        minScheduleIntervalSeconds={minScheduleIntervalSeconds}
        onChange={onChange}
      />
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

  if (isDelayStep) {
    return (
      <>
        <DelayInputForm
          nodeId={nodeId}
          manifest={manifest}
          data={data}
          organizationId={organizationId}
          errors={errors}
          incomingByInput={incomingByInput}
          readOnly={readOnly}
          onChange={onChange}
          onUpstreamSelect={onUpstreamSelect}
          onOpenTemplatePicker={
            hasPicker ? (inputName, caretOffset) => setPickerState({ inputName, caretOffset }) : undefined
          }
          nodeDisplayName={nodeDisplayName}
        />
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
              const existing = textShownBy(manifest.inputs.find((i) => i.name === inputName), data[inputName]);
              if (existing === undefined) {
                setReplacement({ inputName, expr });
                return;
              }
              const caret = pickerState.caretOffset;
              const next = existing.slice(0, caret) + expr + existing.slice(caret);
              onChange(inputName, next);
            }}
            orgId={organizationId}
            flowId={flowId ?? ''}
          />
        )}
        <DangerConfirmDialog
          open={replacement !== null}
          onClose={() => setReplacement(null)}
          onConfirm={() => {
            if (replacement) onChange(replacement.inputName, replacement.expr);
            setReplacement(null);
          }}
          title={t('input.replaceValue.title')}
          description={t('input.replaceValue.body')}
          confirmLabel={t('input.replaceValue.confirm')}
          cancelLabel={t('input.replaceValue.cancel')}
        />
      </>
    );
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
        const shownText = textShownBy(input, currentValue);
        const showDecodedPreview =
          showPickerButton &&
          typeof currentValue === 'string' &&
          currentValue.includes('{{');

        const brokenJson = brokenJsonOf(input, currentValue);
        const invalidUrl = !incoming ? invalidUrlOf(input, currentValue) : undefined;
        const unknownZone = isScheduleTrigger && input.name === 'timezone' ? unknownZoneOf(currentValue) : undefined;
        const invalidTime = isScheduleTrigger && input.name === 'atTime' ? invalidTimeOf(currentValue) : undefined;

        const uneven = isScheduleTrigger && input.name === 'frequency' ? unevenIntervalOf(withDefaults(manifest.inputs, data)) : undefined;

        return (
          <div key={input.name} data-input-row data-input-name={input.name}>
            <InputRow
              label={input.displayName ?? input.name}
              required={'required' in input ? input.required : false}
              info={[(input as { info?: string }).info, providesSigningSecret && input.name === 'eventTypes' && t('input.deliveries.publishFirst')].filter(Boolean).join(' ') || undefined}
              error={errors?.get(input.name) ?? (invalidTime && t('input.invalidTime', { time: invalidTime }))}
              onlyFor={openConditionsOf(input, manifest.inputs, wired)}
              warning={
                (brokenJson && t('input.brokenJson', { message: brokenJson })) ??
                (invalidUrl && t('input.invalidUrl')) ??
                (unknownZone && t('input.unknownZone', { zone: unknownZone })) ??
                (uneven && t(`input.unevenInterval.${uneven.unit}`, uneven))
              }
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
                    onClick={() => setPickerState({ inputName: input.name, caretOffset: shownText?.length ?? 0 })}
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
                nodeData: withDefaults(manifest.inputs, data),
                componentName: manifest.name,
                componentId: manifest.componentId,
                nodeId,
                stepLabel: manifest.displayName,
                focusToken: focusInput?.name === input.name ? focusInput.token : undefined,
                onAssignVertex,
                placeholders,
                unsavedTriggerPlaceholder: t('input.webhookUrl.unsavedPlaceholder'),
                unsavedTriggerIdToken: t('input.webhookCurl.unsavedTriggerId'),
                webhookSecret: isApiKey ? webhookSecret : undefined,
                webhookSecretPlaceholder: isApiKey ? t('input.webhookSecret.masked') : undefined,
                onWebhookSecretSeen: isApiKey && nodeId ? () => webhookSecretCache?.markSeen(nodeId, 'signing') : undefined,
                rotateSlot,
                onNormalize: onNormalize ? (v) => onNormalize(input.name, v) : undefined,
                readOnly,
              })}
            </InputRow>
          </div>
        );
      })}

      {/* Polling API key reveal block — only for webhook trigger nodes */}
      {isWebhookTrigger && nodeId && flowId && (
        <div data-input-row data-input-name="pollingApiKey" className="flex flex-col gap-1">
          <InputRow
            label={t('input.pollingKey.label')}
            required={false}
            info={t('input.pollingKey.info')}
          >
            <div className="flex items-start gap-2">
              {webhookPollingKey ? (
                <div className="min-w-0 flex-1">
                  <MultilineStringInput
                    value={webhookPollingKey}
                    onChange={() => {}}
                    readOnly
                    copyButton
                    maskedSecret
                    onReveal={() => webhookSecretCache?.markSeen(nodeId, 'polling')}
                    onCopy={() => webhookSecretCache?.markSeen(nodeId, 'polling')}
                    aria-label={t('input.pollingKey.ariaLabel')}
                  />
                </div>
              ) : (
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                  {t('input.pollingKey.notGenerated')}
                </p>
              )}
              <div className="shrink-0">
                <RotatePollingKeyButton orgId={organizationId} flowId={flowId} vertexId={nodeId} readOnly={readOnly} />
              </div>
            </div>
          </InputRow>
        </div>
      )}

      {/* For connector webhook triggers (ADP, Slack) that declare webhookSignature but have
          no apiKey canvas input. The generic webhook trigger keeps its apiKey-input reveal path above. */}
      {providesSigningSecret && !hasApiKeyInput && nodeId && flowId && (
        <div data-input-row data-input-name="signingSecret" data-testid="signing-secret-block" className="flex flex-col gap-1">
          <SigningSecretBlock key={nodeId} orgId={organizationId} flowId={flowId} vertexId={nodeId} componentId={manifest.componentId} readOnly={readOnly} />
        </div>
      )}

      {isWebhookTrigger && (
        <p className="text-[10px] leading-snug text-muted-fg" data-testid="webhook-auth-idempotency-note">
          {t('input.webhook.authAndIdempotency')}
        </p>
      )}

      {providesSigningSecret && nodeId && flowId && <RecentDeliveries key={nodeId} orgId={organizationId} flowId={flowId} vertexId={nodeId} />}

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
            const existing = textShownBy(manifest.inputs.find((i) => i.name === inputName), data[inputName]);
            if (existing === undefined) {
              setReplacement({ inputName, expr });
              return;
            }
            const caret = pickerState.caretOffset;
            const next = existing.slice(0, caret) + expr + existing.slice(caret);
            onChange(inputName, next);
          }}
          orgId={organizationId}
          flowId={flowId ?? ''}
        />
      )}
      <DangerConfirmDialog
        open={replacement !== null}
        onClose={() => setReplacement(null)}
        onConfirm={() => {
          if (replacement) onChange(replacement.inputName, replacement.expr);
          setReplacement(null);
        }}
        title={t('input.replaceValue.title')}
        description={t('input.replaceValue.body')}
        confirmLabel={t('input.replaceValue.confirm')}
        cancelLabel={t('input.replaceValue.cancel')}
      />
    </div>
  );
}
