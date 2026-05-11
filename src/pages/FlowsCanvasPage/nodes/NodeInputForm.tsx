import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputRow } from './inputs/InputRow';
import { renderInput } from './inputs/inputRenderer';
import { useWebhookSecret } from '../WebhookSecretCacheContext';
import { RotateApiKeyButton } from '../RotateApiKeyButton';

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
  /** Owning flow id — needed by RotateApiKeyButton. */
  flowId?: string;
  onChange: (inputName: string, value: unknown) => void;
  onUpstreamSelect?: (upstreamNodeId: string) => void;
}

export function NodeInputForm({ manifest, data, organizationId, errors, incomingByInput, placeholders, nodeId, flowId, onChange, onUpstreamSelect }: Props) {
  const visible = manifest.inputs.filter(
    (i: InputDefinitionDTO) => !('advanced' in i && i.advanced === true),
  );
  // Webhook trigger gets a reveal-once apiKey: cached plaintext (from the
  // canvas-scoped WebhookSecretCacheContext) renders directly into the
  // MultilineStringInput; a Rotate button sits beside it to invalidate the
  // current key + regenerate a new one. Other components are unaffected.
  const isWebhookTrigger = manifest.componentId === 'generic.webhook_trigger';
  const webhookSecret = useWebhookSecret(nodeId ?? '');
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
              {renderInput(input, data[input.name], (v) => onChange(input.name, v), organizationId, {
                nodeData: data,
                componentName: manifest.name,
                placeholders,
                webhookSecret: isApiKey ? webhookSecret : undefined,
                rotateSlot,
              })}
            </InputRow>
          </div>
        );
      })}
    </div>
  );
}
