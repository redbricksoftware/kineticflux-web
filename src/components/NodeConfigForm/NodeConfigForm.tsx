import { NODE_REGISTRY, SecretKindENUM, type NodeFieldDef } from '@integrationbuilder/shared-dto';
import { SecretPicker } from '@/components/SecretPicker/SecretPicker';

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
              <textarea
                value={v ? JSON.stringify(v, null, 2) : ''}
                onChange={(e) => {
                  try { setField(field.name, JSON.parse(e.target.value)); } catch { /* ignore parse errors */ }
                }}
                data-testid={`field-${field.name}`}
                className="rounded border px-2 py-1 font-mono"
                rows={4}
              />
            )}
            {field.field.kind === 'secret' && (
              <SecretPicker
                organizationId={organizationId}
                kind={SecretKindENUM.GENERIC}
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
