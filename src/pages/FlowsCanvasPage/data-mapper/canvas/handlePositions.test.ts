import { describe, expect, it } from 'vitest';
import { anchorFor, mappingLine, type PipAnchor } from './handlePositions';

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

describe('the buttons of a line', () => {
  const at = (x: number, y: number): PipAnchor => ({ path: '$', x, y });

  it('are level with the target field, wherever the line comes from', () => {
    expect(mappingLine(at(0, 500), at(360, 40), true)).toMatchObject({ y: 40, right: 348 });
    expect(mappingLine(at(0, 10), at(360, 84), true)).toMatchObject({ y: 84, right: 348 });
    expect(mappingLine(at(0, 500), at(360, 40), true).path).toMatch(/ 264 40 H 360$/);
  });

  it('are elsewhere for a second line to the same field', () => {
    const second = mappingLine(at(0, 500), at(360, 40), false);
    expect(second.y).toBe(270);
    expect(second.right).toBeLessThan(250);
  });
});
