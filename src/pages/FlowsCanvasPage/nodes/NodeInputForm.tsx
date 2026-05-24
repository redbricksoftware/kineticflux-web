import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { useWebhookSecret, useWebhookPollingKey } from '../WebhookSecretCacheContext';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { RotatePollingKeyButton } from '../RotatePollingKeyButton';
import { isInputActive } from '../canvasHelpers';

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
}

type InputWithAuth = InputDefinitionDTO & { auth?: { scope?: string } };

function isConnectorAuthInput(input: InputDefinitionDTO): boolean {
  return (input as InputWithAuth).auth?.scope === 'connector';
}

export function NodeInputForm({ manifest, data, organizationId, errors, incomingByInput, placeholders, nodeId, flowId, onChange, onNormalize, onUpstreamSelect }: Props) {
  const { t } = useTranslation('canvas');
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

  if (isManualTrigger) {
    return (
      <div data-input-form className="flex flex-col gap-2 px-2.5 py-2 border-b border-border">
        <p className="text-sm text-muted-foreground py-2">
          {t('input.manualTrigger.info')}
        </p>
      </div>
    );
  }

  return (
    <div data-input-form className="flex flex-col gap-2 px-2.5 py-2 border-b border-border">
      {visible.map((input) => {
        const incoming = incomingByInput?.get(input.name);
        const isApiKey = isWebhookTrigger && input.name === 'apiKey';
        const rotateSlot = isApiKey && nodeId && flowId
          ? <RotateApiKeyButton orgId={organizationId} flowId={flowId} vertexId={nodeId} />
          : undefined;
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
              <RotatePollingKeyButton orgId={organizationId} flowId={flowId} vertexId={nodeId} />
            </div>
          </InputRow>
        </div>
      )}
    </div>
  );
}
