import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogTitle, DialogBody, DialogActions, Field, Label, Description, Input, Select, Textarea, PrimaryButton, CancelButton, UnsavedWork, RefusedBanner } from '@/components/ui';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';

// ── Props ──────────────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  fields: FlowIoFieldDTO[];
  onSubmit: (v: Record<string, unknown>) => void;
  onClose: () => void;
}

/** The declared default as the text of its control. */
function initialText(field: FlowIoFieldDTO): string {
  const value = field.default;
  if (field.type === FlowIoTypeENUM.BOOLEAN) return String(value ?? false);
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RunWithInputsDialog({ open, fields, onSubmit, onClose }: Props) {
  const { t } = useTranslation('flow-io');

  // Track raw string values for each field (booleans stored as 'true'/'false').
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, initialText(f)])),
  );

  function setValue(name: string, raw: string): void {
    setValues((prev) => ({ ...prev, [name]: raw }));
  }

  // A required field is "complete" when it has a non-empty string value.
  const allRequiredFilled = fields
    .filter((f) => f.required)
    .every((f) => (values[f.name] ?? '').trim() !== '');

  function handleSubmit(): void {
    const result: Record<string, unknown> = {};
    for (const field of fields) {
      const raw = values[field.name] ?? '';
      if (field.type === FlowIoTypeENUM.BOOLEAN) {
        result[field.name] = raw === 'true';
      } else if (raw.trim() === '') {
        // Not an empty value: svc accepts none for most types, and takes the default for a field that is absent.
        continue;
      } else if (
        field.type === FlowIoTypeENUM.OBJECT ||
        field.type === FlowIoTypeENUM.ARRAY
      ) {
        try {
          result[field.name] = JSON.parse(raw);
        } catch {
          // Pass raw string; svc will surface the parse/coercion error.
          result[field.name] = raw;
        }
      } else {
        // STRING, NUMBER, ENUM — pass raw string; svc coerces.
        result[field.name] = raw;
      }
    }
    onSubmit(result);
  }

  return (
    <Dialog open={open} onClose={onClose}>
      <UnsavedWork />
      <RefusedBanner />
      <DialogTitle>{t('run.title')}</DialogTitle>
      <DialogBody>
        <div className="flex flex-col gap-4">
          {fields.map((field) => (
            <FieldControl
              key={field.name}
              field={field}
              value={values[field.name] ?? ''}
              onChange={(v) => setValue(field.name, v)}
            />
          ))}
        </div>
      </DialogBody>
      <DialogActions>
        <CancelButton onClick={onClose}>{t('run.cancel')}</CancelButton>
        <PrimaryButton
          type="button"
          data-testid="run-submit"
          disabled={!allRequiredFilled}
          title={!allRequiredFilled ? t('run.missingRequired') : undefined}
          className="pointer-events-auto"
          onClick={handleSubmit}
        >
          {t('run.submit')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}

// ── Per-field control ─────────────────────────────────────────────────────────

interface FieldControlProps {
  field: FlowIoFieldDTO;
  value: string;
  onChange: (v: string) => void;
}

function FieldControl({ field, value, onChange }: FieldControlProps) {
  if (field.type === FlowIoTypeENUM.BOOLEAN) {
    return (
      <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
        {/* eslint-disable-next-line no-restricted-syntax -- RHF-bound native checkbox; Checkbox from @/components/ui requires react-hook-form control */}
        <input
          type="checkbox"
          data-testid={`run-input-${field.name}`}
          className="pointer-events-auto"
          checked={value === 'true'}
          onChange={(e) => onChange(e.target.checked ? 'true' : 'false')}
        />
        {field.name}
        {field.required && <span className="text-red-500">*</span>}
      </label>
    );
  }

  if (field.type === FlowIoTypeENUM.ENUM) {
    return (
      <Field>
        <Label>
          {field.name}
          {field.required && <span className="ml-1 text-red-500">*</span>}
        </Label>
        <Select
          data-testid={`run-input-${field.name}`}
          className="pointer-events-auto w-full"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {(field.enumValues ?? []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </Select>
        {field.description && <Description>{field.description}</Description>}
      </Field>
    );
  }

  if (
    field.type === FlowIoTypeENUM.OBJECT ||
    field.type === FlowIoTypeENUM.ARRAY
  ) {
    return (
      <Field>
        <Label>
          {field.name}
          {field.required && <span className="ml-1 text-red-500">*</span>}
        </Label>
        <Textarea
          data-testid={`run-input-${field.name}`}
          className="pointer-events-auto w-full min-h-[80px] font-mono"
          value={value}
          placeholder={field.type === FlowIoTypeENUM.ARRAY ? '[]' : '{}'}
          onChange={(e) => onChange(e.target.value)}
        />
        {field.description && <Description>{field.description}</Description>}
      </Field>
    );
  }

  // STRING / NUMBER — plain text input; pass raw string; svc coerces.
  return (
    <Field>
      <Label>
        {field.name}
        {field.required && <span className="ml-1 text-red-500">*</span>}
      </Label>
      <Input
        type="text"
        data-testid={`run-input-${field.name}`}
        className="pointer-events-auto w-full"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {field.description && <Description>{field.description}</Description>}
    </Field>
  );
}
