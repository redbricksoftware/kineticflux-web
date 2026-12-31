import { describe, expect, it } from 'vitest';
import { anchorFor, type PipAnchor } from './handlePositions';

const anchors = (...list: Array<[string, boolean?]>) =>
  new Map<string, PipAnchor>(list.map(([path, isCollapsed], y) => [path, { path, x: 0, y, isCollapsed }]));

describe('where the line of a source field starts', () => {
  it('is its own pip, also when the object around it has one', () => {
    expect(anchorFor('$.a.b', anchors(['$.a'], ['$.a.b']))?.path).toBe('$.a.b');
  });

  it('is the collapsed object it is in', () => {
    expect(anchorFor('$.a.b.c', anchors(['$.a', true]))?.path).toBe('$.a');
    expect(anchorFor("$.a['b-c']", anchors(['$.a', true]))?.path).toBe('$.a');
  });

  it('is nowhere for a field that is gone, or one that only starts with the same letters', () => {
    expect(anchorFor('$.a.gone', anchors(['$.a']))).toBeUndefined();
    expect(anchorFor('$.ab', anchors(['$.a', true]))).toBeUndefined();
  });
});
