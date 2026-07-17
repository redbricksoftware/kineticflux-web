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
