import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { MovedFields } from '../flowInterfaceEdges';
import { Input, Select, IconButton, SecondaryButton, readNumber } from '@/components/ui';

/** Validates that a field name starts with a letter and contains only letters, numbers, underscores. */
const FIELD_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

/** A field as it is being typed. What does not work yet is held back, and only that. */
interface Row {
  field: FlowIoFieldDTO;
  name: string;
  /** The name under which the field is saved; none as long as a new field has no usable one. */
  savedName?: string;
  enumText: string;
  defaultText: string;
}

const textOf = (value: unknown): string => (value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value));

const rowOf = (field: FlowIoFieldDTO): Row => ({
  field,
  name: field.name,
  savedName: field.name,
  enumText: (field.enumValues ?? []).join(', '),
  defaultText: textOf(field.default),
});

/** Saves each new name that works. One that another field has, or is still saved under, does not. */
function settle(rows: Row[]): Row[] {
  const isUsable = (row: Row) =>
    FIELD_NAME_RE.test(row.name) && !rows.some((other) => other !== row && (other.name === row.name || other.savedName === row.name));
  const row = rows.find((r) => r.name !== r.savedName && isUsable(r));
  return row ? settle(rows.map((r) => (r === row ? { ...r, savedName: r.name } : r))) : rows;
}

const savedFields = (rows: Row[]): FlowIoFieldDTO[] =>
  rows.flatMap(({ field, savedName }) => (savedName === undefined ? [] : [{ ...field, name: savedName }]));

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The default that the text means for the type (web-21-F1); null if the type cannot have it. */
function parseDefault(raw: string, type: FlowIoTypeENUM): { value: unknown } | null {
  const text = raw.trim();
  if (text === '') return { value: undefined };
  switch (type) {
    case FlowIoTypeENUM.NUMBER:
      return Number.isNaN(readNumber(text)) ? null : { value: readNumber(text) };
    case FlowIoTypeENUM.BOOLEAN:
      if (text === 'true' || text === '1') return { value: true };
      if (text === 'false' || text === '0') return { value: false };
      return null;
    case FlowIoTypeENUM.OBJECT:
    case FlowIoTypeENUM.ARRAY: {
      const value = parseJson(text);
      return typeof value === 'object' && value !== null && Array.isArray(value) === (type === FlowIoTypeENUM.ARRAY) ? { value } : null;
    }
    default: // STRING / ENUM
      return { value: raw };
  }
}

interface Props {
  fields: FlowIoFieldDTO[];
  /** `moved`: the saved fields that got another name with this change, or were removed (null). */
  onChange: (f: FlowIoFieldDTO[], moved: MovedFields) => void;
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

  const [rows, setRows] = useState<Row[]>(() => fieldsProp.map(rowOf));

  // Render-time prop-sync: fields that somebody else changed (e.g. Assist) replace the rows.
  // What was handed on from here comes back too, and leaves them as they are typed.
  const propSig = JSON.stringify(fieldsProp);
  const [seenSig, setSeenSig] = useState(propSig);
  const [ownSig, setOwnSig] = useState<string | undefined>(undefined);
  if (propSig !== seenSig) {
    setSeenSig(propSig);
    if (propSig !== ownSig) {
      setRows(fieldsProp.map(rowOf));
      setOwnSig(undefined);
    }
  }

  function commit(typed: Row[], removed?: Row): void {
    const next = settle(typed);
    setRows(next);
    const fields = savedFields(next);
    const sig = JSON.stringify(fields);
    if (sig === JSON.stringify(savedFields(rows))) return;
    const moved = Object.fromEntries(
      typed.flatMap(({ savedName }, i): [string, string | null][] =>
        savedName !== undefined && savedName !== next[i]!.savedName ? [[savedName, next[i]!.savedName ?? null]] : []),
    );
    if (removed?.savedName !== undefined) moved[removed.savedName] = null;
    setOwnSig(sig);
    onChange(fields, moved);
  }

  function addField(): void {
    commit([...rows, { field: { name: '', type: FlowIoTypeENUM.STRING, required: false }, name: '', enumText: '', defaultText: '' }]);
  }

  function removeField(index: number): void {
    commit(rows.filter((_, i) => i !== index), rows[index]);
  }

  function patchRow(index: number, patch: Partial<Row>): void {
    commit(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  const patchField = (index: number, patch: Partial<FlowIoFieldDTO>): void =>
    patchRow(index, { field: { ...rows[index]!.field, ...patch } });

  function handleEnumValuesChange(index: number, enumText: string): void {
    const enumValues = enumText
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    patchRow(index, { enumText, field: { ...rows[index]!.field, enumValues: enumValues.length > 0 ? enumValues : undefined } });
  }

  function handleDefaultChange(index: number, defaultText: string): void {
    const { field } = rows[index]!;
    const parsed = parseDefault(defaultText, field.type);
    patchRow(index, { defaultText, field: parsed ? { ...field, default: parsed.value } : field });
  }

  function handleTypeChange(index: number, type: FlowIoTypeENUM): void {
    // A default of the old type would be refused by each run.
    patchField(index, { type, default: parseDefault(rows[index]!.defaultText, type)?.value });
  }

  return (
    <div className="flex flex-col gap-3">
      {rows.length > 0 && (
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
            {rows.map((row, i) => {
              const { field, name } = row;
              const nameEmpty = name === '';
              const nameInvalid = !nameEmpty && !FIELD_NAME_RE.test(name);
              const nameDuplicate = !nameEmpty && rows.some((other) => other !== row && (other.name === name || other.savedName === name));
              const hasNameError = nameEmpty || nameInvalid || nameDuplicate;
              const hasDefaultError = parseDefault(row.defaultText, field.type) === null;
              // One that was stored like this, svc takes. Refusing it would block every other change.
              const isDefaultRefused = hasDefaultError && row.defaultText !== textOf(field.default);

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
                        value={name}
                        invalid={hasNameError}
                        disabled={readOnly}
                        onChange={(e) => patchRow(i, { name: e.target.value })}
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
                      onChange={(e) => handleTypeChange(i, e.target.value as FlowIoTypeENUM)}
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
                        value={row.enumText}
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
                      ref={(field: HTMLInputElement | null) => field?.setCustomValidity(isDefaultRefused ? t('field.defaultErrorInvalid') : '')}
                      data-testid={`flow-io-default-${i}`}
                      className="rounded bg-card-bg px-2 py-1 text-xs text-fg pointer-events-auto w-24"
                      placeholder={t('field.defaultPlaceholder', 'Default')}
                      value={row.defaultText}
                      invalid={hasDefaultError}
                      disabled={readOnly}
                      onChange={(e) => handleDefaultChange(i, e.target.value)}
                    />
                    {hasDefaultError && (
                      <span data-testid={`flow-io-default-error-${i}`} className="block text-[10px] text-red-600">
                        {t('field.defaultErrorInvalid')}
                      </span>
                    )}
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
