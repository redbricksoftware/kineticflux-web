import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRunEvents } from './useRunEvents';

// Stub EventSource as a class with mock dispatch helpers.
class StubEventSource {
  static instances: StubEventSource[] = [];
  url: string;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  listeners: Map<string, EventListener[]> = new Map();
  closed = false;

  constructor(url: string) {
    this.url = url;
    StubEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: EventListener) {
    const arr = this.listeners.get(type) ?? [];
    arr.push(listener);
    this.listeners.set(type, arr);
  }

  removeEventListener(type: string, listener: EventListener) {
    const arr = this.listeners.get(type) ?? [];
    this.listeners.set(type, arr.filter((l) => l !== listener));
  }

  dispatch(type: string, data: unknown, id = '1-0') {
    const ev = new MessageEvent(type, { data: JSON.stringify(data), lastEventId: id });
    (this.listeners.get(type) ?? []).forEach((l) => l(ev));
  }

  close() {
    this.closed = true;
  }
}

const originalEventSource = (global as unknown as { EventSource: unknown }).EventSource;

beforeEach(() => {
  StubEventSource.instances = [];
  (global as unknown as { EventSource: typeof StubEventSource }).EventSource = StubEventSource;
});

afterEach(() => {
  (global as unknown as { EventSource: unknown }).EventSource = originalEventSource;
});

describe('useRunEvents', () => {
  it('opens an EventSource against the right URL', () => {
    renderHook(() => useRunEvents('org-1', 'fr-1'));
    expect(StubEventSource.instances[0]!.url).toContain('/organizations/org-1/runs/fr-1/events');
  });

  it('does not open an EventSource when flowRunId is null', () => {
    renderHook(() => useRunEvents('org-1', null));
    expect(StubEventSource.instances).toHaveLength(0);
  });

  it('updates vertexStatus on vertex-* events', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const es = StubEventSource.instances[0]!;
    act(() => {
      es.dispatch('run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
      es.dispatch('vertex-started', { type: 'vertex-started', runId: 'fr-1', vertexId: 'v1', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v1')).toBe('building');
    act(() => {
      es.dispatch('vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'v1', ts: 't' });
    });
    expect(result.current.vertexStatus.get('v1')).toBe('built');
  });

  it('maps all vertex event types correctly', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const es = StubEventSource.instances[0]!;
    const cases: Array<[string, unknown, string]> = [
      ['vertex-started', { type: 'vertex-started', runId: 'fr-1', vertexId: 'va', ts: 't' }, 'building'],
      ['vertex-built', { type: 'vertex-built', runId: 'fr-1', vertexId: 'vb', ts: 't' }, 'built'],
      ['vertex-failed', { type: 'vertex-failed', runId: 'fr-1', vertexId: 'vc', ts: 't', error: { errorType: 'E', message: 'm' } }, 'failed'],
      ['vertex-failed-handled', { type: 'vertex-failed-handled', runId: 'fr-1', vertexId: 'vd', ts: 't', error: { errorType: 'E', message: 'm' } }, 'failed-handled'],
      ['vertex-cancelled', { type: 'vertex-cancelled', runId: 'fr-1', vertexId: 've', ts: 't' }, 'cancelled'],
      ['vertex-skipped', { type: 'vertex-skipped', runId: 'fr-1', vertexId: 'vf', ts: 't', reason: 'upstream-failed' }, 'skipped'],
    ];
    act(() => {
      for (const [evType, data] of cases) {
        es.dispatch(evType, data);
      }
    });
    expect(result.current.vertexStatus.get('va')).toBe('building');
    expect(result.current.vertexStatus.get('vb')).toBe('built');
    expect(result.current.vertexStatus.get('vc')).toBe('failed');
    expect(result.current.vertexStatus.get('vd')).toBe('failed-handled');
    expect(result.current.vertexStatus.get('ve')).toBe('cancelled');
    expect(result.current.vertexStatus.get('vf')).toBe('skipped');
  });

  it('starts with runStatus idle', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    expect(result.current.runStatus).toBe('idle');
  });

  it('sets runStatus to running on run-started', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const es = StubEventSource.instances[0]!;
    act(() => {
      es.dispatch('run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
    });
    expect(result.current.runStatus).toBe('running');
  });

  it('flips runStatus on run-finished', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const es = StubEventSource.instances[0]!;
    act(() => {
      es.dispatch('run-started', { type: 'run-started', runId: 'fr-1', ts: 't' });
      es.dispatch('run-finished', { type: 'run-finished', runId: 'fr-1', ts: 't', status: 'SUCCEEDED' });
    });
    expect(result.current.runStatus).toBe('succeeded');
  });

  it('maps all run-finished statuses', () => {
    const cases: Array<[string, string]> = [
      ['SUCCEEDED', 'succeeded'],
      ['FAILED', 'failed'],
      ['TIMED_OUT', 'timed_out'],
      ['CANCELLED', 'cancelled'],
    ];
    for (const [apiStatus, expected] of cases) {
      const { result } = renderHook(() => useRunEvents('org-1', `fr-${apiStatus}`));
      const es = StubEventSource.instances[StubEventSource.instances.length - 1]!;
      act(() => {
        es.dispatch('run-finished', { type: 'run-finished', runId: `fr-${apiStatus}`, ts: 't', status: apiStatus });
      });
      expect(result.current.runStatus).toBe(expected);
    }
  });

  it('closes EventSource when flowRunId becomes null', () => {
    const { rerender } = renderHook(
      ({ id }: { id: string | null }) => useRunEvents('org-1', id),
      { initialProps: { id: 'fr-1' as string | null } },
    );
    const es = StubEventSource.instances[0]!;
    rerender({ id: null });
    expect(es.closed).toBe(true);
  });

  it('records lastEventId from SSE frames', () => {
    const { result } = renderHook(() => useRunEvents('org-1', 'fr-1'));
    const es = StubEventSource.instances[0]!;
    act(() => {
      es.dispatch('run-started', { type: 'run-started', runId: 'fr-1', ts: 't' }, '5-0');
    });
    expect(result.current.lastEventId).toBe('5-0');
  });
});
