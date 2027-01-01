import type { ReactNode } from 'react';
import type { InputDefinitionDTO, DropdownInputDTO, StringInputDTO, MultilineStringInputDTO, TabInputDTO, ConnectorInstanceInputDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { JsonSchemaInputDTO } from '@kineticflux/shared-dto/components/llm-extract/json-schema-input.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';

/**
 * Mirror of runner/src/triggers/webhook/webhook.trigger.ts WEBHOOK_CURL_EXAMPLE_HMAC.
 * The runner manifest is the source of truth for the API_KEY variant (sent
 * as the input's default value); when the canvas's `requireSignature`
 * toggle is on, the renderer swaps to this HMAC variant. Keep the two in
 * sync — both should change whenever the on-the-wire shape changes.
 */
const WEBHOOK_CURL_EXAMPLE_HMAC =
  "TS=$(date +%s)\nSIG=$(printf %s \"$TS.YOUR_PAYLOAD\" | openssl dgst -sha256 -hmac \"$API_KEY\" -hex | awk '{print $NF}')\ncurl --location -X POST '{{backendUrl}}/webhooks/{{flowId}}/{{triggerId}}' \\\n  --header 'Content-Type: application/json' \\\n  --header \"X-Kf-Timestamp: $TS\" \\\n  --header \"X-Kf-Signature: sha256=$SIG\" \\\n  --data-binary 'YOUR_PAYLOAD'";
import { holdsHiddenValue } from '@/lib/hiddenBySvc';
import { HiddenValue, HiddenValueToReplace } from './HiddenValue';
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
import { StepConnectorInstanceField } from './StepConnectorInstanceField';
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
  unsavedTriggerIdToken?: string,
): unknown {
  if (typeof value !== 'string' || !placeholders) return value;
  return value
    .replace(/\{\{backendUrl\}\}/g, placeholders.backendUrl ?? '{{backendUrl}}')
    .replace(/\{\{flowId\}\}/g, placeholders.flowId ?? '{{flowId}}')
    .replace(/\{\{triggerId\}\}/g, placeholders.triggerId ?? unsavedTriggerIdToken ?? '{{triggerId}}');
}

interface RenderContext {
  nodeData: Record<string, unknown>;
  componentName: string;
  componentId: string;
  nodeId?: string;
  stepLabel?: string;
  focusToken?: number;
  onAssignVertex?: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
  /** Substituted into string/multilineString values at render time when the
   *  input declares readOnly: true (so the user sees the live URL). */
  placeholders?: { backendUrl?: string; flowId?: string; triggerId?: string };
  /** Placeholder shown for read-only URL inputs before a trigger id exists (unsaved node). */
  unsavedTriggerPlaceholder?: string;
  /** Token substituted for `{{triggerId}}` in multiline cURL examples before save. */
  unsavedTriggerIdToken?: string;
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
  /** Called when a masked webhook secret is revealed or copied. */
  onWebhookSecretSeen?: () => void;
  /**
   * When provided, DROPDOWN inputs use this callback for auto-corrections
   * (value not in option list → reset to the default) instead of `onChange`.
   * Callers that track dirty state should supply this so system-driven
   * normalizations do not falsely mark the canvas as having unsaved edits.
   * Falls back to `onChange` when omitted.
   */
  onNormalize?: (v: unknown) => void;
  /** Shows the value and takes no change. */
  readOnly?: boolean;
  /** Optional localized display labels for dropdown options (wire value stays unchanged). */
  optionLabels?: Readonly<Record<string, string>>;
}

/** These show their content without being editable, so that it can be read and copied. */
const READABLE_WITHOUT_EDITING = new Set<InputTypeENUM>([InputTypeENUM.DATA, InputTypeENUM.JSON_SCHEMA, InputTypeENUM.DATA_MAPPER_CONFIG]);
const ignore = () => {};

export function renderInput(
  input: InputDefinitionDTO,
  value: unknown,
  onChange: (v: unknown) => void,
  organizationId: string,
  ctx?: RenderContext,
): ReactNode {
  const readOnly = ctx?.readOnly ?? false;
  const editor = renderEditor(input, value, readOnly ? ignore : onChange, organizationId, ctx?.readOnly ? { ...ctx, onNormalize: ignore } : ctx);
  const isHidden = holdsHiddenValue(value);
  if (editor === null && !(readOnly && isHidden)) return null;
  const showsOnly = READABLE_WITHOUT_EDITING.has(input.type) || ('readOnly' in input && input.readOnly) || ctx?.webhookSecretPlaceholder !== undefined;
  // The same elements in each case: the field keeps its focus, and the text that was typed in it and
  // not stored yet when the canvas becomes read-only (web-924-05).
  const field = (
    <fieldset role="presentation" disabled={readOnly && !showsOnly} className={readOnly && !showsOnly ? 'min-w-0' : 'contents'}>
      {editor}
    </fieldset>
  );
  // Only people who may not edit get marks in place of credentials.
  if (readOnly && isHidden) return <HiddenValue value={value}>{field}</HiddenValue>;
  return <>{field}{isHidden && <HiddenValueToReplace />}</>;
}

