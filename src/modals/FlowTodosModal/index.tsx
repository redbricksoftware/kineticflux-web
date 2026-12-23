import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Dialog, DialogDescription, DialogTitle, UnsavedWork, RefusedBanner } from '@/components/ui';
import { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { useFlowTodos } from '@/api/flow-todos/useFlowTodos';
import { useCreateFlowTodo } from '@/api/flow-todos/useCreateFlowTodo';
import { useUpdateFlowTodo } from '@/api/flow-todos/useUpdateFlowTodo';
import { useDeleteFlowTodo } from '@/api/flow-todos/useDeleteFlowTodo';
import { AddBar } from './AddBar';
import { TodoRow } from './TodoRow';
import { CompletedGroup } from './CompletedGroup';
import { EditorPane } from './EditorPane';
import { buildReorderPatch, computeInsertSortOrder } from './sortOrderUtils';
import { useAssistHandoff } from './useAssistHandoff';

export interface FlowTodosModalProps {
  open: boolean;
  onClose: () => void;
  orgId: string;
  flowId: string;
  canEdit: boolean;
}

type Filter = 'all' | 'todos' | 'ideas';

const KIND_BY_FILTER: Record<Exclude<Filter, 'all'>, FlowTodoKindENUM> = {
  todos: FlowTodoKindENUM.TODO,
  ideas: FlowTodoKindENUM.IDEA,
};

export function FlowTodosModal({ open, onClose, orgId, flowId, canEdit }: FlowTodosModalProps) {
  const { t } = useTranslation('canvas');
  if (!open) return null;
  return (
    <Dialog open={open} onClose={onClose} size="5xl">
      <UnsavedWork />
      <RefusedBanner />
      <DialogTitle className="sr-only">{t('todos.modalTitle')}</DialogTitle>
      <DialogDescription className="sr-only">{t('todos.modalDescription')}</DialogDescription>
      <div className="flex h-[80vh] flex-col overflow-hidden p-0">
        <FlowTodosModalInner orgId={orgId} flowId={flowId} canEdit={canEdit} onClose={onClose} />
      </div>
    </Dialog>
  );
}

function FlowTodosModalInner({ orgId, flowId, canEdit, onClose }: Omit<FlowTodosModalProps, 'open'>) {
  const { t } = useTranslation('canvas');
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { assistEnabled, sendToAssist } = useAssistHandoff(orgId, canEdit, onClose);

  const { data, refetch } = useFlowTodos(orgId, flowId);
  // Spec §3 freshness: the query stays mounted via the pill badge, so force a
  // refetch each time the modal opens (Inner mounts per open). Optional-chained
  // because tests mock useFlowTodos with only { data, isLoading }.
  useEffect(() => {
    void refetch?.();
  }, [refetch]);
  const items = useMemo(() => data ?? [], [data]);
  const create = useCreateFlowTodo(orgId, flowId);
  const update = useUpdateFlowTodo(orgId, flowId);
  const remove = useDeleteFlowTodo(orgId, flowId);

  const selectedItem = items.find((i) => i.flowTodoItemId === selectedId) ?? null;
  // The hook says what went wrong.
  const saveItem = (id: string, patch: { text?: string; kind?: FlowTodoKindENUM }): Promise<boolean> =>
    update.mutateAsync({ flowTodoItemId: id, body: patch }).then(() => true, () => false);
  // Guard against redundant selection churn: re-clicking the already-selected row
  // (e.g. a stray double click, or a click that lands while a window-focus refetch
  // is in flight) must not disturb selectedId — the functional form returns the
  // SAME reference when the id is unchanged, so React bails without touching the
  // still-mounted EditorPane's dirty draft.
  const selectItem = (id: string) => setSelectedId((prev) => (prev === id ? prev : id));

  // Sorted client-side by sortOrder: the optimistic PATCH updates the cached
  // sortOrder immediately, but list ORDER otherwise comes from the server
  // (svc sorts), which would flicker the dropped row back to its old slot
  // until the query settles.
  const openItems = useMemo(
    () => items.filter((i) => i.completedAt === null).slice().sort((a, b) => a.sortOrder - b.sortOrder),
    [items],
  );
  const doneItems = useMemo(() => items.filter((i) => i.completedAt !== null), [items]);
  const byFilter = (list: FlowTodoItemRead[]) =>
    filter === 'all' ? list : list.filter((i) => i.kind === KIND_BY_FILTER[filter]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const sortable = canEdit && filter === 'all';

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    const patch = buildReorderPatch(
      openItems.map((i) => ({ flowTodoItemId: i.flowTodoItemId, sortOrder: i.sortOrder })),
      String(e.active.id),
      String(e.over.id),
    );
    if (patch) update.mutate({ flowTodoItemId: patch.flowTodoItemId, body: { sortOrder: patch.sortOrder } });
  };

  // Open-only, to stay coherent with the toolbar pill badge (also open-only) and the
  // "Completed (n)" disclosure, which carries its own count for completed items.
  const counts = {
    all: openItems.length,
    todos: openItems.filter((i) => i.kind === FlowTodoKindENUM.TODO).length,
    ideas: openItems.filter((i) => i.kind === FlowTodoKindENUM.IDEA).length,
  };

  // Completing needs no position change — the item just drops out of openItems
  // (filtered by completedAt) into the completed group. Un-completing is the
  // mirror case: it re-enters openItems at its OLD sortOrder unless we assign it
  // a fresh one, which would pop it back into whatever slot it held before it was
  // completed instead of re-appending it to the bottom of the open list. openItems
  // already excludes this item (its completedAt is still non-null here), so
  // appending after its length gives the correct "past the last open row" slot —
  // sent in the same PATCH so the server-persisted order matches the optimistic
  // one and doesn't snap back on refetch.
  const toggle = (item: FlowTodoItemRead) => {
    if (item.completedAt === null) {
      update.mutate({ flowTodoItemId: item.flowTodoItemId, body: { completed: true } });
    } else {
      const sortOrder = computeInsertSortOrder(openItems, openItems.length);
      update.mutate({ flowTodoItemId: item.flowTodoItemId, body: { completed: false, sortOrder } });
    }
  };

  const chips: Array<{ key: Filter; label: string; testid: string }> = [
    { key: 'all', label: t('todos.filter.all', { count: counts.all }), testid: 'todos-filter-all' },
    { key: 'todos', label: t('todos.filter.todos', { count: counts.todos }), testid: 'todos-filter-todos' },
    { key: 'ideas', label: t('todos.filter.ideas', { count: counts.ideas }), testid: 'todos-filter-ideas' },
  ];

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 p-6"
      onKeyDownCapture={(e) => {
        if (e.key === 'Escape' && selectedId !== null) {
          e.stopPropagation(); // first Esc closes the pane; Dialog's own Esc handler closes the modal next time
          setSelectedId(null);
        }
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('todos.modalTitle')}</h2>
        <div className="flex gap-2">
          {chips.map((c) => (
            // eslint-disable-next-line no-restricted-syntax -- aria-pressed filter-chip toggle; no intent-button covers a status-colored filter chip
            <button
              key={c.key}
              type="button"
              data-testid={c.testid}
              aria-pressed={filter === c.key}
              onClick={() => setFilter(c.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                filter === c.key
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-black/10 bg-transparent text-foreground/70 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {canEdit && (
        <AddBar onAdd={(text, kind) => create.mutate({ text, kind })} />
      )}

      <div className="flex min-h-0 flex-1 gap-4">
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {byFilter(openItems).length === 0 && byFilter(doneItems).length === 0 ? (
            <div data-testid="todos-empty-state" className="flex h-full flex-col items-center justify-center text-center">
              <p className="font-medium">{t('todos.empty.title')}</p>
              <p className="text-sm text-muted-foreground">{t('todos.empty.body')}</p>
            </div>
          ) : (
            <>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={byFilter(openItems).map((i) => i.flowTodoItemId)} strategy={verticalListSortingStrategy}>
                  <ul className="space-y-1.5">
                    {byFilter(openItems).map((item) => (
                      <TodoRow
                        key={item.flowTodoItemId}
                        item={item}
                        canEdit={canEdit}
                        selected={selectedId === item.flowTodoItemId}
                        sortable={sortable}
                        onSelect={() => selectItem(item.flowTodoItemId)}
                        onToggle={() => toggle(item)}
                        onDelete={() => remove.mutate({ flowTodoItemId: item.flowTodoItemId })}
                        onAssist={() => sendToAssist(item)}
                        assistEnabled={assistEnabled}
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
              <CompletedGroup
                items={byFilter(doneItems)}
                canEdit={canEdit}
                onToggle={toggle}
                onDelete={(i) => remove.mutate({ flowTodoItemId: i.flowTodoItemId })}
                onSelect={(i) => selectItem(i.flowTodoItemId)}
                selectedId={selectedId}
              />
            </>
          )}
        </div>
        {selectedItem && (
          <EditorPane
            key={selectedItem.flowTodoItemId}
            item={selectedItem}
            canEdit={canEdit}
            assistEnabled={assistEnabled}
            onSave={(patch) => saveItem(selectedItem.flowTodoItemId, patch)}
            onDelete={() => { remove.mutate({ flowTodoItemId: selectedItem.flowTodoItemId }); setSelectedId(null); }}
            onAssist={() => sendToAssist(selectedItem)}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </div>
  );
}
