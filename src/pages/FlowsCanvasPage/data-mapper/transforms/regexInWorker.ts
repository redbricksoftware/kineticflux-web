import { useSyncExternalStore } from 'react';

/**
 * Runs the regular expressions of the preview outside of the page. A pattern such as `(a+)+$`
 * can take longer than anybody lives, and no limit on its length prevents that: only something
 * that can be stopped from outside may run it. The runner stops there after the same time.
 */
export interface RegexJob {
  pattern: string;
  flags: string;
  replacement: string;
  input: string;
}

/** Gives the result, or throws: RegexPending while there is none yet, an Error when there will be none. */
export type RegexReplace = (job: RegexJob) => string;

export class RegexPending extends Error {}

export const REGEX_TIMEOUT_MS = 100;
/** All that is remembered, in characters. Far more than one preview needs. */
const MEMORY_MAX = 50_000_000;

type Answer = { value: string } | { error: string };

const answers = new Map<string, Answer>();
let remembered = 0;
let queue: { key: string; job: RegexJob }[] = [];
let running: string | null = null;
let worker: Worker | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const keyOf = ({ pattern, flags, replacement, input }: RegexJob) => JSON.stringify([pattern, flags, replacement, input]);

/** A new function with each answer, so that a memo with it in its dependencies is worked out again. */
const newReader = (): RegexReplace => (job) => {
  const key = keyOf(job);
  const answer = answers.get(key);
  if (!answer) {
    if (running !== key && !queue.some((q) => q.key === key)) queue.push({ key, job });
    next();
    throw new RegexPending();
  }
  if ('error' in answer) throw new Error(`REGEX_REPLACE: ${answer.error}`);
  return answer.value;
};
let reader = newReader();

function stopWorker(): void {
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
}

function settle(answer: Answer): void {
  if (running === null) return;
  clearTimeout(timer);
  if (remembered > MEMORY_MAX) {
    answers.clear();
    remembered = 0;
  }
  answers.set(running, answer);
  remembered += running.length + ('value' in answer ? answer.value.length : 0);
  running = null;
  reader = newReader();
  listeners.forEach((tell) => tell());
  next();
}

function next(): void {
  if (running !== null) return;
  const first = queue.shift();
  if (!first) return;
  running = first.key;
  try {
    worker ??= startWorker();
    worker.postMessage(first.job);
  } catch {
    // Not at once: the reader that asked is still rendering.
    queueMicrotask(() => settle({ error: 'no preview in this browser' }));
  }
}

function startWorker(): Worker {
  const started = new Worker(new URL('./regex.worker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data }: MessageEvent<{ started: true } | { value: string }>) => {
    if ('value' in data) return settle(data);
    // The second wait lets an answer through that came while the page itself was busy.
    timer = setTimeout(() => {
      timer = setTimeout(() => {
        stopWorker();
        settle({ error: `took longer than ${REGEX_TIMEOUT_MS} ms` });
      }, 0);
    }, REGEX_TIMEOUT_MS);
  };
  started.onerror = () => {
    stopWorker();
    settle({ error: 'no preview in this browser' });
  };
  return started;
}

function subscribe(tell: () => void): () => void {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
    if (listeners.size > 0) return;
    stopWorker();
    answers.clear();
    remembered = 0;
    queue = [];
    running = null;
    reader = newReader();
  };
}

/** For a preview that is rendered: it is rendered again when a result comes. */
export function useRegexReplace(): RegexReplace {
  return useSyncExternalStore(subscribe, () => reader);
}