function renderEditor(
  input: InputDefinitionDTO,
  value: unknown,
  onChange: (v: unknown) => void,
  organizationId: string,
  ctx?: RenderContext,
): ReactNode {
  switch (input.type) {
    case InputTypeENUM.STRING: {
      const sDef = input as StringInputDTO;
      // Fall back to the DTO's default `value` only when the node has never
      // stored anything for this input (undefined/null = unset). An explicit
      // empty string is a deliberate user clearing and must NOT be overridden
      // by the manifest default (was: `value !== ''` — snapped cleared fields
      // back to their default, losing the intentional edit).
      const rawValue = value !== undefined && value !== null
        ? value
        : sDef.value;
      const awaitsTriggerId =
        Boolean(sDef.readOnly) &&
        typeof rawValue === 'string' &&
        rawValue.includes('{{triggerId}}') &&
        !ctx?.placeholders?.triggerId &&
        Boolean(ctx?.unsavedTriggerPlaceholder);
      const effectiveValue = awaitsTriggerId
        ? ''
        : sDef.readOnly
          ? substitutePlaceholders(rawValue, ctx?.placeholders, ctx?.unsavedTriggerIdToken)
          : rawValue;
      return (
        <StringInput
          value={effectiveValue}
          onChange={onChange as (v: string) => void}
          readOnly={sDef.readOnly}
          copyButton={awaitsTriggerId ? false : sDef.copyButton}
          placeholder={awaitsTriggerId ? ctx?.unsavedTriggerPlaceholder : undefined}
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
                placeholder={cached ? undefined : ctx?.webhookSecretPlaceholder}
                onChange={onChange as (v: string) => void}
                readOnly
                copyButton={!!cached}
                maskedSecret={!!cached}
                onReveal={ctx?.onWebhookSecretSeen}
                onCopy={ctx?.onWebhookSecretSeen}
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
        const effectiveValue = substitutePlaceholders(rawValue, ctx?.placeholders, ctx?.unsavedTriggerIdToken);
        return (
          <MultilineStringInput
            value={effectiveValue}
            onChange={onChange as (v: string) => void}
            readOnly
            copyButton
          />
        );
      }
      // Same policy as STRING: fall back to manifest default only when unset
      // (undefined/null). Explicit empty string is a deliberate user clearing.
      const rawValue = value !== undefined && value !== null
        ? value
        : mDef.value;
      const effectiveValue = mDef.readOnly
        ? substitutePlaceholders(rawValue, ctx?.placeholders, ctx?.unsavedTriggerIdToken)
        : rawValue;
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
      return <BooleanInput value={value ?? input.value} onChange={onChange as (v: boolean) => void} />;
    case InputTypeENUM.INTEGER:
      return <IntegerInput value={value} placeholder={input.value === undefined ? undefined : String(input.value)} onChange={onChange as (v: number | undefined) => void} />;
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
          componentId={ctx?.componentId ?? ''}
          optionLabels={ctx?.optionLabels}
        />
      );
    }
    case InputTypeENUM.MULTISELECT:
      return <MultiselectInput options={input.options} value={value ?? input.value} onChange={onChange as (v: string[]) => void} />;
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
    case InputTypeENUM.DATA_MAPPER_CONFIG: {
      // The outer onChange is (v: unknown) => void; we narrow to the typed DTO
      // here at the dispatch boundary rather than casting at every call site.
      function onDataMapperChange(v: DataMapperConfigDTO) { onChange(v); }
      return (
        <DataMapperConfigInput
          value={value as DataMapperConfigDTO | undefined}
          onChange={onDataMapperChange}
          onSilentSync={ctx?.onNormalize ? (v) => ctx.onNormalize!(v) : undefined}
        />
      );
    }
    case InputTypeENUM.JSON_SCHEMA: {
      const jsonSchemaDef = input as JsonSchemaInputDTO;
      function onJsonSchemaChange(v: object) { onChange(v); }
      return (
        <JsonSchemaInput
          input={jsonSchemaDef}
          value={(value ?? {}) as object}
          onChange={onJsonSchemaChange}
        />
      );
    }
    case InputTypeENUM.SECRET:
      return <SecretInput organizationId={organizationId} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.SECRET_FILE:
      return <SecretFileInput organizationId={organizationId} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.CONNECTOR_INSTANCE: {
      const ciDef = input as ConnectorInstanceInputDTO;
      const optional = ciDef.required === false;
      if (ctx?.onAssignVertex && ctx.nodeId) {
        return (
          <StepConnectorInstanceField
            orgId={organizationId}
            nodeId={ctx.nodeId}
            vendor={ciDef.vendor ?? ''}
            stepLabel={ctx.stepLabel ?? ctx.componentName}
            label={ciDef.displayName ?? ciDef.name}
            value={typeof value === 'string' ? value : ''}
            optional={optional}
            readOnly={ctx.readOnly}
            focusToken={ctx.focusToken}
            onAssignVertex={ctx.onAssignVertex}
          />
        );
      }
      return (
        <ConnectorInstanceInput
          orgId={organizationId}
          vendor={ciDef.vendor ?? ''}
          value={typeof value === 'string' ? value : ''}
          nodeId={ctx?.nodeId}
          inputName={ciDef.name}
          optional={optional}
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
