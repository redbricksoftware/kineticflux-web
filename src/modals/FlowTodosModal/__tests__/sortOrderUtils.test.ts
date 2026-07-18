import { describe, it, expect } from 'vitest';
import { computeInsertSortOrder, buildReorderPatch } from '../sortOrderUtils';

describe('computeInsertSortOrder', () => {
  const items = [{ sortOrder: 1000 }, { sortOrder: 2000 }, { sortOrder: 3000 }];

  it('returns 1000 for an empty list', () => {
    expect(computeInsertSortOrder([], 0)).toBe(1000);
  });
  it('inserts before the first item', () => {
    expect(computeInsertSortOrder(items, 0)).toBe(0); // 1000 - 1000
  });
  it('inserts at a midpoint between neighbors', () => {
    expect(computeInsertSortOrder(items, 1)).toBe(1500);
    expect(computeInsertSortOrder(items, 2)).toBe(2500);
  });
  it('appends after the last item', () => {
    expect(computeInsertSortOrder(items, 3)).toBe(4000);
  });
});

describe('buildReorderPatch', () => {
  const open = [
    { flowTodoItemId: 'a', sortOrder: 1000 },
    { flowTodoItemId: 'b', sortOrder: 2000 },
    { flowTodoItemId: 'c', sortOrder: 3000 },
  ];
  it('computes the midpoint sortOrder for a downward move', () => {
    expect(buildReorderPatch(open, 'a', 'c')).toEqual({ flowTodoItemId: 'a', sortOrder: 4000 });
  });
  it('computes the midpoint for an upward move', () => {
    expect(buildReorderPatch(open, 'c', 'a')).toEqual({ flowTodoItemId: 'c', sortOrder: 0 });
  });
  it('returns null when dropped on itself', () => {
    expect(buildReorderPatch(open, 'b', 'b')).toBeNull();
  });
});
