/**
 * Fractional-ordering insert position. `openItems` is the visually-ordered
 * open list WITHOUT the dragged item; `toIndex` is the drop slot in that list.
 */
export function computeInsertSortOrder(openItems: Array<{ sortOrder: number }>, toIndex: number): number {
  const before = openItems[toIndex - 1]?.sortOrder;
  const after = openItems[toIndex]?.sortOrder;
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return (after as number) - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

export interface ReorderableItem {
  flowTodoItemId: string;
  sortOrder: number;
}

/**
 * dnd-kit onDragEnd → PATCH body. `openItems` is the current visual open list;
 * `activeId` the dragged row, `overId` the row it was dropped on.
 */
export function buildReorderPatch(
  openItems: ReorderableItem[],
  activeId: string,
  overId: string,
): { flowTodoItemId: string; sortOrder: number } | null {
  if (activeId === overId) return null;
  const without = openItems.filter((i) => i.flowTodoItemId !== activeId);
  const overIndexInFull = openItems.findIndex((i) => i.flowTodoItemId === overId);
  const activeIndexInFull = openItems.findIndex((i) => i.flowTodoItemId === activeId);
  if (overIndexInFull === -1 || activeIndexInFull === -1) return null;
  // Dropping below pushes the slot one past the over-row; above takes its slot.
  const toIndex = activeIndexInFull < overIndexInFull
    ? without.findIndex((i) => i.flowTodoItemId === overId) + 1
    : without.findIndex((i) => i.flowTodoItemId === overId);
  return { flowTodoItemId: activeId, sortOrder: computeInsertSortOrder(without, toIndex) };
}
