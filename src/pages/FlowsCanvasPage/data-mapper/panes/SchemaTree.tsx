import { useTranslation } from 'react-i18next';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { isFieldName } from '../dmUtils';
import { UnusableFields } from './UnusableFields';

interface Props {
  schema: SchemaTreeDTO;
  side: 'source' | 'target';
  /** Optional sample values keyed by field name. */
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

interface FlatField {
  path: string;
  name: string;
  type: string;
  optional: boolean;
  value?: unknown;
}

function flatten(node: SchemaTreeDTO, basePath: string, values: Record<string, unknown> | undefined): FlatField[] {
  // Phase 1: only flat objects. Nested handling lands in Phase 2.
  if (node.kind !== 'object') return [];
  return Object.entries(node.fields).map(([k, child]) => {
    const path = basePath ? `${basePath}.${k}` : `$.${k}`;
    const type = child.kind === 'scalar' ? child.scalarType : child.kind;
    return {
      path,
      name: k,
      type,
      optional: child.optional,
      value: values ? values[k] : undefined,
    };
  });
}

export function SchemaTree({ schema, side, values, onPipKeyboardActivate, keyboardPickedPath }: Props) {
  const fields = flatten(schema, '', values);

  return (
    <div className="flex flex-col text-xs" data-testid={`schema-tree-${side}`}>
      {fields.map((f) => (
        <div key={f.path} className="flex items-center gap-2 px-2 py-1 hover:bg-muted">
          {side === 'target' && isFieldName(f.name) && (
            <Pip
              side="left"
              path={f.path}
              onKeyboardActivate={onPipKeyboardActivate}
              isPickedSource={keyboardPickedPath !== undefined && keyboardPickedPath !== null}
            />
          )}
          <span className="text-fg">{f.name}</span>
          <span className="text-muted-fg italic text-[10px]">
            {f.type}
            {f.optional ? '?' : ''}
          </span>
          {f.value !== undefined && (
            <span className="ml-auto font-mono text-[10px] text-indigo-600 truncate max-w-[40%]">
              {JSON.stringify(f.value)}
            </span>
          )}
          {side === 'source' && isFieldName(f.name) && (
            <Pip
              side="right"
              path={f.path}
              onKeyboardActivate={onPipKeyboardActivate}
              isPickedSource={keyboardPickedPath === f.path}
            />
          )}
        </div>
      ))}
      <UnusableFields names={fields.map((f) => f.name).filter((name) => !isFieldName(name))} />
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
        // W14 note: pointer-events-auto needed for interactive children inside xyflow
        // read-only nodes (xyflow sets pointer-events:none on non-selectable nodes).
        'pointer-events-auto',
        onKeyboardActivate ? 'focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer' : '',
      ].join(' ')}
    />
  );
}
