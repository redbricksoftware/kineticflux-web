/**
 * The runner's paths (runner/src/components/data-mapper/jsonPath.ts), so that the preview reads, writes and
 * refuses what a run does: `$`, `$.address.street`, `$.items[0].sku`, and nothing else. A name of a segment
 * that would lead to a prototype is refused.
 */
type Segment = string | number;

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const SEGMENT_RE = /^(?:\.([A-Za-z_$][A-Za-z0-9_$]*)|\[(\d+)\])/;
const MAX_ARRAY_INDEX = 10_000;
/** By how much one write may make an array longer. */
const ARRAY_GROW_WINDOW = 1_000;

function parsePath(path: string): Segment[] {
  if (!path.startsWith('$')) throw new Error(`jsonPath: path must start with $: ${path}`);
  const segments: Segment[] = [];
  for (let rest = path.slice(1); rest !== ''; ) {
    const match = SEGMENT_RE.exec(rest);
    if (!match) throw new Error(`jsonPath: unparseable segment near '${rest}' in path '${path}'`);
    const [text, name, index] = match;
    if (name !== undefined && FORBIDDEN_KEYS.has(name)) throw new Error(`jsonPath: forbidden segment '${name}' in path '${path}'`);
    segments.push(name ?? Number(index));
    rest = rest.slice(text.length);
  }
  return segments;
}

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

const nameOf = (segments: Segment[]) => `'$${segments.map((s) => (typeof s === 'number' ? `[${s}]` : `.${s}`)).join('')}'`;
