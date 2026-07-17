import { describe, it, expect } from 'vitest';
import { computeInsertSortOrder } from '../sortOrderUtils';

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
