import { useTranslation } from 'react-i18next';
import { Lightbulb, ListChecks, Sparkles, Trash2, GripVertical } from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { IconButton } from '@/components/ui';
import { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';
import type { FlowTodoItemRead } from '@/api/flow-todos';

export interface TodoRowProps {
  item: FlowTodoItemRead;
  canEdit: boolean;
  selected: boolean;
  sortable: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onAssist: () => void;
  assistEnabled: boolean;
}

export function TodoRow({ item, canEdit, selected, sortable, onSelect, onToggle, onDelete, onAssist, assistEnabled }: TodoRowProps) {
  const { t } = useTranslation('canvas');
  const done = item.completedAt !== null;
  const KindIcon = item.kind === FlowTodoKindENUM.IDEA ? Lightbulb : ListChecks;
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: item.flowTodoItemId,
    disabled: !sortable,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      data-testid={`todo-row-${item.flowTodoItemId}`}
      className={`group flex items-center gap-2.5 rounded-lg border px-3 py-2 ${
        selected ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40' : 'border-black/10 dark:border-white/10'
      }`}
    >
      {sortable && (
        // eslint-disable-next-line no-restricted-syntax -- dnd-kit's useSortable attributes/listeners assume a native button element; Catalyst's IconButton wraps an extra layer that isn't guaranteed to forward pointer-sensor semantics correctly
        <button
          type="button"
          data-testid="todo-row-drag"
          aria-label={t('todos.row.dragHandle')}
          className="cursor-grab touch-none text-muted-foreground/50 hover:text-muted-foreground"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
      {/* eslint-disable-next-line no-restricted-syntax -- native checkbox; Catalyst's Checkbox (Headless UI) renders role="checkbox" on a <span> with only aria-disabled, so jest-dom's toBeDisabled() can never recognize it, and it carries no real tab-order/pointer-blocking semantics either */}
      <input
        type="checkbox"
        checked={done}
        disabled={!canEdit}
        onChange={onToggle}
        aria-label={item.text}
        className="h-4 w-4 shrink-0 rounded border-black/20 text-indigo-600 accent-indigo-600 focus:ring-indigo-500 dark:border-white/20"
      />
      <KindIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {/* eslint-disable-next-line no-restricted-syntax -- full-width row-select trigger; no intent-button maps to a flex-1 truncated text row */}
      <button
        type="button"
        onClick={onSelect}
        className={`min-w-0 flex-1 truncate text-left text-sm ${done ? 'text-muted-foreground line-through' : ''}`}
        title={item.text}
      >
        {item.text}
      </button>
      {done && item.completedByName ? (
        <span className="shrink-0 text-xs text-muted-foreground" title={t('todos.row.completedBy', { name: item.completedByName })}>
          {item.completedByName}
        </span>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground" title={t('todos.row.addedBy', { name: item.createdByName })}>
          {item.createdByName}
        </span>
      )}
      {canEdit && (
        <span className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
          {assistEnabled && !done && (
            <IconButton
              type="button"
              data-testid="todo-row-assist"
              title={t('todos.row.assist')}
              aria-label={t('todos.row.assist')}
              onClick={onAssist}
              className="rounded-full border border-indigo-300 bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
            >
              <Sparkles className="inline h-3 w-3" /> {t('todos.row.assist')}
            </IconButton>
          )}
          <IconButton
            type="button"
            data-testid="todo-row-delete"
            title={t('todos.row.delete')}
            aria-label={t('todos.row.delete')}
            onClick={onDelete}
            className="rounded p-1 text-muted-foreground hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </IconButton>
        </span>
      )}
    </li>
  );
}
