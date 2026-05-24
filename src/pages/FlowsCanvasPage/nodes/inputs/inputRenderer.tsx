import type { ReactNode } from 'react';
import type { InputDefinitionDTO, DropdownInputDTO, StringInputDTO, MultilineStringInputDTO, TabInputDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import type { JsonSchemaInputDTO } from '@kineticflux/shared-dto/dist/components/llm-extract/json-schema-input.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

/**
 * Mirror of runner/src/triggers/webhook/webhook.trigger.ts WEBHOOK_CURL_EXAMPLE_HMAC.
 * The runner manifest is the source of truth for the API_KEY variant (sent
 * as the input's default value); when the canvas's `requireSignature`
 * toggle is on, the renderer swaps to this HMAC variant. Keep the two in
 * sync — both should change whenever the on-the-wire shape changes.
 */
const WEBHOOK_CURL_EXAMPLE_HMAC =
  "SIG=$(printf %s 'YOUR_PAYLOAD' | openssl dgst -sha256 -hmac \"$API_KEY\" -hex | awk '{print $NF}')\ncurl --location -X POST '{{backendUrl}}/webhooks/{{flowId}}/{{triggerId}}' \\\n  --header 'Content-Type: application/json' \\\n  --header \"X-Kf-Signature: sha256=$SIG\" \\\n  --data-binary 'YOUR_PAYLOAD'";
import { StringInput } from './StringInput';
import { MultilineStringInput } from './MultilineStringInput';
import { BooleanInput } from './BooleanInput';
import { IntegerInput } from './IntegerInput';
import { DropdownInput } from './DropdownInput';
import { MultiselectInput } from './MultiselectInput';
import { TabInput } from './TabInput';
import { DataInput } from './DataInput';
import { SecretInput } from './SecretInput';
import { SecretFileInput } from './SecretFileInput';
import { ConnectorInstanceInput } from './ConnectorInstanceInput';
import { DataMapperConfigInput } from './DataMapperConfigInput';
import { JsonSchemaInput } from './JsonSchemaInput';

/**
 * Substitute `{{backendUrl}}` / `{{flowId}}` / `{{triggerId}}` placeholders
 * in a string value with the actual runtime context. Used by trigger nodes
 * (e.g. Webhook) whose endpoint URL + curl example are generated. Returns
 * the input unchanged when no placeholders or no context provided.
 */
function substitutePlaceholders(
  value: unknown,
  placeholders: { backendUrl?: string; flowId?: string; triggerId?: string } | undefined,
): unknown {
  if (typeof value !== 'string' || !placeholders) return value;
  return value
    .replace(/\{\{backendUrl\}\}/g, placeholders.backendUrl ?? '{{backendUrl}}')
    .replace(/\{\{flowId\}\}/g, placeholders.flowId ?? '{{flowId}}')
    .replace(/\{\{triggerId\}\}/g, placeholders.triggerId ?? '{{triggerId}}');
}

export function renderInput(
  input: InputDefinitionDTO,
  value: unknown,
  onChange: (v: unknown) => void,
  organizationId: string,
  ctx?: {
    nodeData: Record<string, unknown>;
    componentName: string;
    /** Substituted into string/multilineString values at render time when the
     *  input declares readOnly: true (so the user sees the live URL). */
    placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
    /** When set, replaces the rendered value of the `apiKey` input on the
     *  `webhook_trigger` component with the cached plaintext secret.
     *  When undefined, the field renders empty with a masked placeholder. */
    webhookSecret?: string;
    /** Slot rendered adjacent to the apiKey input on the webhook trigger.
     *  Used by NodeInputForm to inject the RotateApiKeyButton without dragging
     *  flowId/orgId into the renderer itself. */
    rotateSlot?: ReactNode;
    /** Translated placeholder for the masked webhook secret field. Callers
     *  resolve this via useTranslation so renderInput stays hook-free. */
    webhookSecretPlaceholder?: string;
    /**
     * When provided, DROPDOWN inputs use this callback for auto-corrections
     * (value not in option list → reset to first option) instead of `onChange`.
     * Callers that track dirty state should supply this so system-driven
     * normalizations do not falsely mark the canvas as having unsaved edits.
     * Falls back to `onChange` when omitted.
     */
    onNormalize?: (v: unknown) => void;
  },
): ReactNode {
  switch (input.type) {
    case InputTypeENUM.STRING: {
      const sDef = input as StringInputDTO;
      // Fall back to the DTO's default `value` when the node hasn't stored
      // anything for this input yet (e.g. an auto-computed Webhook endpoint
      // URL that the user never typed). Then substitute {{backendUrl}} etc.
      // for readOnly fields.
      const rawValue = value !== undefined && value !== null && value !== ''
        ? value
        : sDef.value;
      const effectiveValue = sDef.readOnly ? substitutePlaceholders(rawValue, ctx?.placeholders) : rawValue;
      return (
        <StringInput
          value={effectiveValue}
          onChange={onChange as (v: string) => void}
          readOnly={sDef.readOnly}
          copyButton={sDef.copyButton}
        />
      );
    }
    case InputTypeENUM.MULTILINE_STRING: {
      const mDef = input as MultilineStringInputDTO;
      const isWebhookApiKey = ctx?.componentName === 'webhook_trigger' && mDef.name === 'apiKey';
      if (isWebhookApiKey) {
        // Webhook trigger apiKey is a reveal-once secret. The cached
        // plaintext (if any) comes from ctx.webhookSecret — written by the
        // canvas-scoped WebhookSecretCacheContext after Save or Rotate.
        // When the cache is empty, the field is blank with a masked
        // placeholder hint; Rotate is the only way to re-reveal.
        const cached = ctx?.webhookSecret;
        return (
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <MultilineStringInput
                value={cached ?? ''}
                placeholder={cached ? undefined : (ctx?.webhookSecretPlaceholder ?? '•••••• (hidden — click Rotate to reveal a new one)')}
                onChange={onChange as (v: string) => void}
                readOnly
                copyButton={!!cached}
              />
            </div>
            {ctx?.rotateSlot}
          </div>
        );
      }
      // Webhook trigger curl example: swap between the API_KEY and HMAC
      // variants based on the canvas's `requireSignature` toggle. The
      // manifest ships the API_KEY string as the default value; the HMAC
      // string lives in this file (kept in sync with the runner manifest).
      const isWebhookCurl = ctx?.componentName === 'webhook_trigger' && mDef.name === 'curlExample';
      if (isWebhookCurl) {
        const requireSig = ctx?.nodeData?.requireSignature === true;
        const rawValue = requireSig ? WEBHOOK_CURL_EXAMPLE_HMAC : (mDef.value ?? '');
        const effectiveValue = substitutePlaceholders(rawValue, ctx?.placeholders);
        return (
          <MultilineStringInput
            value={effectiveValue}
            onChange={onChange as (v: string) => void}
            readOnly
            copyButton
          />
        );
      }
      const rawValue = value !== undefined && value !== null && value !== ''
        ? value
        : mDef.value;
      const effectiveValue = mDef.readOnly ? substitutePlaceholders(rawValue, ctx?.placeholders) : rawValue;
      return (
        <MultilineStringInput
          value={effectiveValue}
          onChange={onChange as (v: string) => void}
          readOnly={mDef.readOnly}
          copyButton={mDef.copyButton}
        />
      );
    }
    case InputTypeENUM.BOOLEAN:
      return <BooleanInput value={value} onChange={onChange as (v: boolean) => void} />;
    case InputTypeENUM.INTEGER:
      return <IntegerInput value={value} onChange={onChange as (v: number | undefined) => void} />;
    case InputTypeENUM.DROPDOWN: {
      const dropDef = input as DropdownInputDTO;
      return (
        <DropdownInput
          def={dropDef}
          value={typeof value === 'string' ? value : (dropDef.value ?? '')}
          onChange={(v) => onChange(v)}
          onNormalize={ctx?.onNormalize ? (v) => ctx.onNormalize!(v) : undefined}
          nodeData={ctx?.nodeData ?? {}}
          orgId={organizationId}
          componentName={ctx?.componentName ?? ''}
        />
      );
    }
    case InputTypeENUM.MULTISELECT:
      return <MultiselectInput options={input.options} value={value} onChange={onChange as (v: string[]) => void} />;
    case InputTypeENUM.TAB: {
      const tabDef = input as TabInputDTO;
      return (
        <TabInput
          options={tabDef.options}
          value={typeof value === 'string' ? value : (tabDef.value ?? '')}
          onChange={onChange as (v: string) => void}
        />
      );
    }
    case InputTypeENUM.DATA:
      return <DataInput value={value} onChange={onChange} />;
    case InputTypeENUM.DATA_MAPPER_CONFIG:
      return (
        <DataMapperConfigInput
          value={value as DataMapperConfigDTO | undefined}
          onChange={onChange as (v: DataMapperConfigDTO) => void}
        />
      );
    case InputTypeENUM.JSON_SCHEMA:
      return (
        <JsonSchemaInput
          input={input as JsonSchemaInputDTO}
          value={(value ?? {}) as object}
          onChange={onChange as (v: object) => void}
        />
      );
    case InputTypeENUM.SECRET:
      return <SecretInput organizationId={organizationId} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.SECRET_FILE:
      return <SecretFileInput organizationId={organizationId} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.CONNECTOR_INSTANCE: {
      const ciDef = input as { vendor?: string };
      return (
        <ConnectorInstanceInput
          orgId={organizationId}
          vendor={ciDef.vendor ?? ''}
          value={typeof value === 'string' ? value : ''}
        />
      );
    }
    case InputTypeENUM.HANDLE:
      return null;
    default:
      // TABLE and any future types not yet handled → no form element
      return null;
  }
}
