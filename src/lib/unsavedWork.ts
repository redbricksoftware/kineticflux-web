import { useEffect, useSyncExternalStore } from 'react';

/** What a reload was refused for, and stays on the screen because something there cannot be fetched again. */
export interface KeptAfterRefusal {
  /** Whether anything on the screen still uses it. */
  isShown: () => boolean;
  retry: () => Promise<unknown>;
  drop: () => void;
}

let kept: ReadonlySet<KeptAfterRefusal> = new Set();
const listeners = new Set<() => void>();

function setKept(next: ReadonlySet<KeptAfterRefusal>): void {
  kept = next;
  for (const listener of listeners) listener();
}

export function keepAfterRefusal(entry: KeptAfterRefusal): void {
  if (!kept.has(entry)) setKept(new Set([...kept, entry]));
  // A field that is gone, or was given another value by the page, tells nobody.
  watch ??= setInterval(dropWhenOver, 1000);
}

export function forgetRefusal(entry: KeptAfterRefusal): void {
  if (kept.has(entry)) setKept(new Set([...kept].filter((other) => other !== entry)));
}

const holds = new Set<symbol>();
let watch: ReturnType<typeof setInterval> | undefined;

/** Something on the screen that cannot be fetched again. Returns what ends it. */
function hold(): () => void {
  const id = Symbol();
  holds.add(id);
  return () => {
    holds.delete(id);
    // Not at once: an effect that runs again holds again, and so does what comes in its place.
    queueMicrotask(dropWhenOver);
  };
}

/**
 * While this is true, a 403 or 404 on a reload does not take the page away (web-924-05): `newQueryCache`
 * keeps the data, and `RefusedBanner` says why. It is so while
 * - a component says so (`useUnsavedWork`), as every open dialog does;
 * - something that changes data was sent and not answered (`holdWhileRunning`);
 * - a field on the page has another text than before a person typed in it, or than what was saved last.
 *   Nobody has to say this one: a page that nobody thought of here keeps what was typed too.
 */
export const hasUnsavedWork = (): boolean => holds.size > 0 || [...typedIn].some(isStillTyped);

function dropWhenOver(): void {
  drop(hasUnsavedWork() ? [...kept].filter((entry) => !entry.isShown()) : [...kept]);
}

function drop(dropped: KeptAfterRefusal[]): void {
  if (dropped.length > 0) setKept(new Set([...kept].filter((entry) => !dropped.includes(entry))));
  if (kept.size === 0) {
    clearInterval(watch);
    watch = undefined;
  }
  for (const entry of dropped) entry.drop();
}

/** For another organization or another person: nothing of the one before stays, whatever holds it. */
export function dropAllAfterRefusal(): void {
  typedIn.clear();
  drop([...kept]);
}

/** What a component has on the screen and cannot get again: unsaved edits, a wizard, a value that is shown once. */
export function useUnsavedWork(active: boolean): void {
  useEffect(() => (active ? hold() : undefined), [active]);
}

const running = new Map<object, { release: () => void; typed: [TextField, string][] }>();
/** The answer may bring a value that is shown once, and what shows it is on the screen only a moment later. */
const UNTIL_SHOWN_MS = 1000;

/** For a `MutationCache`. */
export const holdWhileRunning = {
  onMutate: (_variables: unknown, mutation: object): void => {
    running.set(mutation, { release: hold(), typed: [...typedIn].filter(isStillTyped).map((field) => [field, valueOf(field)]) });
  },
  /** What was sent is saved: from now on only another text is a change. Text typed since then was not sent. */
  onSuccess: (_data: unknown, variables: unknown, _result: unknown, mutation: object): void => {
    const typed = running.get(mutation)?.typed ?? [];
    if (typed.length === 0) return;
    const sent = valuesIn(variables);
    for (const [field, value] of typed) if (sent.has(value.trim()) || sent.has(canonicalJson(value))) before.set(field, value);
  },
  onSettled: (_data: unknown, _error: unknown, _variables: unknown, _result: unknown, mutation: object): void => {
    const release = running.get(mutation)?.release;
    running.delete(mutation);
    if (release) setTimeout(release, UNTIL_SHOWN_MS);
  },
};

/** Every value in what a mutation sends, as a field shows it, and every object in it as JSON. */
function valuesIn(sent: unknown): ReadonlySet<string> {
  const values = new Set<string>();
  const seen = new Set<object>();
  const add = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) {
      values.add(String(value ?? '').trim());
      return;
    }
    const isPlain = Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype;
    if (!isPlain || seen.has(value)) return;
    seen.add(value);
    values.add(jsonOf(value));
    Object.values(value).forEach(add);
  };
  if (sent !== undefined) add(sent);
  return values;
}

function jsonOf(value: unknown): string {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return ''; // has a bigint, or itself, in it
  }
}

/** The text of a field for JSON as `valuesIn` has it; any other text as it is. */
function canonicalJson(text: string): string {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'string' ? value.trim() : jsonOf(value);
  } catch {
    return text;
  }
}

type TextField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const typedIn = new Set<TextField>();
const before = new WeakMap<TextField, string>();

// What only filters a list is no work: a search field, and all in a `role="search"`. Nor is a control that
// saves or acts at once: it, or something around it, says `data-acts-at-once`.
const textFieldOf = ({ target }: Event): TextField | null =>
  target instanceof Element && target.matches('input:not([type=search], [role=searchbox]), textarea, select') && !target.closest('[role=search], [data-acts-at-once]') ? (target as TextField) : null;

const valueOf = (field: TextField): string => (field instanceof HTMLInputElement && /^(checkbox|radio)$/.test(field.type) ? String(field.checked) : field.value);
const isStillTyped = (field: TextField): boolean => field.isConnected && valueOf(field) !== before.get(field);

/** Everything in these parts of the page is saved, also what was sent in another form than it is typed in. */
export function fieldsAreSaved(...parts: (ParentNode & Node)[]): void {
  for (const field of typedIn) {
    // What is refused there and then was not sent.
    if (field.getAttribute('aria-invalid') !== 'true' && parts.some((part) => part.contains(field))) before.set(field, valueOf(field));
  }
  queueMicrotask(dropWhenOver);
}

if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (event) => {
    const field = textFieldOf(event);
    if (field && !typedIn.has(field)) before.set(field, valueOf(field));
  }, true);
  document.addEventListener('input', (event) => {
    const field = textFieldOf(event);
    if (!field) return;
    for (const other of typedIn) if (!isStillTyped(other)) typedIn.delete(other);
    if (!before.has(field)) before.set(field, 'defaultValue' in field ? field.defaultValue : '');
    typedIn.add(field);
    queueMicrotask(dropWhenOver);
  }, true);
}

export function useKeptAfterRefusal(): ReadonlySet<KeptAfterRefusal> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => kept,
  );
}
