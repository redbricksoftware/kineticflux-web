import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SchemaTreeDTO, SchemaScalarType } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';

interface Props {
  schema: SchemaTreeDTO;
  onChange: (next: SchemaTreeDTO) => void;
}

const SCALAR_TYPES: SchemaScalarType[] = ['string', 'number', 'boolean', 'null'];

export function TargetSchemaEditor({ schema, onChange }: Props) {
  const { t } = useTranslation('canvas');
  // Phase 1: target is always a flat object. Nested objects/arrays land in Phase 2.
  if (schema.kind !== 'object') {
    return <div className="p-3 text-xs text-muted-fg">{t('dataMapper.schema.targetPhase1')}</div>;
  }
  const fields = schema.fields;

  const addField = () => {
    let name = 'newField';
    let i = 1;
    while (fields[name]) { name = `newField${i++}`; }
    onChange({
      ...schema,
      fields: { ...fields, [name]: { kind: 'scalar', scalarType: 'string', optional: true } },
    });
  };

  const renameField = (oldName: string, newName: string, inputEl: HTMLInputElement) => {
    const trimmed = newName.trim();
    if (trimmed === oldName || !trimmed || fields[trimmed]) {
      inputEl.value = oldName;
      return;
    }
    const next: Record<string, SchemaTreeDTO> = {};
    for (const [k, v] of Object.entries(fields)) {
      next[k === oldName ? trimmed : k] = v;
    }
    onChange({ ...schema, fields: next });
  };

  const setFieldType = (name: string, scalarType: SchemaScalarType) => {
    const cur = fields[name]!;
    if (cur.kind !== 'scalar') return;
    onChange({ ...schema, fields: { ...fields, [name]: { ...cur, scalarType } } });
  };

  const setFieldOptional = (name: string, optional: boolean) => {
    const cur = fields[name]!;
    onChange({ ...schema, fields: { ...fields, [name]: { ...cur, optional } } });
  };

  const removeField = (name: string) => {
    const { [name]: _removed, ...rest } = fields;
    void _removed;
    onChange({ ...schema, fields: rest });
  };

  return (
    <div className="flex flex-col">
      {Object.entries(fields).map(([name, field]) => (
        <div key={name} className="flex items-center gap-2 px-2 py-1 text-xs hover:bg-muted">
          {/* Drag interaction is owned by MappingCanvas (Task 9) — this is a positioning anchor only. */}
          <Pip side="left" path={`$.${name}`} />
          <input
            defaultValue={name}
            onBlur={(e) => renameField(name, e.target.value, e.target)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className="flex-1 px-1 py-0.5 bg-transparent text-fg border-b border-transparent hover:border-input focus:border-indigo-400 outline-none"
            data-testid={`field-name-${name}`}
          />
          {field.kind === 'scalar' && (
            <select
              value={field.scalarType}
              onChange={(e) => setFieldType(name, e.target.value as SchemaScalarType)}
              className="text-[10px] border border-input rounded px-1 py-0.5 bg-card-bg text-fg"
            >
              {SCALAR_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <label className="text-[10px] flex items-center gap-1 text-muted-fg">
            <input
              type="checkbox"
              checked={field.optional}
              onChange={(e) => setFieldOptional(name, e.target.checked)}
            />
            {t('dataMapper.schema.optional')}
          </label>
          <button
            type="button"
            onClick={() => removeField(name)}
            aria-label={t('dataMapper.schema.removeField', { name })}
            className="text-muted-fg hover:text-red-500 dark:hover:text-red-400"
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addField}
        className="self-start mt-2 mx-2 text-[11px] text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
      >
        <Plus size={12} /> {t('dataMapper.schema.addField')}
      </button>
    </div>
  );
}

function Pip({ side, path }: { side: 'left' | 'right'; path: string }) {
  return (
    <div
      data-mapper-pip="true"
      data-field-path={path}
      data-side={side}
      className={[
        'w-2.5 h-2.5 rounded-full bg-blue-500 border-2 border-white shadow-[0_0_0_1px_#3b82f6]',
        side === 'right' ? 'ml-auto' : '',
      ].join(' ')}
    />
  );
}
