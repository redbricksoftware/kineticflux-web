import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, Paperclip } from 'lucide-react';
import { ConnectorEnvironmentENUM, CredentialTestStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { ConnectorAuthTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type {
  CredentialFieldDTO,
  CredentialSchemaDTO,
} from '@kineticflux/shared-dto/connectors/credential-schema.dto';
import type {
  ConnectorInstanceRowDTO,
  CreateConnectorInstanceDTO,
  UpdateConnectorInstanceDTO,
} from '@/api/connectors';
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogActions,
  Input,
  Select,
  PrimaryButton,
  SecondaryButton,
  CancelButton,
  Checkbox,
  CompactDescription,
  CompactField,
  CompactLabel,
  NumberInput,
  readNumber,
} from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { isSafeHelpUrl } from '@/lib/isSafeSignedUrl';
import { messageFor, refusedPropertyOf, structuredServerCodeOf } from '@/lib/httpError';
import { signInStateOf } from '@/lib/signInState';
import { useCatalog } from '@/api/connectors/useCatalog';
import { useCreateConnectorInstance } from '@/api/connectors/useCreateConnectorInstance';
import { ConnectAgain } from './ConnectAgain';
import { changedAddressFields, reentryRefusalOf, type ReentryRefusal } from './newAddress';
import { useCredentialSchema } from './hooks/useCredentialSchema';
import { useTestCredentials } from './hooks/useTestCredentials';
import { useUpdateConnectorInstanceForVendor } from './hooks/useUpdateConnectorInstanceForVendor';

interface Props {
  vendor: string;
  orgId: string;
  mode: 'create' | 'edit';
  existingInstance?: ConnectorInstanceRowDTO;
  requiredBy?: string;
  onClose: () => void;
  onSaved: (instance: ConnectorInstanceRowDTO) => void;
  /**
   * When true, the modal renders ONLY its body + footer (no outer <Dialog> /
   * <DialogContent> wrappers). The caller is responsible for hosting the
   * content inside its own dialog shell. Used by Settings → Connectors so the
   * existing ConnectorInstanceFormDialog can wrap the canvas-side modal and
   * present the same credential UX.
   *
   * The dialog title is still rendered as a header inside the body so callers
   * without their own visible title still get one. If the caller already
   * provides a title, set `hideHeader` as well.
   */
  noDialogShell?: boolean;
  /** When true, suppresses the in-body title row (only meaningful with `noDialogShell`). */
  hideHeader?: boolean;
}

// Field types whose values are SECRET (never echoed back from svc).
// In edit mode these render with an empty value + a "leave blank to keep" placeholder.
const SECRET_FIELD_TYPES: ReadonlySet<CredentialFieldDTO['type']> = new Set([
  'password',
  'pem',
  'file',
]);

// Field types that surface a file-upload affordance instead of a text input.
const FILE_FIELD_TYPES: ReadonlySet<CredentialFieldDTO['type']> = new Set(['pem', 'file']);

// Hard cap on uploaded credential files (PEM keys, service-account JSON, etc.).
// These are small text artifacts; anything past this is almost certainly a
// mis-selected file and reading it would block the UI / bloat the payload.
// Exported so the too-large toast's copy and its test both read the cap from
// here instead of restating it.
export const MAX_CREDENTIAL_FILE_BYTES = 256 * 1024;

/** The field that a refusal of svc is about, by its code. */
const REFUSED_FIELD: Readonly<Record<string, string | undefined>> = { ZUORA_BASE_URL_INVALID: 'baseUrl' };

function isSecretField(field: CredentialFieldDTO): boolean {
  return SECRET_FIELD_TYPES.has(field.type);
}

function isFileField(field: CredentialFieldDTO): boolean {
  return FILE_FIELD_TYPES.has(field.type);
}

/**
 * Returns true if `field` should be visible given the current form values.
 *
 * A field with no `requiredWhen` is always visible. When `requiredWhen` is set,
 * the field is visible only if the named sibling field's value matches `equals`
 * (single string) or any value in the `equals` array.
 */
function isFieldVisible(field: CredentialFieldDTO, fieldValues: Record<string, string>): boolean {
  if (!field.requiredWhen) return true;
  const { fieldKey, equals } = field.requiredWhen;
  const currentValue = fieldValues[fieldKey] ?? '';
  if (Array.isArray(equals)) {
    return equals.includes(currentValue);
  }
  return currentValue === equals;
}

interface FieldInputProps {
  field: CredentialFieldDTO;
  value: string;
  onChange: (v: string) => void;
  // In edit mode secret fields render empty with a "leave blank" placeholder.
  secretEditPlaceholder?: string;
  editMode: boolean;
  /** What stands below the field: why its secret is needed again, or whose secrets are. */
  note?: string;
  invalid?: boolean;
  /** Why svc refused the value. */
  error?: string;
}

/** Below a field, and read with it: Headless UI describes the control by it. */
function Note({ children }: { children: string }) {
  return (
    <CompactDescription role="status" className="text-xs text-amber-700 dark:text-amber-400">
      {children}
    </CompactDescription>
  );
}

function CredentialFieldInput({
  field,
  value,
  onChange,
  secretEditPlaceholder,
  editMode,
  note,
  invalid,
  error,
}: FieldInputProps) {
  const { t } = useTranslation('canvas');
  const pushAlert = useAlertStore((s) => s.push);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const inputId = `cred-field-${field.key}`;

  // Select field — render a <select> with the provided options.
  // If options is absent or empty, render nothing (runtime no-op as documented).
  if (field.type === 'select') {
    if (!field.options || field.options.length === 0) return null;
    return (
      <CompactField>
        <CompactLabel className="text-sm font-medium">
          {field.displayName}
          {field.required ? ' *' : ''}
        </CompactLabel>
        {field.info ? <CompactDescription className="text-xs text-muted-fg">{field.info}</CompactDescription> : null}
        <Select
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t('auth.modal.selectPrompt')}</option>
          {field.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
        {note && <Note>{note}</Note>}
      </CompactField>
    );
  }

  if (isFileField(field)) {
    const onFile = async (file: File) => {
      // Cap before reading — an oversized (likely mis-selected) file should
      // never hit file.text(), which would block the thread on a large buffer.
      if (file.size > MAX_CREDENTIAL_FILE_BYTES) {
        pushAlert({
          variant: 'error',
          // The unit lives in the translated string (fr says "Ko"), so only the
          // number crosses the interpolation boundary.
          title: t('auth.modal.fileTooLarge', { maxKb: MAX_CREDENTIAL_FILE_BYTES / 1024 }),
        });
        return;
      }
      let text: string;
      try {
        text = await file.text();
      } catch {
        // A read failure (permissions, transient FS error) must surface a
        // localized toast rather than reject unhandled and leave the field
        // half-set. Filename is only committed after a successful read.
        pushAlert({ variant: 'error', title: t('auth.modal.fileReadFailed') });
        return;
      }
      onChange(text);
      setFileName(file.name);
    };
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-sm font-medium">
          {field.displayName}
          {field.required ? ' *' : ''}
        </label>
        {field.info ? <p className="text-xs text-muted-fg">{field.info}</p> : null}
        {/* eslint-disable-next-line no-restricted-syntax -- hidden file input; no intent file-upload component exists */}
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          className="hidden"
          accept={field.accept?.join(',')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (fileInputRef.current) fileInputRef.current.value = '';
            if (f) void onFile(f);
          }}
        />
        {fileName ? (
          <div className="flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs">
            <Paperclip size={12} aria-hidden="true" />
            <span className="truncate">{fileName}</span>
            <SecondaryButton
              type="button"
              className="ml-auto"
              onClick={() => {
                setFileName(null);
                onChange('');
              }}
            >
              {t('auth.modal.replaceFile')}
            </SecondaryButton>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-fg">
            <span>
              {editMode && isSecretField(field)
                ? secretEditPlaceholder
                : t('auth.modal.fileNone')}
            </span>
            <SecondaryButton
              type="button"
              aria-describedby={note ? `${inputId}-note` : undefined}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={12} aria-hidden="true" />
              {t('auth.modal.uploadFile')}
            </SecondaryButton>
          </div>
        )}
        {note && (
          <p id={`${inputId}-note`} role="status" className="text-xs text-amber-700 dark:text-amber-400">
            {note}
          </p>
        )}
      </div>
    );
  }

  const inputType =
    field.type === 'password'
      ? 'password'
      : field.type === 'url'
        ? 'url'
        : 'text';

  if (field.type === 'number') {
    return (
      <CompactField>
        <CompactLabel className="text-sm font-medium">
          {field.displayName}
          {field.required ? ' *' : ''}
        </CompactLabel>
        {field.info ? <CompactDescription className="text-xs text-muted-fg">{field.info}</CompactDescription> : null}
        <NumberInput
          invalid={invalid}
          autoComplete="off"
          value={readNumber(value)}
          onChange={(v) => onChange(v === undefined ? '' : String(v))}
        />
        {note && <Note>{note}</Note>}
      </CompactField>
    );
  }

  return (
    <CompactField>
      <CompactLabel className="text-sm font-medium">
        {field.displayName}
        {field.required ? ' *' : ''}
      </CompactLabel>
      {field.info ? <CompactDescription className="text-xs text-muted-fg">{field.info}</CompactDescription> : null}
      <Input
        type={inputType}
        invalid={invalid || !!error}
        // These are vendor connector secrets, never the user's account login.
        // "new-password" stops password managers from autofilling a saved login
        // into the field (which would leak the user's credential to the vendor);
        // "off" keeps non-secret connector fields out of unrelated autofill.
        autoComplete={inputType === 'password' ? 'new-password' : 'off'}
        value={value}
        placeholder={editMode && isSecretField(field) ? secretEditPlaceholder : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && (
        <CompactDescription role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </CompactDescription>
      )}
      {note && <Note>{note}</Note>}
    </CompactField>
  );
}

