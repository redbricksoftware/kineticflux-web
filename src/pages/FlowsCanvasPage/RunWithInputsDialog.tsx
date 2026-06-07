import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogTitle, DialogBody, DialogActions } from '@/components/catalyst/dialog';
import { PrimaryButton, CancelButton } from '@/components/ui';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { FlowIoTypeENUM } from '@kineticflux/shared-dto/enums/index';

// ── Props ──────────────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  fields: FlowIoFieldDTO[];
  onSubmit: (v: Record<string, unknown>) => void;
  onClose: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RunWithInputsDialog({ open, fields, onSubmit, onClose }: Props) {
  const { t } = useTranslation('flow-io');

  // Track raw string values for each field (booleans stored as 'true'/'false').
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, ''])),
  );

  // Reset state when fields change (e.g. dialog re-opened with new schema).
  // We do this with a key on the Dialog instead — see below.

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
        <CancelButton onClick={onClose}>{t('run.submit' /* cancel label — keep it minimal */)}</CancelButton>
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
  const labelCls = 'block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1';
  const inputCls =
    'pointer-events-auto w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-white';

  if (field.type === FlowIoTypeENUM.BOOLEAN) {
    return (
      <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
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
      <div>
        <label className={labelCls}>
          {field.name}
          {field.required && <span className="ml-1 text-red-500">*</span>}
        </label>
        <select
          data-testid={`run-input-${field.name}`}
          className={inputCls}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {(field.enumValues ?? []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
        {field.description && (
          <p className="mt-1 text-xs text-zinc-500">{field.description}</p>
        )}
      </div>
    );
  }

  if (
    field.type === FlowIoTypeENUM.OBJECT ||
    field.type === FlowIoTypeENUM.ARRAY
  ) {
    return (
      <div>
        <label className={labelCls}>
          {field.name}
          {field.required && <span className="ml-1 text-red-500">*</span>}
        </label>
        <textarea
          data-testid={`run-input-${field.name}`}
          className={`${inputCls} min-h-[80px] font-mono`}
          value={value}
          placeholder={field.type === FlowIoTypeENUM.ARRAY ? '[]' : '{}'}
          onChange={(e) => onChange(e.target.value)}
        />
        {field.description && (
          <p className="mt-1 text-xs text-zinc-500">{field.description}</p>
        )}
      </div>
    );
  }

  // STRING / NUMBER — plain text input; pass raw string; svc coerces.
  return (
    <div>
      <label className={labelCls}>
        {field.name}
        {field.required && <span className="ml-1 text-red-500">*</span>}
      </label>
      <input
        type="text"
        data-testid={`run-input-${field.name}`}
        className={inputCls}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {field.description && (
        <p className="mt-1 text-xs text-zinc-500">{field.description}</p>
      )}
    </div>
  );
}
