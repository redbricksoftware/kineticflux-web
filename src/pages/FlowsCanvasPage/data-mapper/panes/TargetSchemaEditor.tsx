import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input, Select, Checkbox, Field, Label, DeleteButton, CancelButton } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { fieldPath, isFieldName } from '../dmUtils';
import { ofType, TARGET_TYPES, typeNameOf } from '../targetField';
import { UnusableFields } from './UnusableFields';

interface Props {
  schema: SchemaTreeDTO;
  /** `moved`: the field that got another path, or none any more. */
  onChange: (next: SchemaTreeDTO, moved?: { from: string; to: string | null }) => void;
  /** R3 finding #19: keyboard mapping callback — called when a target Pip is keyboard-activated. */
  onPipKeyboardActivate?: (path: string) => void;
  /** Whether a source field is currently "picked up" — highlights available targets. */
  hasPickedSource?: boolean;
  /** Adds a field for the source field that is picked up. */
  onAddForPicked?: () => void;
}

export function TargetSchemaEditor({ schema, onChange, onPipKeyboardActivate, hasPickedSource, onAddForPicked }: Props) {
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
    onChange({ ...schema, fields: next }, { from: fieldPath(oldName), to: fieldPath(trimmed) });
  };

  const setFieldType = (name: string, typeName: string) => {
    onChange({ ...schema, fields: { ...fields, [name]: ofType(typeName, fields[name]!.optional) } });
  };

  const setFieldOptional = (name: string, optional: boolean) => {
    const cur = fields[name]!;
    onChange({ ...schema, fields: { ...fields, [name]: { ...cur, optional } } });
  };

  const removeField = (name: string) => {
    const { [name]: _removed, ...rest } = fields;
    void _removed;
    onChange({ ...schema, fields: rest }, { from: fieldPath(name), to: null });
  };

  return (
    <div className="flex flex-col">
      {Object.entries(fields).map(([name, field]) => (
        <div key={name} data-mapper-row="true" className="flex items-center gap-2 px-2 py-1 text-xs hover:bg-muted">
          {/* Drag interaction is owned by MappingCanvas (Task 9) — this is a positioning anchor only. */}
          {isFieldName(name) && (
            <Pip
              side="left"
              path={fieldPath(name)}
              onKeyboardActivate={onPipKeyboardActivate}
              hasPickedSource={hasPickedSource}
            />
          )}
          <Input
            defaultValue={name}
            onBlur={(e) => renameField(name, e.target.value, e.target)}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            className="min-w-0 flex-1"
            data-testid={`field-name-${name}`}
          />
          {/* Select is as wide as its parent: without a width here it leaves the name no room. */}
          <div className="w-28 shrink-0">
            <Select
              value={typeNameOf(field)}
              onChange={(e) => setFieldType(name, e.target.value)}
              className="text-[10px]"
              aria-label={t('dataMapper.schema.typeOf', { name })}
            >
              {[...new Set([...TARGET_TYPES, typeNameOf(field)])].map((type) => <option key={type} value={type}>{type}</option>)}
            </Select>
          </div>
          {/* WEB-XUX-006: Checkbox is a Headless UI ARIA widget, not a native
              <input> — wrapping it in a bare <label> gives no real
              association (native label semantics only recognize actual form
              elements). Field+Label wires aria-labelledby via Headless UI's
              own context and restores click-the-text-to-toggle. */}
          <Field className="text-[10px] flex items-center gap-1 text-muted-fg">
            <Checkbox
              checked={field.optional}
              onChange={(checked) => setFieldOptional(name, checked)}
            />
            <Label className="cursor-pointer select-none">{t('dataMapper.schema.optional')}</Label>
          </Field>
          <DeleteButton
            type="button"
            onClick={() => removeField(name)}
            aria-label={t('dataMapper.schema.removeField', { name })}
          >
            <Trash2 data-slot="icon" size={12} />
          </DeleteButton>
        </div>
      ))}
      <UnusableFields names={Object.keys(fields).filter((name) => !isFieldName(name))} />
      <CancelButton
        type="button"
        onClick={hasPickedSource && onAddForPicked ? onAddForPicked : addField}
        className="self-start mt-2 mx-2 text-[11px]"
      >
        <Plus data-slot="icon" size={12} /> {t('dataMapper.schema.addField')}
      </CancelButton>
      <p className="mx-2 mt-1 text-[11px] text-muted-fg">{t('dataMapper.schema.dropHint')}</p>
    </div>
  );
}

interface PipProps {
  side: 'left' | 'right';
  path: string;
  onKeyboardActivate?: (path: string) => void;
  hasPickedSource?: boolean;
}

function Pip({ side, path, onKeyboardActivate, hasPickedSource }: PipProps) {
  const { t } = useTranslation('canvas');
  const handleKeyDown = onKeyboardActivate
    ? (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onKeyboardActivate(path);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onKeyboardActivate('__cancel__');
        }
      }
    : undefined;

  return (
    <div
      role={onKeyboardActivate ? 'button' : undefined}
      tabIndex={onKeyboardActivate && hasPickedSource ? 0 : undefined}
      data-mapper-pip="true"
      data-field-path={path}
      data-side={side}
      aria-label={onKeyboardActivate ? t('dataMapper.keyboard.mapTo', { source: '…' }) : undefined}
      onKeyDown={handleKeyDown}
      className={[
        'w-2.5 h-2.5 shrink-0 rounded-full bg-blue-500 border-2 border-white shadow-[0_0_0_1px_#3b82f6]',
        side === 'right' ? 'ml-auto' : '',
        // W14: pointer-events-auto for interactive children in xyflow read-only nodes
        'pointer-events-auto',
        onKeyboardActivate && hasPickedSource
          ? 'focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer ring-2 ring-indigo-300/50'
          : '',
      ].join(' ')}
    />
  );
}