/**
 * Coerce schema-defined field values to the JSON shape svc expects. Numeric
 * fields (`type: 'number'`) ship as `Number`; everything else stays a string.
 *
 * We keep `fieldValues` as `Record<string, string>` in form state (the input
 * controls all bind to string) and coerce here at the API boundary — both
 * Save and Test paths funnel through this helper.
 *
 * Empty numeric input → field omitted from the payload (so svc sees no `port`
 * key rather than `0` or `NaN`).
 */
function coerceFieldValuesForApi(
  fields: ReadonlyArray<CredentialFieldDTO>,
  fieldValues: Record<string, string>,
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const f of fields) {
    const raw = fieldValues[f.key];
    if (raw === undefined || raw === '') continue;
    if (f.type === 'number') {
      const n = Number(raw);
      if (Number.isFinite(n)) out[f.key] = n; // Save and Test wait for one that can be used
      continue;
    }
    out[f.key] = raw;
  }
  return out;
}

export function CredentialModal({
  vendor,
  orgId,
  mode,
  existingInstance,
  requiredBy,
  onClose,
  onSaved,
  noDialogShell = false,
  hideHeader = false,
}: Props) {
  const { t, i18n } = useTranslation('canvas');
  const isEdit = mode === 'edit';

  const schemaQuery = useCredentialSchema(vendor);
  const catalogQuery = useCatalog();
  // In edit mode pass the instanceId so the hook routes to the vault-merge
  // endpoint (bug #21). Create mode leaves instanceId undefined → falls back
  // to the full-shape validate-then-test path (unchanged behaviour).
  const testMut = useTestCredentials(orgId, vendor, isEdit ? existingInstance?.connectorInstanceId : undefined);
  const createMut = useCreateConnectorInstance(orgId);
  const updateMut = useUpdateConnectorInstanceForVendor(
    orgId,
    vendor,
    existingInstance?.connectorInstanceId ?? '',
  );

  const schema: CredentialSchemaDTO | undefined = schemaQuery.data;

  const [name, setName] = useState(existingInstance?.name ?? '');
  const [environment, setEnvironment] = useState<ConnectorEnvironmentENUM>(
    existingInstance?.environment ?? ConnectorEnvironmentENUM.PRODUCTION,
  );
  // Field values keyed by CredentialFieldDTO.key.
  // In edit mode secret fields START empty (the user can leave them blank to keep existing).
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  // Sentinels for adjust-during-render prefill detection. They MUST start
  // undefined (not the current value): the schema comes from react-query and is
  // present on the very first render on a cache hit (reopening the modal for an
  // already-fetched vendor), so initializing to `schema` would skip the prefill
  // entirely — leaving edit-mode fields blank and regressing the bug #23
  // dirty-diff baseline. Starting undefined forces the first render that has a
  // schema to prefill; the inner guards keep it a once-per-load operation.
  const [prevPrefillSchema, setPrevPrefillSchema] = useState<typeof schema>(undefined);
  const [prevPrefillInstance, setPrevPrefillInstance] =
    useState<typeof existingInstance>(undefined);

  // Snapshot of non-secret field values as they were when the modal was opened in
  // edit mode (i.e. after prefill from existingInstance.metadata). Used by handleSave
  // to detect which non-secret fields the user actually changed, so we only send
  // the diff in credsJsonPatch — not every visible field regardless of whether the
  // user touched it. Without this, a Name-only edit would send the full non-secret
  // cred payload (e.g. authMode for SFTP), which svc correctly treats as a
  // discriminator touch and forces full SecretRef rotation (bug #23).
  // Stored as state (set once at prefill time) rather than a ref so it can be
  // written safely inside the adjust-during-render block.
  const [initialNonSecretCoerced, setInitialNonSecretCoerced] = useState<Record<string, string | number> | null>(null);

  // Result of a Test clicked in THIS modal session. Null until the user clicks
  // Test — never seeded from existingInstance, because this is the value that
  // rides along on Save. Seeding it re-asserted a stale VERIFIED whenever the
  // user rotated a secret without re-testing: svc does not clear the field on a
  // credsJson change, it applies whatever the PATCH carries, so the instance
  // kept a green "Verified" badge for a credential that had never been tested
  // (W4.4 review #34).
  const [sessionTestStatus, setSessionTestStatus] = useState<CredentialTestStatusENUM | null>(null);
  const [sessionTestReason, setSessionTestReason] = useState<string | null>(null);
  const [sessionTestedAt, setSessionTestedAt] = useState<string | null>(null);

  // True once the user has edited any credential field since the last Test (or
  // since the modal opened, when no Test has run). A test result describes the
  // exact values that were sent; the moment one changes, BOTH the in-session
  // result and the persisted one stop describing what is in the form. W4.4 #34
  // closed this for the persisted status on rotation; the in-session status had
  // the same hole — Test → paste a new secret → Save stamped VERIFIED onto
  // credentials that were never tested (roulette 2026-08-12-credentialmo-1-1).
  const [fieldsEditedSinceTest, setFieldsEditedSinceTest] = useState(false);

  // Display-only: falls back to the persisted result so reopening an edit modal
  // for an instance that already has a FAILED/VERIFIED result shows the badge
  // immediately, not only after a fresh in-modal Test click (CONNSAVE-SSRF T6b).
  // Suppressed entirely once a field is edited — otherwise clearing a fresh
  // FAILED result would uncover a stale persisted VERIFIED underneath it, which
  // reads as "this passed".
  // No lastTestReason equivalent exists server-side to seed from — it stays
  // null until a fresh Test runs; the failed-chip copy tolerates an empty reason.
  const displayTestStatus =
    sessionTestStatus ?? (fieldsEditedSinceTest ? null : (existingInstance?.lastTestStatus ?? null));

  // svc refused to use the stored secrets with another address, and says which to enter again.
  const [refusal, setRefusal] = useState<ReentryRefusal | null>(null);
  /** The optional secrets that the person goes on without. */
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());

  const saveError = createMut.error ?? updateMut.error;
  const refusedCode = structuredServerCodeOf(saveError);
  const refusedKey = refusedCode === 'CONNECTOR_HOST_NOT_ALLOWED' ? refusedPropertyOf(saveError) : REFUSED_FIELD[refusedCode ?? ''];
  // One that the form does not show gets its error in the footer.
  const refusedField = schema?.fields.some((f) => f.key === refusedKey && isFieldVisible(f, fieldValues)) ? refusedKey : undefined;

  const fieldsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = [...(fieldsRef.current?.querySelectorAll<HTMLElement>('[data-cred-field]') ?? [])].find((el) => el.dataset.credField === refusedField || refusal?.requiredFields.includes(el.dataset.credField!));
    first?.querySelector<HTMLElement>('input:not([type=file]), button')?.focus();
  }, [refusal, refusedField]);

  const setFieldValue = (key: string, v: string) => {
    if (changedAddressFields((schema?.fields ?? []).filter((f) => f.key === key), { [key]: fieldValues[key] ?? '' }, { [key]: v }).length > 0) {
      // What was asked for, and what the person chose to leave out, was for that address.
      setRefusal(null);
      setDropped(new Set());
    }
    if (key === refusedField) {
      createMut.reset();
      updateMut.reset();
    }
    setFieldValues((prev) => ({ ...prev, [key]: v }));
    // Note: `name` / `environment` deliberately do NOT invalidate — neither is
    // part of the credential that was tested.
    setSessionTestStatus(null);
    setSessionTestReason(null);
    setSessionTestedAt(null);
    setFieldsEditedSinceTest(true);
  };

  // Edit mode: pre-populate non-secret fields from existingInstance.metadata once the
  // schema has loaded. Secret fields start blank ("leave blank to keep existing").
  // Guard: only run when fieldValues is still empty to avoid overwriting user input.
  //
  // Adjust-during-render: detect when schema or existingInstance changes and apply
  // the prefill synchronously. Reading fieldValues directly during render means we
  // always see the current value — no stale-closure risk, no "re-run on keystroke".
  //
  // After setting the prefilled values, we also capture their coerced form in
  // initialNonSecretCoerced so handleSave can diff against them (bug #23 fix).
  //
  // NOTE — authMode prefill limitation (select-type discriminator fields):
  // For vendors like SFTP, authMode is stored in vaultJson (not metadata) because
  // splitCredsJson routes it there alongside the secret credentials. The modal only
  // has access to metadata on open, so authMode will NOT be pre-populated in edit
  // mode — the user must re-select their auth mode each time they open the edit dialog.
  // This is a known limitation for v1; a future improvement would be to mirror
  // non-secret select fields into metadata in svc's splitCredsJson, similar to how
  // host/port/fingerprint are mirrored for SFTP.
  if (schema !== prevPrefillSchema || existingInstance !== prevPrefillInstance) {
    setPrevPrefillSchema(schema);
    setPrevPrefillInstance(existingInstance);
    if (isEdit && schema && existingInstance && Object.keys(fieldValues).length === 0) {
      // The auth type is a column of the row, and no part of its metadata.
      const metadata: Record<string, unknown> = {
        ...existingInstance.metadata,
        ...(existingInstance.authType ? { authType: existingInstance.authType } : {}),
      };
      const prefill: Record<string, string> = {};
      for (const f of schema.fields) {
        if (isSecretField(f)) continue; // never prefill secret fields
        const v = metadata[f.key];
        if (typeof v === 'string' && v.length > 0) {
          prefill[f.key] = v;
        } else if (typeof v === 'number') {
          // Numeric metadata values (e.g. port) are stored as numbers; round-trip them
          // through string form so fieldValues stays Record<string, string>.
          prefill[f.key] = String(v);
        }
      }
      if (Object.keys(prefill).length > 0) {
        setFieldValues(prefill);
        // Snapshot the coerced form of the prefilled values so handleSave can diff
        // against them. Run through coerceFieldValuesForApi so the comparison is
        // type-stable (e.g. port "22" string → 22 number matches the coerced patch).
        const nonSecretFields = schema.fields.filter((f) => !isSecretField(f));
        setInitialNonSecretCoerced(coerceFieldValuesForApi(nonSecretFields, prefill));
      } else {
        // No prefill data — treat initial state as empty so every user-typed value
        // is treated as a change.
        setInitialNonSecretCoerced({});
      }
    }
  }

  // Another auth type needs other credentials, so nothing of the old ones is kept.
  const authTypeChanged =
    isEdit &&
    !!fieldValues['authType'] &&
    !!existingInstance?.authType &&
    fieldValues['authType'] !== existingInstance.authType;

  // The stored non-secret fields that the user emptied, each with the '' that has svc remove it:
  // a key that is merely absent keeps its stored value. Secret fields render blank in edit mode
  // to mean "keep", so a blank one is no removal; nor is a hidden field. It goes by what the form
  // shows and not by the coerced values, which lack a number that cannot be used as well.
  const clearedFields: Record<string, string> = Object.fromEntries(
    (schema?.fields ?? [])
      .filter((f) => !isSecretField(f) && isFieldVisible(f, fieldValues) && f.key in (initialNonSecretCoerced ?? {}) && !fieldValues[f.key])
      .map((f) => [f.key, '']),
  );

  const isBlankSecret = (f: CredentialFieldDTO) => isSecretField(f) && !fieldValues[f.key];
  for (const f of schema?.fields ?? []) {
    if (dropped.has(f.key) && isBlankSecret(f)) clearedFields[f.key] = '';
  }

  // D70: a stored secret does not go to another address. Another auth type needs all credentials anyway.
  const visibleSecrets = (schema?.fields ?? []).filter((f) => isSecretField(f) && isFieldVisible(f, fieldValues));
  const changedAddress =
    isEdit && existingInstance?.secretRefId && !authTypeChanged
      ? [...new Set([...changedAddressFields((schema?.fields ?? []).filter((f) => isFieldVisible(f, fieldValues)), initialNonSecretCoerced ?? {}, fieldValues), ...(refusal?.changedFields ?? [])])]
      : [];
  const signIn = signInStateOf(existingInstance?.metadata);
  const isSignedIn = refusal ? refusal.reconnect : (existingInstance?.metadata?.['oauthAccountId'] ?? null) !== null;
  /** The secrets that are still to be entered: those svc named, before that those that are always there. */
  const missingSecrets = refusal
    ? refusal.requiredFields.filter((key) => !fieldValues[key] && !dropped.has(key))
    : visibleSecrets.filter((f) => isBlankSecret(f) && (f.required || !!f.requiredWhen)).map((f) => f.key);
  const nameOf = (key: string) => schema?.fields.find((f) => f.key === key)?.displayName ?? key;
  const reentryNote = (f: CredentialFieldDTO): string | undefined => {
    if (changedAddress.length === 0) return undefined;
    if (isSignedIn) return changedAddress.includes(f.key) ? t('auth.modal.reentry.signIn') : undefined;
    if (changedAddress.includes(f.key)) {
      if (missingSecrets.length > 0) return t('auth.modal.reentry.address', { fields: missingSecrets.map(nameOf).join(', ') });
      return visibleSecrets.length === 0 ? t('auth.modal.reentry.addressAny') : undefined;
    }
    if (!visibleSecrets.includes(f) || !isBlankSecret(f) || dropped.has(f.key)) return undefined;
    if (missingSecrets.includes(f.key)) return t('auth.modal.reentry.secret');
    return refusal ? undefined : t('auth.modal.reentry.optionalSecret');
  };

  const connectorId = useMemo(() => {
    if (existingInstance?.connectorId) return existingInstance.connectorId;
    const cat = catalogQuery.data?.find((c) => c.vendor === vendor);
    return cat?.connectorId ?? '';
  }, [catalogQuery.data, vendor, existingInstance]);

  // CREATE-mode: every required schema field must have a non-empty value.
  // EDIT-mode: only NON-secret required fields must be filled (blank secret == keep existing).
  //
  // requiredWhen semantics: a field with requiredWhen is treated as required when
  // its condition is met (i.e. it is visible). Static `required` flag takes
  // precedence for always-visible fields; hidden fields are never required.
  const allRequiredFieldsSatisfied = useMemo(() => {
    if (!schema) return false;
    for (const field of schema.fields) {
      // Hidden fields are never required regardless of their flags.
      // The visibility check above has already filtered them out, so any
      // field with requiredWhen that reaches this point is visible — its
      // condition is met and it counts as required.
      if (!isFieldVisible(field, fieldValues)) continue;

      const isRequired = field.required || !!field.requiredWhen;
      if (!isRequired) continue;
      if (isEdit && !authTypeChanged && isSecretField(field)) continue;
      const v = fieldValues[field.key];
      if (!v || v.length === 0) return false;
    }
    return true;
  }, [schema, fieldValues, isEdit, authTypeChanged]);

  // CREATE mode resolves connectorId from the catalog query. Until that query
  // settles — and if it settles without an entry for this vendor — connectorId
  // is '', and a POST built from it is guaranteed-invalid (svc 400s on an empty
  // connectorId). Gate Save on it and say why, rather than letting the user
  // spend a click on a request that cannot succeed
  // (roulette 2026-08-12-credentialmo-1-4).
  // EDIT mode is unaffected: connectorId comes off existingInstance.
  const catalogPending = !isEdit && catalogQuery.isLoading;
  const connectorUnavailable = !isEdit && !catalogPending && connectorId === '';

  const hasUnusableNumber = (schema?.fields ?? []).some((f) => f.type === 'number' && isFieldVisible(f, fieldValues) && fieldValues[f.key] === 'NaN'); // as the field tells it

  const saveDisabled =
    hasUnusableNumber ||
    name.trim().length === 0 ||
    !allRequiredFieldsSatisfied ||
    (!isEdit && connectorId === '') ||
    createMut.isPending ||
    updateMut.isPending;

  // Test enablement:
  //   Create mode — require at least one typed field (backend rejects if the
  //     shape is insufficient, but we avoid a no-op button with nothing typed).
  //   Edit mode   — always allow Test when the schema is testable, because the
  //     vault-merge endpoint uses the stored secrets when fields are blank.
  //     (bug #21: user should be able to Test without re-typing any secret.)
  const testDisabled =
    hasUnusableNumber ||
    !schema?.testable ||
    (!isEdit && Object.values(fieldValues).every((v) => !v)) ||
    testMut.isPending;

  const handleTest = async () => {
    if (!schema) return;
    try {
      // Only send visible fields, and coerce `type:'number'` values to Number
      // (svc rejects string-typed numbers in validateMetadataPatch). The
      // useTestCredentials hook and the testCredentials API client both accept
      // Record<string, string | number> after the polish-initiative widening.
      const visibleFields = schema.fields.filter((f) => isFieldVisible(f, fieldValues));
      // With the removals, as Save sends them: else svc tests the stored value of a cleared field.
      const fieldsToSend = { ...coerceFieldValuesForApi(visibleFields, fieldValues), ...clearedFields };
      const res = await testMut.mutateAsync(fieldsToSend);
      setSessionTestStatus(res.status);
      setSessionTestReason(res.reason ?? null);
      setSessionTestedAt(new Date().toISOString());
      // The form now matches what was just tested — re-arm the invalidation.
      setFieldsEditedSinceTest(false);
      setRefusal(null);
    } catch (err) {
      const reentry = reentryRefusalOf(err);
      if (reentry) {
        setRefusal(reentry); // nothing was tested
        return;
      }
      // Surface the server's failure detail via the shared messageFor helper —
      // same helper the Save error pill uses, which handles axios error narrowing.
      setSessionTestStatus(CredentialTestStatusENUM.FAILED);
      setSessionTestReason(messageFor(err, t));
      setSessionTestedAt(new Date().toISOString());
      setFieldsEditedSinceTest(false);
    }
  };

  const handleSave = async () => {
    if (!schema) return;

    // Collect schema-defined field values into a credsJson object (only non-empty keys).
    // Hidden fields (requiredWhen condition not met) are excluded from the payload —
    // this is the simplest approach: filter at submit time rather than clearing state
    // on transition, avoiding stale-state edge cases when users toggle the discriminator.
    // `type:'number'` fields are coerced to Number here (Task 8) — form state stays
    // string-typed; coercion happens at the API boundary only.
    const visibleFields = schema.fields.filter((f) => isFieldVisible(f, fieldValues));
    const credsJson = coerceFieldValuesForApi(visibleFields, fieldValues);
    const anySecretFilled = visibleFields.some(
      (f) => isSecretField(f) && (fieldValues[f.key] ?? '') !== '',
    );

    if (isEdit && existingInstance) {
      const patch: UpdateConnectorInstanceDTO = {
        name,
        environment,
      };

      if (authTypeChanged || (anySecretFilled && Object.keys(clearedFields).length === 0)) {
        // At least one secret was typed → full rotation: send the complete credsJson
        // so svc re-encrypts the Vault envelope with the new values. Another auth type is
        // accepted only this way, also when it has no secret (NONE).
        patch.credsJson = credsJson;
      } else if (anySecretFilled) {
        // The same rotation, with fields to remove: credsJson cannot say that, svc keeps what it lacks.
        patch.credsJsonPatch = { ...credsJson, ...clearedFields };
      } else {
        // No secret field was filled → only send non-secret fields the user actually
        // changed relative to the modal's initial state (bug #23 fix). Without this
        // diff, pre-filled fields like SFTP's authMode would appear in credsJsonPatch
        // on every edit, causing svc to classify the patch as a discriminator touch
        // and force full SecretRef rotation even when the user only changed the Name.
        //
        // Strategy: run the current non-secret values through coerceFieldValuesForApi,
        // then filter out any key whose coerced value matches the initial snapshot
        // captured when the modal first prefilled from existingInstance.metadata.
        // Fields not present in the snapshot (e.g. because no metadata existed) are
        // always treated as dirty — this keeps the path safe for the no-metadata case.
        //
        // Hidden fields (requiredWhen condition not met) are excluded.
        // Number coercion flows through coerceFieldValuesForApi (same as before).
        const nonSecretVisibleFields = visibleFields.filter((f) => !isSecretField(f));
        const nonSecretInputs = coerceFieldValuesForApi(nonSecretVisibleFields, fieldValues);
        const initialSnapshot = initialNonSecretCoerced;
        const dirtyInputs: Record<string, string | number> = initialSnapshot === null
          ? nonSecretInputs // no snapshot means we never prefilled — send everything
          : Object.fromEntries(
              Object.entries(nonSecretInputs).filter(
                ([k, v]) => v !== initialSnapshot[k],
              ),
            );
        Object.assign(dirtyInputs, clearedFields);
        if (Object.keys(dirtyInputs).length > 0) {
          patch.credsJsonPatch = dirtyInputs;
        }
        // If nothing was typed in any field (or all typed values match initial),
        // send neither — only name/environment update.
      }

      // Only a test run in THIS session may stamp the status — see the
      // sessionTestStatus declaration (W4.4 review #34).
      if (sessionTestStatus) {
        patch.lastTestStatus = sessionTestStatus;
        if (sessionTestedAt) patch.lastTestedAt = sessionTestedAt;
      }
      try {
        const result = await updateMut.mutateAsync(patch);
        onSaved(result);
      } catch (err) {
        setRefusal(reentryRefusalOf(err));
        // Any other error already surfaces via updateMut.isError chip in the footer; swallow here
        // so we don't trigger an unhandled-rejection log.
      }
      return;
    }

    // CREATE mode
    // Multi-auth connectors (allowedAuthTypes.length > 1 — e.g. slack BOT_TOKEN+OAUTH2,
    // zendesk, generic_http) require an explicit authType on create; svc rejects the
    // call otherwise (resolveEffectiveAuthType → AUTHTYPE_REQUIRED). Derive it from the
    // schema's own "authType" discriminator field when the schema declares one
    // (generic_http lets the user pick the mode); otherwise fall back to the connector's
    // default authType from the catalog (slack's credential form is always BOT_TOKEN —
    // its OAUTH2 path is the separate Connect-with-Slack button; single-auth vendors
    // simply echo their only authType, which svc accepts).
    const catalogConnector = catalogQuery.data?.find((c) => c.vendor === vendor);
    const discriminatorAuthType = schema.fields.some((f) => f.key === 'authType')
      ? ((fieldValues['authType'] as ConnectorAuthTypeENUM | undefined) || undefined)
      : undefined;
    const authType = discriminatorAuthType ?? catalogConnector?.authType;

    const body: CreateConnectorInstanceDTO = {
      connectorId,
      name,
      environment,
      credsJson,
      ...(authType ? { authType } : {}),
    };
    // lastTestStatus/lastTestedAt are server-managed (shared-dto M21) and were
    // removed from CreateConnectorInstanceDTO — they can no longer be set on create.
    try {
      const result = await createMut.mutateAsync(body);
      onSaved(result);
    } catch {
      // Error already surfaces via createMut.isError chip in the footer; swallow here.
    }
  };

  const title = isEdit
    ? t('auth.modal.titleEdit', { vendor, name: existingInstance?.name ?? '' })
    : t('auth.modal.titleNew', { vendor: vendor === 'generic_http' ? 'HTTP' : vendor });

  const secretEditPlaceholder = t('auth.modal.secretEditPlaceholder');

  // Render a skeleton until the schema is loaded, or why it is not. This is the fix for a race
  // identified in the credential-pattern audit (Task 9): edit-mode prefill
  // depends on the schema, but Name/Environment used to render before the
  // schema arrived. If a user typed into any input between mount and
  // schema-resolution, the prefill effect's "fieldValues is empty" guard would
  // skip, eating the prefill. Gating the entire body on schema-loaded means
  // there is nothing to type into until prefill has already populated state.
  if (schemaQuery.isLoading || !schema) {
    const placeholder = schemaQuery.isError ? (
      <div className="flex flex-col gap-3">
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {t('auth.modal.schemaFailed')} {messageFor(schemaQuery.error, t)}
        </p>
        <div className="flex justify-end gap-2">
          <CancelButton type="button" onClick={onClose}>{t('auth.modal.cancel')}</CancelButton>
          <PrimaryButton type="button" onClick={() => void schemaQuery.refetch()}>{t('common:actions.retry')}</PrimaryButton>
        </div>
      </div>
    ) : (
      <CredentialModalSkeleton label={t('auth.modal.loading')} />
    );
    if (noDialogShell) {
      // Match the main path's shell-less render: title row by default,
      // suppressed when `hideHeader` is true. Including `requiredBy` here so
      // the description doesn't pop in when the schema resolves.
      if (hideHeader) {
        return placeholder;
      }
      return (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <span>{title}</span>
            </h2>
            {requiredBy ? (
              <p className="text-sm text-muted-fg">
                {t('auth.modal.requiredBy', { components: requiredBy })}
              </p>
            ) : null}
          </div>
          {placeholder}
        </div>
      );
    }
    return (
      <Dialog open onClose={onClose}>
        <DialogTitle>{title}</DialogTitle>
        {requiredBy ? (
          <DialogDescription>
            {t('auth.modal.requiredBy', { components: requiredBy })}
          </DialogDescription>
        ) : (
          <DialogDescription className="sr-only">{title}</DialogDescription>
        )}
        <DialogBody>{placeholder}</DialogBody>
      </Dialog>
    );
  }

  // Extracted help-link: shared between the noDialogShell in-body title and
  // the DialogTitle path. Declared after the `if (!schema) return …` early-
  // return above so TypeScript narrows `schema` to non-null and the property
  // read is clean (no `?.`). When `schema.helpUrl` is unset, the value is null
  // and `{helpLink}` renders nothing.
  //
  // SECURITY (audit 2026-05-21 web-Vuln-3): schema.helpUrl is server-supplied
  // and typed `string | undefined` in shared-dto with no scheme constraint.
  // Gate rendering on a scheme allowlist (http/https + same-origin paths) so
  // a connector author who slips in `javascript:` or `data:` does not produce
  // a one-click XSS.
  const helpLink = schema.helpUrl && isSafeHelpUrl(schema.helpUrl) ? (
    <a
      href={schema.helpUrl}
      target="_blank"
      rel="noreferrer noopener"
      aria-label={t('auth.modal.helpLinkLabel', { vendor })}
      className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-muted-fg hover:text-fg hover:underline"
    >
      <Info className="h-4 w-4" aria-hidden="true" />
      <span>{t('auth.modal.helpLinkText')}</span>
    </a>
  ) : null;

  const body = (
    <div ref={fieldsRef} className="flex flex-col gap-4">
      {signIn && (
        <p role="status" className="text-sm text-amber-700 dark:text-amber-400">
          {signIn.kind === 'over' ? t('auth.modal.signIn.over') : t('auth.modal.signIn.endsSoon', { date: signIn.at.toLocaleDateString(i18n.language) })}
        </p>
      )}
      {signIn && isSignedIn && changedAddress.length === 0 && <ConnectAgain vendor={vendor} orgId={orgId} known={fieldValues} renews={existingInstance?.connectorInstanceId} onConnected={onClose} />}
      <div className="flex flex-col gap-1">
        <label htmlFor="cred-modal-name" className="text-sm font-medium">{t('auth.modal.field.name')} *</label>
        <Input
          id="cred-modal-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="cred-modal-env" className="text-sm font-medium">{t('auth.modal.field.environment')}</label>
        <Select
          id="cred-modal-env"
          value={environment}
          onChange={(e) => setEnvironment(e.target.value as ConnectorEnvironmentENUM)}
        >
          <option value={ConnectorEnvironmentENUM.PRODUCTION}>
            {t('auth.modal.field.environmentProduction')}
          </option>
          <option value={ConnectorEnvironmentENUM.SANDBOX}>
            {t('auth.modal.field.environmentSandbox')}
          </option>
        </Select>
      </div>

      {schema?.fields
        .filter((field) => isFieldVisible(field, fieldValues))
        .map((field) => {
          const isMissing = refusal !== null && !isSignedIn && missingSecrets.includes(field.key);
          const isAskedFor = refusal !== null && !isSignedIn && refusal.requiredFields.includes(field.key);
          const note = reentryNote(field);
          return (
            <div key={field.key} data-cred-field={field.key} className="flex flex-col gap-1">
              <CredentialFieldInput
                field={field}
                value={fieldValues[field.key] ?? ''}
                onChange={(v) => setFieldValue(field.key, v)}
                editMode={isEdit}
                secretEditPlaceholder={note && isSecretField(field) ? undefined : secretEditPlaceholder}
                note={note}
                invalid={isMissing}
                error={field.key === refusedField ? messageFor(saveError, t) : undefined}
              />
              {isAskedFor && !field.required && !field.requiredWhen && isBlankSecret(field) && (
                <CompactField className="flex-row! items-center gap-2">
                  <Checkbox
                    checked={dropped.has(field.key)}
                    onChange={(on) => setDropped((prev) => new Set(on ? [...prev, field.key] : [...prev].filter((k) => k !== field.key)))}
                  />
                  <CompactLabel className="text-xs">{t('auth.modal.reentry.drop', { field: field.displayName })}</CompactLabel>
                </CompactField>
              )}
            </div>
          );
        })}
      {isSignedIn && changedAddress.length > 0 && <ConnectAgain vendor={vendor} orgId={orgId} known={fieldValues} onConnected={onClose} />}
    </div>
  );

  // Footer is intentionally two top-level child divs (test status group + action
  // buttons group) so it composes cleanly with both DialogFooter
  // (`justify-between` flex container) and a plain wrapper div used by the
  // shell-less path.
  //
  // Layout guard (manual-smoke regression): both groups carry `flex-wrap` and
  // the failure chip caps at `max-w-full` with `break-words`/`whitespace-normal`
  // so a long Test error or Save error reason can never push the Cancel/Save
  // buttons off the dialog's right edge. Long messages wrap vertically; Save
  // stays reachable.
  const footerInner = (
    <>
      <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0">
        {schema?.testable ? (
          <SecondaryButton
            type="button"
            disabled={testDisabled}
            onClick={handleTest}
          >
            {testMut.isPending ? t('auth.modal.testing') : t('auth.modal.test')}
          </SecondaryButton>
        ) : null}
        {/* The Save-error chip below announces itself; a Test result is just as
            load-bearing, so both chips carry a live-region role — `status` for
            the non-urgent pass, `alert` for the failure. */}
        {displayTestStatus === CredentialTestStatusENUM.VERIFIED ? (
          <span
            className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-700"
            role="status"
          >
            {t('auth.modal.testStatus.verified')}
          </span>
        ) : null}
        {displayTestStatus === CredentialTestStatusENUM.FAILED ? (
          <span
            className="max-w-full whitespace-normal break-words rounded bg-red-50 px-2 py-1 text-xs text-red-700"
            title={sessionTestReason ?? ''}
            role="alert"
          >
            {t('auth.modal.testStatus.failed', { reason: sessionTestReason ?? '' })}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {catalogPending ? (
          <span className="text-xs text-muted-fg" role="status">
            {t('auth.modal.catalogLoading')}
          </span>
        ) : null}
        {connectorUnavailable ? (
          <span
            className="max-w-full whitespace-normal break-words rounded bg-red-50 px-2 py-1 text-xs text-red-700"
            role="alert"
          >
            {t('auth.modal.connectorUnavailable', { vendor })}
          </span>
        ) : null}
        {refusal && (isSignedIn || missingSecrets.length > 0) ? (
          <span
            className="max-w-full whitespace-normal break-words rounded bg-red-50 px-2 py-1 text-xs text-red-700"
            role="alert"
          >
            {isSignedIn ? t('auth.modal.reentry.signIn') : t('auth.modal.reentry.refused', { fields: missingSecrets.map(nameOf).join(', ') })}
          </span>
        ) : null}
        {(createMut.isError || updateMut.isError) && !refusedField && !reentryRefusalOf(updateMut.error) ? (
          <span
            className="max-w-full whitespace-normal break-words rounded bg-red-50 px-2 py-1 text-xs text-red-700"
            role="alert"
          >
            {messageFor(saveError, t)}
          </span>
        ) : null}
        <CancelButton type="button" onClick={onClose}>
          {t('auth.modal.cancel')}
        </CancelButton>
        <PrimaryButton type="button" disabled={saveDisabled} onClick={handleSave}>
          {t('auth.modal.save')}
        </PrimaryButton>
      </div>
    </>
  );

  // Shell-less render: caller provides the Dialog/DialogContent. We still
  // render a plain title row by default so callers without their own header
  // get one for free; pass `hideHeader` to suppress it.
  if (noDialogShell) {
    return (
      <div className="flex flex-col gap-4">
        {!hideHeader && (
          <div className="flex flex-col gap-1">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <span>{title}</span>
              {helpLink}
            </h2>
            {requiredBy ? (
              <p className="text-sm text-muted-fg">
                {t('auth.modal.requiredBy', { components: requiredBy })}
              </p>
            ) : null}
          </div>
        )}
        {body}
        <div className="flex flex-wrap items-center justify-between gap-2">{footerInner}</div>
      </div>
    );
  }

  return (
    <Dialog open onClose={onClose}>
      <DialogTitle className="flex items-center gap-2">
        <span>{title}</span>
        {helpLink}
      </DialogTitle>
      {requiredBy ? (
        <DialogDescription>
          {t('auth.modal.requiredBy', { components: requiredBy })}
        </DialogDescription>
      ) : (
        <DialogDescription className="sr-only">{title}</DialogDescription>
      )}
      <DialogBody>{body}</DialogBody>
      <DialogActions className="!justify-between flex-wrap gap-2">{footerInner}</DialogActions>
    </Dialog>
  );
}

// Loading skeleton shown while the credential schema query is in flight.
// Renders no editable inputs and no action buttons — the only "interactive"
// element a user could reach is the dialog's own close affordance (provided by
// Radix at the DialogContent level, not by us). `role=status` + `aria-busy`
// announces the wait to assistive tech.
function CredentialModalSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="flex flex-col gap-3"
    >
      <span className="sr-only">{label}</span>
      <div className="h-9 w-full animate-pulse rounded bg-muted" />
      <div className="h-9 w-full animate-pulse rounded bg-muted" />
      <div className="h-9 w-full animate-pulse rounded bg-muted" />
      <div className="h-9 w-2/3 animate-pulse rounded bg-muted" />
    </div>
  );
}

