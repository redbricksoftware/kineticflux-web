import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { isReadablePath, readPathUi, sourceFields, type SourceField } from '../dmUtils';
import { UnusableFields } from './UnusableFields';

interface Props {
  schema: SchemaTreeDTO;
  side: 'source' | 'target';
  /** The paths of the objects whose fields are hidden. */
  collapsed?: ReadonlySet<string>;
  onToggle?: (path: string) => void;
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

const hasFields = ({ type }: SourceField): boolean =>
  (type.kind === 'object' && Object.keys(type.fields).length > 0) ||
  (type.kind === 'array' && type.element.kind === 'object' && Object.keys(type.element.fields).length > 0);

/** What the sample has at this field path. */
function sampleAt(field: SourceField, values: Record<string, unknown> | undefined): unknown {
  if (!values) return undefined;
  return readPathUi(values, field.path);
}

const NONE: ReadonlySet<string> = new Set();

export function SchemaTree({ schema, side, collapsed = NONE, onToggle, values, onPipKeyboardActivate, keyboardPickedPath }: Props) {
  const { t } = useTranslation('canvas');
  const all = sourceFields(schema);
  const isHidden = (f: SourceField) => f.ancestorPaths.some((p) => collapsed.has(p));

  return (
    <div className="flex flex-col text-xs" data-testid={`schema-tree-${side}`}>
      {all.filter((f) => !isHidden(f)).map((f) => {
        const name = f.names.at(-1)!;
        const canBeMapped = isReadablePath(f.path);
        const canCollapse = canBeMapped && onToggle !== undefined && hasFields(f);
        const isCollapsed = canCollapse && collapsed.has(f.path);
        // A container whose children show its sample needs no sample of its own; keep empty arrays visible.
        const rawSample = sampleAt(f, values);
        const value =
          hasFields(f) && !isCollapsed && (f.type.kind === 'object' || (Array.isArray(rawSample) && rawSample.length > 0))
            ? undefined
            : rawSample;
        return (
          <div
            key={f.path}
            data-mapper-row="true"
            className={`${side === 'source' && canBeMapped ? 'cursor-grab select-none ' : ''}flex items-center gap-2 px-2 py-1 hover:bg-muted`}
            title={f.path}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5" style={{ paddingInlineStart: `${(f.names.length - 1) * 0.75}rem` }}>
              {side === 'target' && canBeMapped && (
                <Pip
                  side="left"
                  path={f.path}
                  onKeyboardActivate={onPipKeyboardActivate}
                  isPickedSource={keyboardPickedPath !== undefined && keyboardPickedPath !== null}
                />
              )}
              {canCollapse ? (
                <IconButton
                  type="button"
                  onClick={() => onToggle(f.path)}
                  aria-expanded={!isCollapsed}
                  aria-label={t('dataMapper.schema.fieldsOf', { name })}
                  className="-my-1 w-4 shrink-0 p-0.5!"
                >
                  {isCollapsed ? <ChevronRight size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
                </IconButton>
              ) : (
                onToggle && <span className="w-4 shrink-0" />
              )}
              <span className="truncate text-fg">{name}</span>
              <span className="shrink-0 text-muted-fg italic text-[10px]">
                {f.type.kind === 'scalar' ? f.type.scalarType : f.type.kind}
                {f.type.optional ? '?' : ''}
                {/* What is below it is read from the first item only. */}
                {f.type.kind === 'array' && hasFields(f) && canBeMapped && !isCollapsed && ` · ${t('dataMapper.schema.firstItem')}`}
              </span>
            </div>
            {value !== undefined && (
              <span className="max-w-[35%] shrink truncate text-right font-mono text-[10px] text-indigo-600 dark:text-indigo-400">
                {JSON.stringify(value)}
              </span>
            )}
            {side === 'source' && canBeMapped && (
              <Pip
                side="right"
                path={f.path}
                isCollapsed={isCollapsed}
                onKeyboardActivate={onPipKeyboardActivate}
                isPickedSource={keyboardPickedPath === f.path}
              />
            )}
          </div>
        );
      })}
      <UnusableFields names={all.filter((f) => !isReadablePath(f.path)).map((f) => f.names.join('.'))} />
    </div>
  );
}

interface PipProps {
  side: 'left' | 'right';
  path: string;
  onKeyboardActivate?: (path: string) => void;
  /** Whether this pip is the currently "picked up" source field. */
  isPickedSource?: boolean;
  /** Whether it stands for the hidden fields of its object too. */
  isCollapsed?: boolean;
}

export function Pip({ side, path, onKeyboardActivate, isPickedSource, isCollapsed }: PipProps) {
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

  const handleClick = onKeyboardActivate
    ? (e: React.MouseEvent) => {
        e.stopPropagation();
        onKeyboardActivate(path);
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
      data-collapsed={isCollapsed || undefined}
      aria-label={ariaLabel}
      aria-pressed={isPickedSource}
      onClick={handleClick}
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
