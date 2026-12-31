import { useTranslation } from 'react-i18next';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { isReadablePath, sourceFields, type SourceField } from '../dmUtils';
import { UnusableFields } from './UnusableFields';

interface Props {
  schema: SchemaTreeDTO;
  side: 'source' | 'target';
  /** The record of the sample. */
  values?: Record<string, unknown>;
  /**
   * R3 finding #19: keyboard mapping callbacks.
   * Source pane passes `onPipKeyboardActivate` (picks up source field).
   * Target pane passes `onPipKeyboardActivate` (completes mapping to target).
   * Both are optional — omitting them leaves the existing mouse-only path intact.
   */
  onPipKeyboardActivate?: (path: string) => void;
  /** Whether a source field is currently "picked up" for keyboard mapping. */
  keyboardPickedPath?: string | null;
}

/** What the sample has at these names. An object whose fields have rows of their own needs none here. */
function sampleAt({ names, type }: SourceField, values: Record<string, unknown> | undefined): unknown {
  if (type.kind === 'object' && Object.keys(type.fields).length > 0) return undefined;
  let value: unknown = values;
  for (const name of names) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, name)) return undefined;
    value = (value as Record<string, unknown>)[name];
  }
  return value;
}

export function SchemaTree({ schema, side, values, onPipKeyboardActivate, keyboardPickedPath }: Props) {
  const fields = sourceFields(schema).map((field) => ({
    ...field,
    name: field.names.at(-1)!,
    canBeMapped: isReadablePath(field.path),
    typeName: field.type.kind === 'scalar' ? field.type.scalarType : field.type.kind,
    value: sampleAt(field, values),
  }));

  return (
    <div className="flex flex-col text-xs" data-testid={`schema-tree-${side}`}>
      {fields.map((f) => (
        <div
          key={f.path}
          className="flex items-center gap-2 px-2 py-1 hover:bg-muted"
          title={f.names.join('.')}
          style={{ paddingInlineStart: `${0.5 + (f.names.length - 1)}rem` }}
        >
          {side === 'target' && f.canBeMapped && (
            <Pip
              side="left"
              path={f.path}
              onKeyboardActivate={onPipKeyboardActivate}
              isPickedSource={keyboardPickedPath !== undefined && keyboardPickedPath !== null}
            />
          )}
          <span className="text-fg">{f.name}</span>
          <span className="text-muted-fg italic text-[10px]">
            {f.typeName}
            {f.type.optional ? '?' : ''}
          </span>
          {f.value !== undefined && (
            <span className="ml-auto font-mono text-[10px] text-indigo-600 truncate max-w-[40%]">
              {JSON.stringify(f.value)}
            </span>
          )}
          {side === 'source' && f.canBeMapped && (
            <Pip
              side="right"
              path={f.path}
              onKeyboardActivate={onPipKeyboardActivate}
              isPickedSource={keyboardPickedPath === f.path}
            />
          )}
        </div>
      ))}
      <UnusableFields names={fields.filter((f) => !f.canBeMapped).map((f) => f.names.join('.'))} />
    </div>
  );
}

interface PipProps {
  side: 'left' | 'right';
  path: string;
  onKeyboardActivate?: (path: string) => void;
  /** Whether this pip is the currently "picked up" source field. */
  isPickedSource?: boolean;
}

export function Pip({ side, path, onKeyboardActivate, isPickedSource }: PipProps) {
  const { t } = useTranslation('canvas');
  const handleKeyDown = onKeyboardActivate
    ? (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onKeyboardActivate(path);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          // Escape signals cancel — parent handles via the context
          onKeyboardActivate('__cancel__');
        }
      }
    : undefined;

  // Aria label varies based on context:
  // - source pip: "Pick up field for keyboard mapping" (or shows it's picked)
  // - target pip with a source picked: "Map <picked> to this field"
  const ariaLabel = side === 'right'
    ? (isPickedSource
        ? t('dataMapper.keyboard.cancel')
        : t('dataMapper.keyboard.pickUp'))
    : t('dataMapper.keyboard.mapTo', { source: '…' });

  return (
    <div
      role="button"
      tabIndex={0}
      data-mapper-pip="true"
      data-field-path={path}
      data-side={side}
      aria-label={ariaLabel}
      aria-pressed={isPickedSource}
      onKeyDown={handleKeyDown}
      className={[
        'w-2.5 h-2.5 rounded-full border-2 border-white shadow-[0_0_0_1px_#3b82f6]',
        isPickedSource ? 'bg-indigo-500 ring-2 ring-indigo-300' : 'bg-blue-500',
        side === 'right' ? 'ml-auto' : '',
        'shrink-0',
        // W14 note: pointer-events-auto needed for interactive children inside xyflow
        // read-only nodes (xyflow sets pointer-events:none on non-selectable nodes).
        'pointer-events-auto',
        onKeyboardActivate ? 'focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer' : '',
      ].join(' ')}
    />
  );
}
