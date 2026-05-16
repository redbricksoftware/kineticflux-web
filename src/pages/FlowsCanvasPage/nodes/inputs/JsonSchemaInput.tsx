import { useState, useMemo } from 'react';
import type { JsonSchemaInputDTO } from '@kineticflux/shared-dto/dist/components/llm-extract/json-schema-input.dto';
import { useTranslation } from 'react-i18next';

interface JsonSchemaInputProps {
  input: JsonSchemaInputDTO;
  value: object;
  onChange: (next: object) => void;
  disabled?: boolean;
}

type Mode = 'visual' | 'raw';

interface FieldRow {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  required: boolean;
  description: string;
  itemsType?: 'string' | 'number' | 'integer' | 'boolean';
  properties?: FieldRow[];
}

export function JsonSchemaInput({ input, value, onChange, disabled }: JsonSchemaInputProps) {
  const { t } = useTranslation('canvas');
  const [mode, setMode] = useState<Mode>(() =>
    representableAsVisual(value) ? 'visual' : 'raw',
  );
  const [rawText, setRawText] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [rawError, setRawError] = useState<string | null>(null);

  const visualLocked = !representableAsVisual(value);

  const visualRows = useMemo(() => schemaToRows(value), [value]);

  return (
    <div className="kf-json-schema-input" data-testid={`input-${input.name}`}>
      <div className="kf-tab-toggle" role="tablist">
        <button
          role="tab"
          aria-selected={mode === 'visual'}
          disabled={visualLocked || disabled}
          onClick={() => setMode('visual')}
        >
          {t('llmExtract.schema.tabVisual')}
        </button>
        <button
          role="tab"
          aria-selected={mode === 'raw'}
          disabled={disabled}
          onClick={() => setMode('raw')}
        >
          {t('llmExtract.schema.tabRaw')}
        </button>
      </div>

      {visualLocked && mode === 'visual' && (
        <div className="kf-input-notice" role="status">
          {t('llmExtract.schema.visualLocked')}
        </div>
      )}

      {mode === 'visual' ? (
        <VisualBuilder
          rows={visualRows}
          onChange={(rows) => onChange(rowsToSchema(rows))}
          disabled={disabled}
        />
      ) : (
        <textarea
          className="kf-textarea kf-json-schema-raw"
          value={rawText}
          disabled={disabled}
          onChange={(e) => {
            setRawText(e.target.value);
            try {
              const parsed = JSON.parse(e.target.value);
              if (parsed && typeof parsed === 'object') {
                setRawError(null);
                onChange(parsed);
              } else {
                setRawError(t('llmExtract.schema.rawInvalid'));
              }
            } catch (err) {
              setRawError(
                t('llmExtract.schema.rawParseError', {
                  msg: err instanceof Error ? err.message : String(err),
                }),
              );
            }
          }}
          rows={12}
          spellCheck={false}
        />
      )}

      {rawError && mode === 'raw' && (
        <div className="kf-input-error" role="alert">
          {rawError}
        </div>
      )}
    </div>
  );
}

const VISUAL_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object']);

function representableAsVisual(schema: unknown): boolean {
  if (schema == null || typeof schema !== 'object') return true;
  const s = schema as Record<string, unknown>;
  if (s.oneOf || s.anyOf || s.allOf || s.$ref || s.not) return false;
  if (s.type && !VISUAL_TYPES.has(s.type as string)) return false;
  if (s.type === 'object' && s.properties && typeof s.properties === 'object') {
    return Object.values(s.properties as Record<string, unknown>).every(representableAsVisual);
  }
  if (s.type === 'array' && s.items) return representableAsVisual(s.items);
  return true;
}

function schemaToRows(schema: unknown): FieldRow[] {
  if (!schema || typeof schema !== 'object') return [];
  const s = schema as Record<string, unknown>;
  if (s.type !== 'object' || !s.properties) return [];
  const required = new Set((s.required as string[] | undefined) ?? []);
  return Object.entries(s.properties as Record<string, Record<string, unknown>>).map(
    ([name, prop]) => ({
      name,
      type: (prop.type as FieldRow['type']) ?? 'string',
      required: required.has(name),
      description: (prop.description as string | undefined) ?? '',
      itemsType:
        prop.type === 'array'
          ? ((prop.items as Record<string, unknown>)?.type as FieldRow['itemsType'])
          : undefined,
      properties: prop.type === 'object' ? schemaToRows(prop) : undefined,
    }),
  );
}

function rowsToSchema(rows: FieldRow[]): object {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const row of rows) {
    if (!row.name) continue;
    const node: Record<string, unknown> = { type: row.type };
    if (row.description) node.description = row.description;
    if (row.type === 'array' && row.itemsType) {
      node.items = { type: row.itemsType };
    }
    if (row.type === 'object' && row.properties) {
      const nested = rowsToSchema(row.properties) as {
        properties: object;
        required?: string[];
      };
      node.properties = nested.properties;
      if (Array.isArray((nested as { required?: string[] }).required)) {
        node.required = (nested as { required?: string[] }).required;
      }
    }
    properties[row.name] = node;
    if (row.required) required.push(row.name);
  }
  const out: Record<string, unknown> = { type: 'object', properties };
  if (required.length > 0) out.required = required;
  return out;
}

function VisualBuilder({
  rows,
  onChange,
  disabled,
}: {
  rows: FieldRow[];
  onChange: (next: FieldRow[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation('canvas');

  const update = (idx: number, patch: Partial<FieldRow>) => {
    const next = rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onChange(next);
  };
  const remove = (idx: number) => onChange(rows.filter((_, i) => i !== idx));
  const add = () =>
    onChange([...rows, { name: '', type: 'string', required: false, description: '' }]);

  return (
    <div className="kf-json-schema-rows">
      {rows.map((row, idx) => (
        <div key={idx} className="kf-json-schema-row">
          <input
            type="text"
            placeholder={t('llmExtract.schema.fieldName') as string}
            value={row.name}
            disabled={disabled}
            onChange={(e) => update(idx, { name: e.target.value })}
          />
          <select
            value={row.type}
            disabled={disabled}
            onChange={(e) => update(idx, { type: e.target.value as FieldRow['type'] })}
          >
            <option value="string">string</option>
            <option value="number">number</option>
            <option value="integer">integer</option>
            <option value="boolean">boolean</option>
            <option value="array">array</option>
            <option value="object">object</option>
          </select>
          {row.type === 'array' && (
            <select
              value={row.itemsType ?? 'string'}
              disabled={disabled}
              onChange={(e) =>
                update(idx, { itemsType: e.target.value as FieldRow['itemsType'] })
              }
            >
              <option value="string">string</option>
              <option value="number">number</option>
              <option value="integer">integer</option>
              <option value="boolean">boolean</option>
            </select>
          )}
          <label>
            <input
              type="checkbox"
              checked={row.required}
              disabled={disabled}
              onChange={(e) => update(idx, { required: e.target.checked })}
            />
            {t('llmExtract.schema.required')}
          </label>
          <input
            type="text"
            placeholder={t('llmExtract.schema.fieldDescription') as string}
            value={row.description}
            disabled={disabled}
            onChange={(e) => update(idx, { description: e.target.value })}
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => remove(idx)}
            aria-label={t('llmExtract.schema.removeField') as string}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" disabled={disabled} onClick={add}>
        {t('llmExtract.schema.addField')}
      </button>
    </div>
  );
}
