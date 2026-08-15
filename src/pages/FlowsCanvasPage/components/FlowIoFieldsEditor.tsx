import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { Input, Select, IconButton, SecondaryButton } from '@/components/ui';

/** Validates that a field name starts with a letter and contains only letters, numbers, underscores. */
const FIELD_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

function isPersistable(list: FlowIoFieldDTO[]): boolean {
  const names = list.map((f) => f.name);
  if (names.some((n) => n === '' || !FIELD_NAME_RE.test(n))) return false;
  return new Set(names).size === names.length; // no duplicates
}

interface Props {
  fields: FlowIoFieldDTO[];
  onChange: (f: FlowIoFieldDTO[]) => void;
  /**
   * When true, every editable control (name/type/required/description/default
   * inputs, add + remove buttons) is disabled so the field set can't be
   * mutated. Threaded down from FlowInputTriggerConfigPanel under
   * no-FLOW_EDIT / flow-locked / support-view conditions. (nodeeditorpa-1-1)
   */
  readOnly?: boolean;
}

export function FlowIoFieldsEditor({ fields: fieldsProp, onChange, readOnly = false }: Props) {
  const { t } = useTranslation('flow-io');

  // Internal draft state so edits are immediately visible without requiring
  // the parent to re-render the controlled prop. We only call onChange when the
  // set is valid (isPersistable) to prevent persisting invalid field names.
  const [fields, setFields] = useState<FlowIoFieldDTO[]>(fieldsProp);

  // Render-time prop-sync: if the parent patches fieldsProp externally (e.g.
  // Assist), pick it up immediately. Sentinel starts undefined so a
  // mount-with-data still syncs (see adjust-state-during-render-sentinel-init).
  const [syncedSig, setSyncedSig] = useState<string | undefined>(undefined);
  const propSig = JSON.stringify(fieldsProp);
  if (propSig !== syncedSig) {
    setFields(fieldsProp);
    setSyncedSig(propSig);
  }

  function commit(next: FlowIoFieldDTO[]): void {
    setFields(next);
    if (isPersistable(next)) onChange(next);
  }

  // Detect duplicate names (case-sensitive); empty names are not considered duplicates.
  const nameCounts = fields.reduce<Record<string, number>>((acc, f) => {
    if (f.name !== '') {
      acc[f.name] = (acc[f.name] ?? 0) + 1;
    }
    return acc;
  }, {});

  function addField(): void {
    commit([...fields, { name: '', type: FlowIoTypeENUM.STRING, required: false }]);
  }

  function removeField(index: number): void {
    commit(fields.filter((_, i) => i !== index));
  }

  function patchField(index: number, patch: Partial<FlowIoFieldDTO>): void {
    commit(fields.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  function handleEnumValuesChange(index: number, raw: string): void {
    const enumValues = raw
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    patchField(index, { enumValues: enumValues.length > 0 ? enumValues : undefined });
  }

  /**
   * Coerce the raw string from the Default input to the declared field type
   * (web-21-F1). Mirrors CredentialModal.coerceFieldValuesForApi pattern.
   */
  function coerceDefault(raw: string, type: FlowIoTypeENUM): unknown {
    if (!raw) return undefined;
    if (type === FlowIoTypeENUM.NUMBER) {
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw; // fall back to string on bad input
    }
    if (type === FlowIoTypeENUM.BOOLEAN) {
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      return raw;
    }
    if (type === FlowIoTypeENUM.OBJECT || type === FlowIoTypeENUM.ARRAY) {
      try {
        return JSON.parse(raw);
      } catch {
        return raw; // keep raw on invalid JSON — editor stays usable
      }
    }
    // STRING / ENUM — keep as string
    return raw;
  }

  return (
    <div className="flex flex-col gap-3">
      {fields.length > 0 && (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-xs font-medium text-muted-fg border-b border-border">
              <th className="pb-1 pr-2">{t('field.name', 'Name')}</th>
              <th className="pb-1 pr-2">{t('field.type', 'Type')}</th>
              <th className="pb-1 pr-2">{t('field.required', 'Req.')}</th>
              <th className="pb-1 pr-2">{t('field.description', 'Description')}</th>
              <th className="pb-1 pr-2">{t('field.default', 'Default')}</th>
              <th className="pb-1" />
            </tr>
          </thead>
          <tbody>
            {fields.map((field, i) => {
              const nameEmpty = field.name === '';
              const nameInvalid = !nameEmpty && !FIELD_NAME_RE.test(field.name);
              const nameDuplicate = !nameEmpty && (nameCounts[field.name] ?? 0) > 1;
              const hasNameError = nameEmpty || nameInvalid || nameDuplicate;

              return (
                <tr key={i} className="align-top border-b border-border last:border-0">
                  <td className="py-1.5 pr-2">
                    <div className="flex flex-col gap-0.5">
                      <Input
                        data-testid={`flow-io-name-${i}`}
                        className={[
                          'rounded bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto w-28',
                          hasNameError ? 'border-red-500' : '',
                        ].join(' ')}
                        placeholder={t('field.namePlaceholder', 'field_name')}
                        value={field.name}
                        invalid={hasNameError}
                        disabled={readOnly}
                        onChange={(e) => patchField(i, { name: e.target.value })}
                      />
                      {hasNameError && (
                        <span
                          data-testid={`flow-io-name-error-${i}`}
                          className="text-[10px] text-red-600"
                        >
                          {nameEmpty
                            ? t('field.nameRequired', 'Name required')
                            : nameDuplicate
                              ? t('field.nameErrorDuplicate', 'Duplicate name')
                              : t('field.nameErrorInvalid', 'Letter-first (a–z, 0–9, _)')}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-1.5 pr-2">
                    <Select
                      data-testid={`flow-io-type-${i}`}
                      className="rounded bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto"
                      value={field.type}
                      disabled={readOnly}
                      onChange={(e) =>
                        patchField(i, { type: e.target.value as FlowIoTypeENUM })
                      }
                    >
                      {Object.values(FlowIoTypeENUM).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </Select>
                    {field.type === FlowIoTypeENUM.ENUM && (
                      <Input
                        data-testid={`flow-io-enum-values-${i}`}
                        className="mt-1 rounded bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto w-full"
                        placeholder={t('field.enumValuesPlaceholder', 'val1, val2, …')}
                        value={(field.enumValues ?? []).join(', ')}
                        disabled={readOnly}
                        onChange={(e) => handleEnumValuesChange(i, e.target.value)}
                      />
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-center">
                    {/* eslint-disable-next-line no-restricted-syntax -- RHF-bound native checkbox; Checkbox from @/components/ui requires react-hook-form control */}
                    <input
                      data-testid={`flow-io-required-${i}`}
                      type="checkbox"
                      className="pointer-events-auto disabled:opacity-50 disabled:cursor-not-allowed"
                      checked={field.required}
                      disabled={readOnly}
                      onChange={(e) => patchField(i, { required: e.target.checked })}
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <Input
                      data-testid={`flow-io-description-${i}`}
                      className="rounded bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto w-32"
                      placeholder={t('field.descriptionPlaceholder', 'Optional description')}
                      value={field.description ?? ''}
                      disabled={readOnly}
                      onChange={(e) =>
                        patchField(i, { description: e.target.value || undefined })
                      }
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <Input
                      data-testid={`flow-io-default-${i}`}
                      className="rounded bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto w-24"
                      placeholder={t('field.defaultPlaceholder', 'Default')}
                      value={field.default !== undefined ? String(field.default) : ''}
                      disabled={readOnly}
                      onChange={(e) =>
                        patchField(i, { default: coerceDefault(e.target.value, field.type) })
                      }
                    />
                  </td>
                  <td className="py-1.5">
                    <IconButton
                      data-testid={`flow-io-remove-${i}`}
                      type="button"
                      className="rounded px-1.5 py-0.5 text-xs text-muted-fg hover:text-red-600 pointer-events-auto"
                      disabled={readOnly}
                      onClick={() => removeField(i)}
                      aria-label={t('field.remove', 'Remove field')}
                    >
                      {t('field.removeLabel', '✕')}
                    </IconButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <SecondaryButton
        data-testid="flow-io-add-field"
        type="button"
        className="self-start pointer-events-auto"
        disabled={readOnly}
        onClick={addField}
      >
        {t('field.addField', '+ Add field')}
      </SecondaryButton>
    </div>
  );
}
