import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';
import { BuiltinTab } from './BuiltinTab';
import type { RegexJob } from './regexInWorker';
import './regex.worker';

const handle = self.onmessage as unknown as (e: { data: RegexJob }) => void;
self.onmessage = null;

/** The real handler of the worker, in a stand-in for the thread: a pattern that backtracks never comes back. */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  stopped = false;
  jobs: RegexJob[] = [];
  constructor() { FakeWorker.all.push(this); }
  terminate() { this.stopped = true; }
  postMessage(job: RegexJob) {
    this.jobs.push(job);
    queueMicrotask(() => {
      if (job.pattern === '(a+)+$') return this.onmessage?.({ data: { started: true } });
      const post = vi.spyOn(self, 'postMessage').mockImplementation(((data: unknown) => this.onmessage?.({ data })) as never);
      handle({ data: job });
      post.mockRestore();
    });
  }
}

const step = (pattern: string) => ({ kind: 'builtin' as const, op: BuiltinOpENUM.REGEX_REPLACE, args: { pattern, flags: 'g', replacement: '-' } });
const tab = (...patterns: string[]) => <BuiltinTab initialValue="aa!" recordSource={{}} steps={patterns.map(step)} onChange={vi.fn()} />;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('regular expressions of the preview (web-040-05)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('run in a worker, one after the other', async () => {
    render(tab('a', '!'));
    expect(screen.getAllByText('…')).toHaveLength(1);
    await wait(0);
    expect(screen.getByText('"--!"')).toBeInTheDocument();
    expect(screen.getByText('"---"')).toBeInTheDocument();
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('are stopped after 100 ms, and the next one gets a worker of its own', async () => {
    const { rerender } = render(tab('(a+)+$'));
    await wait(90);
    expect(FakeWorker.all[0]!.stopped).toBe(false);
    await wait(20);
    expect(FakeWorker.all[0]!.stopped).toBe(true);
    expect(screen.getByText(/REGEX_REPLACE: took longer than 100 ms/)).toBeInTheDocument();
    rerender(tab('a'));
    await wait(0);
    expect(screen.getByText('"--!"')).toBeInTheDocument();
    rerender(tab('(a+)+$'));
    await wait(200);
    expect(FakeWorker.all.flatMap((w) => w.jobs).filter((j) => j.pattern === '(a+)+$')).toHaveLength(1);
  });

  it('are not waited for when the preview is closed', async () => {
    const { unmount } = render(tab('(a+)+$'));
    await wait(10);
    unmount();
    expect(FakeWorker.all[0]!.stopped).toBe(true);
  });

  it('say so where a browser has no worker', async () => {
    vi.stubGlobal('Worker', undefined);
    render(tab('a'));
    await wait(0);
    expect(screen.getByText(/no preview in this browser/)).toBeInTheDocument();
  });
});
