import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { useWebhookSecret, useWebhookPollingKey } from '../WebhookSecretCacheContext';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { RotatePollingKeyButton } from '../RotatePollingKeyButton';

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
  authenticationSelector?: {
    inputName: string;
    selectedProfileId: string;
    options: ReadonlyArray<{ profileId: string; name: string }>;
    onSelect: (profileId: string) => void;
  };
  readOnly?: boolean;
  onChange: (inputName: string, value: unknown) => void;
  onUpstreamSelect?: (upstreamNodeId: string) => void;
}

export function NodeInputForm({ manifest, data, organizationId, errors, incomingByInput, placeholders, nodeId, flowId, authenticationSelector, readOnly = false, onChange, onUpstreamSelect }: Props) {
  const visible = manifest.inputs.filter(
    (i: InputDefinitionDTO) => !('advanced' in i && i.advanced === true),
  );
  // Webhook trigger gets two reveal blocks: signing secret (existing apiKey input)
  // and polling API key (new block rendered after the main input list).
  const isWebhookTrigger = manifest.componentId === 'generic.webhook_trigger';
  const webhookSecret = useWebhookSecret(nodeId ?? '');
  const webhookPollingKey = useWebhookPollingKey(nodeId ?? '');
  return (
    <div data-input-form className="flex flex-col gap-2 px-2.5 py-2 border-b border-zinc-100">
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
              {authenticationSelector && authenticationSelector.inputName === input.name ? (
                <select
                  aria-label="Authentication"
                  className="w-full rounded border border-input bg-background px-2 py-1 text-sm"
                  value={authenticationSelector.selectedProfileId}
                  disabled={readOnly}
                  onChange={(e) => {
                    if (readOnly) return;
                    authenticationSelector.onSelect(e.target.value);
                  }}
                >
                  {authenticationSelector.options.map((option) => (
                    <option key={option.profileId} value={option.profileId}>
                      {option.name}
                    </option>
                  ))}
                </select>
              ) : (
                renderInput(input, data[input.name], (v) => onChange(input.name, v), organizationId, {
                  nodeData: data,
                  componentName: manifest.name,
                  placeholders,
                  webhookSecret: isApiKey ? webhookSecret : undefined,
                  rotateSlot,
                })
              )}
            </InputRow>
          </div>
        );
      })}

      {/* Polling API key reveal block — only for webhook trigger nodes */}
      {isWebhookTrigger && nodeId && flowId && (
        <div data-input-row data-input-name="pollingApiKey" className="flex flex-col gap-1">
          <InputRow
            label="Polling API key"
            required={false}
            info="Send as X-Api-Key on GET /webhooks/:flowId/:triggerId/runs/:flowRunId"
          >
            <div className="flex flex-col gap-1">
              {webhookPollingKey ? (
                <textarea
                  readOnly
                  value={webhookPollingKey}
                  rows={2}
                  className="w-full resize-none rounded border border-input bg-muted px-2 py-1 text-xs font-mono"
                  aria-label="Polling API key"
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  Not yet generated. Click Rotate to mint one.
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
