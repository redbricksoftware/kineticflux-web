import { useRef, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input, Select, Checkbox, Field, Label, DeleteButton, CancelButton, IconButton } from '@/components/ui';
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
  mappingByTargetPath?: ReadonlyMap<string, string>;
  onRemoveMapping?: (mappingId: string) => void;
}

export function TargetSchemaEditor({ schema, onChange, onPipKeyboardActivate, hasPickedSource, onAddForPicked, mappingByTargetPath, onRemoveMapping }: Props) {
  const { t } = useTranslation('canvas');
  // Keep a stable React key per field slot so live renames do not unmount the input or drop focus.
  const nextRowIdRef = useRef(0);
  const rowKeysRef = useRef<Map<string, string>>(new Map());
  const originalNameRef = useRef<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Phase 1: target is always a flat object. Nested objects/arrays land in Phase 2.
  if (schema.kind !== 'object') {
    return <div className="p-3 text-xs text-muted-fg">{t('dataMapper.schema.targetPhase1')}</div>;
  }
  const fields = schema.fields;

  const usedKeys = new Set<string>();
  const rowKeyOf = (name: string) => {
    let key = rowKeysRef.current.get(name);
    if (!key || usedKeys.has(key)) {
      key = `target-row-${++nextRowIdRef.current}`;
      rowKeysRef.current.set(name, key);
    }
    usedKeys.add(key);
    return key;
  };

  const addField = () => {
    let name = 'newField';
    let i = 1;
    while (Object.hasOwn(fields, name)) { name = `newField${i++}`; }
    rowKeysRef.current.delete(name);
    onChange({
      ...schema,
      fields: { ...fields, [name]: { kind: 'scalar', scalarType: 'string', optional: true } },
    });
  };

  const validateFieldName = (oldName: string, rawValue: string): string | null => {
    const trimmed = rawValue.trim();
    if (!trimmed) return t('dataMapper.schema.error.empty');
    if (trimmed !== oldName && Object.hasOwn(fields, trimmed)) {
      return t('dataMapper.schema.error.duplicate', { name: trimmed });
    }
    if (!isFieldName(trimmed)) {
      return t('dataMapper.schema.error.reserved', { name: trimmed });
    }
    return null;
  };

  const commitRename = (oldName: string, targetName: string, rowKey: string) => {
    if (targetName === oldName) return;
    const stableKey = rowKeysRef.current.get(oldName) ?? rowKey;
    rowKeysRef.current.set(targetName, stableKey);
    const next: Record<string, SchemaTreeDTO> = {};
    for (const [k, v] of Object.entries(fields)) {
      next[k === oldName ? targetName : k] = v;
    }
    onChange({ ...schema, fields: next }, { from: fieldPath(oldName), to: fieldPath(targetName) });
  };

  const clearError = (rowKey: string) => {
    setErrors((prev) => {
      if (!(rowKey in prev)) return prev;
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
  };

  const handleNameFocus = (name: string, rowKey: string) => {
    if (!(rowKey in originalNameRef.current)) {
      originalNameRef.current[rowKey] = name;
    }
  };

  const handleNameChange = (oldName: string, rowKey: string, value: string) => {
    if (!(rowKey in originalNameRef.current)) {
      originalNameRef.current[rowKey] = oldName;
    }
    setDrafts((prev) => ({ ...prev, [rowKey]: value }));
    const error = validateFieldName(oldName, value);
    if (error !== null) {
      setErrors((prev) => ({ ...prev, [rowKey]: error }));
      return;
    }
    clearError(rowKey);
    commitRename(oldName, value.trim(), rowKey);
  };

  const handleNameBlur = (oldName: string, rowKey: string, inputEl: HTMLInputElement) => {
    const current = drafts[rowKey] ?? inputEl.value;
    const priorName = originalNameRef.current[rowKey] ?? oldName;
    delete originalNameRef.current[rowKey];
    const error = validateFieldName(oldName, current);
    setDrafts((prev) => {
      if (!(rowKey in prev)) return prev;
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    if (error !== null) {
      setErrors((prev) => ({ ...prev, [rowKey]: error }));
      if (oldName !== priorName) {
        commitRename(oldName, priorName, rowKey);
      }
      inputEl.value = priorName;
      return;
    }
    clearError(rowKey);
    commitRename(oldName, current.trim(), rowKey);
  };

  const setFieldType = (name: string, typeName: string) => {
    onChange({ ...schema, fields: { ...fields, [name]: ofType(typeName, fields[name]!.optional) } });
  };

  const setFieldOptional = (name: string, optional: boolean) => {
    const cur = fields[name]!;
    onChange({ ...schema, fields: { ...fields, [name]: { ...cur, optional } } });
  };

  const removeField = (name: string) => {
    const rowKey = rowKeysRef.current.get(name);
    if (rowKey) {
      for (const [k, v] of rowKeysRef.current) {
        if (v === rowKey) rowKeysRef.current.delete(k);
      }
      delete originalNameRef.current[rowKey];
      clearError(rowKey);
      setDrafts((prev) => {
        if (!(rowKey in prev)) return prev;
        const next = { ...prev };
        delete next[rowKey];
        return next;
      });
    } else {
      rowKeysRef.current.delete(name);
    }
    const { [name]: _removed, ...rest } = fields;
    void _removed;
    onChange({ ...schema, fields: rest }, { from: fieldPath(name), to: null });
  };

  return (
    <div className="flex flex-col">
      {Object.entries(fields).map(([name, field]) => {
        const rowKey = rowKeyOf(name);
        const inputValue = drafts[rowKey] ?? name;
        const mappedId = mappingByTargetPath?.get(fieldPath(name));
        return (
          <div key={rowKey} data-mapper-row="true" className="flex flex-col gap-1.5 border-b border-border/40 px-2 py-1.5 text-xs hover:bg-muted">
            <div className="flex items-center gap-2">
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
                value={inputValue}
                onFocus={() => handleNameFocus(name, rowKey)}
                onChange={(e) => handleNameChange(name, rowKey, e.target.value)}
                onBlur={(e) => handleNameBlur(name, rowKey, e.target)}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                invalid={Boolean(errors[rowKey])}
                className="min-w-[8rem] flex-1"
                data-testid={`field-name-${name}`}
              />
              {mappedId && onRemoveMapping && (
                <IconButton
                  type="button"
                  onClick={() => onRemoveMapping(mappedId)}
                  aria-label={t('dataMapper.mapping.removeForField', { name })}
                  title={t('dataMapper.mapping.removeForField', { name })}
                  data-testid={`disconnect-field-${name}`}
                >
                  <X data-slot="icon" size={12} />
                </IconButton>
              )}
              <DeleteButton
                type="button"
                onClick={() => removeField(name)}
                aria-label={t('dataMapper.schema.removeField', { name })}
              >
                <Trash2 data-slot="icon" size={12} />
              </DeleteButton>
            </div>
            {errors[rowKey] && (
              <p role="alert" className="pl-4 text-[11px] text-destructive" data-testid={`field-error-${rowKey}`}>
                {errors[rowKey]}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 pl-4">
              {/* Select is as wide as its parent: keep a fixed width so it stays compact beside optional. */}
              <div className="w-32 shrink-0">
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
              <Field className="flex items-center gap-1 text-[10px] text-muted-fg">
                <Checkbox
                  checked={field.optional}
                  onChange={(checked) => setFieldOptional(name, checked)}
                />
                <Label className="cursor-pointer select-none">{t('dataMapper.schema.optional')}</Label>
              </Field>
            </div>
          </div>
        );
      })}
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
