import { useState } from 'react';
import { NODE_REGISTRY, type NodeFieldDef } from '@integrationbuilder/shared-dto';
import { SecretPicker } from '@/components/SecretPicker/SecretPicker';

function JsonField({
  name,
  value,
  onChange,
}: {
  name: string;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const initial = value === undefined ? '' : JSON.stringify(value, null, 2);
  const [raw, setRaw] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <textarea
        value={raw}
        onChange={(e) => { setRaw(e.target.value); setError(null); }}
        onBlur={() => {
          if (raw.trim() === '') { onChange(undefined); setError(null); return; }
          try {
            onChange(JSON.parse(raw));
            setError(null);
          } catch (err) {
            setError((err as Error).message);
          }
        }}
        data-testid={`field-${name}`}
        className="rounded border px-2 py-1 font-mono"
        rows={4}
      />
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </>
  );
}

interface Props {
  organizationId: string;
  nodeType: string;
  data: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function NodeConfigForm({ organizationId, nodeType, data, onChange }: Props) {
  const def = NODE_REGISTRY[nodeType];
  if (!def) return <div role="alert" className="text-sm text-red-600">Unknown node type: {nodeType}</div>;
  const setField = (name: string, value: unknown) => onChange({ ...data, [name]: value });

  return (
    <form data-testid="node-config-form" className="flex flex-col gap-3">
      {def.fields.map((field: NodeFieldDef) => {
        const v = data[field.name];
        return (
          <label key={field.name} className="flex flex-col gap-1 text-sm">
            <span className="font-medium">
              {field.label ?? field.name}{field.required ? ' *' : ''}
            </span>
            {field.field.kind === 'text' && (
              <input
                value={typeof v === 'string' ? v : ''}
                onChange={(e) => setField(field.name, e.target.value)}
                data-testid={`field-${field.name}`}
                className="rounded border px-2 py-1"
              />
            )}
            {field.field.kind === 'number' && (
              <input
                type="number"
                value={typeof v === 'number' ? v : ''}
                onChange={(e) => setField(field.name, Number(e.target.value))}
                data-testid={`field-${field.name}`}
                className="rounded border px-2 py-1"
              />
            )}
            {field.field.kind === 'boolean' && (
              <input
                type="checkbox"
                checked={Boolean(v)}
                onChange={(e) => setField(field.name, e.target.checked)}
                data-testid={`field-${field.name}`}
              />
            )}
            {field.field.kind === 'enum' && (
              <select
                value={typeof v === 'string' ? v : ''}
                onChange={(e) => setField(field.name, e.target.value)}
                data-testid={`field-${field.name}`}
                className="rounded border px-2 py-1"
              >
                <option value="">—</option>
                {field.field.values.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            )}
            {field.field.kind === 'json' && (
              <JsonField
                name={field.name}
                value={v}
                onChange={(parsed) => setField(field.name, parsed)}
              />
            )}
            {field.field.kind === 'secret' && (
              <SecretPicker
                organizationId={organizationId}
                value={typeof v === 'string' ? v : undefined}
                onChange={(refId) => setField(field.name, refId)}
              />
            )}
          </label>
        );
      })}
    </form>
  );
}
