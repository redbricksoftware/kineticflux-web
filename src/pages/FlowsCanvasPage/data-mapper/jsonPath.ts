import { formatDataPath, parseDataPath } from '@kineticflux/shared-dto/components/data-mapper/dataPath';
import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';

/**
 * The runner's reading and writing (runner/src/components/data-mapper/jsonPath.ts), so that the preview reads,
 * writes and refuses what a run does. The paths themselves are those of shared-dto's dataPath.ts.
 */
type Segment = string | number;

const MAX_ARRAY_INDEX = 10_000;
/** By how much one write may make an array longer. */
const ARRAY_GROW_WINDOW = 1_000;

const parsePath = (path: string): Segment[] => parseDataPath(path).map((step) => (step.kind === 'prop' ? step.name : step.index));

export function jsonPathRead(value: unknown, path: string): unknown {
  let cursor = value;
  for (const segment of parsePath(path)) {
    if (typeof cursor !== 'object' || cursor === null || Array.isArray(cursor) !== (typeof segment === 'number')) return undefined;
    cursor = (cursor as Record<Segment, unknown>)[segment];
  }
  return cursor;
}

/** The objects and arrays below each target that jsonPathWrite made itself. */
const ownContainers = new WeakMap<object, WeakSet<object>>();

/**
 * Writes `value` at `path`. What an earlier write put into the target can belong to the sample, which must
 * not change: before something is written into it, it is copied, one level at a time and once.
 */
export function jsonPathWrite(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments = parsePath(path);
  if (segments.length === 0) throw new Error(`jsonPath: cannot write to root path '$'`);
  let own = ownContainers.get(target);
  if (!own) ownContainers.set(target, (own = new WeakSet()));

  let cursor: Record<Segment, unknown> = target;
  segments.forEach((segment, i) => {
    if (typeof segment === 'number') growTo(cursor as unknown as unknown[], segment, path);
    if (i === segments.length - 1) {
      cursor[segment] = value;
      return;
    }
    let child = cursor[segment];
    if (typeof segment === 'number' ? child === undefined : !Object.hasOwn(cursor, segment)) child = typeof segments[i + 1] === 'number' ? [] : {};
    // A run fails here too: a text or a number has nothing below it.
    if (typeof child !== 'object' || child === null) throw new Error(`${nameOf(segments.slice(0, i + 1))} is ${child === null || child === undefined ? 'empty' : `a ${typeof child}`} already, so nothing can be written to '${path}'`);
    if (!own.has(child)) {
      child = Array.isArray(child) ? [...(child as unknown[])] : { ...child };
      own.add(child as object);
    }
    cursor[segment] = child;
    cursor = child as Record<Segment, unknown>;
  });
}

function growTo(array: unknown[], index: number, path: string): void {
  if (index > MAX_ARRAY_INDEX || index > array.length + ARRAY_GROW_WINDOW) throw new Error(`jsonPath: array index ${index} in path '${path}' exceeds the allowed bound`);
  // An object has no length: it gets the index as a key.
  while (array.length <= index) array.push(undefined);
}

const nameOf = (segments: Segment[]) =>
  `'${formatDataPath(segments.map((s): PathStep => (typeof s === 'number' ? { kind: 'index', index: s } : { kind: 'prop', name: s })))}'`;
