import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useErrorConsoleStore, RING_CAP, DEDUP_WINDOW_MS } from '../errorConsoleStore';

const MUTE_KEY = 'kf_error_console_muted';

describe('errorConsoleStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
    useErrorConsoleStore.setState({ entries: [], muted: new Set<string>() });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function pushEntry(id: string, at = Date.now()) {
    useErrorConsoleStore.getState().push({
      id,
      boundary: 'save',
      summary: `summary ${id}`,
      error: new Error(`boom ${id}`),
      at,
    });
  }

  it('inserts entries newest-first', () => {
    pushEntry('a', 1000);
    pushEntry('b', 2000);
    const entries = useErrorConsoleStore.getState().entries;
    expect(entries.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('caps the ring buffer at RING_CAP', () => {
    for (let i = 0; i < RING_CAP + 10; i++) pushEntry(`id-${i}`, i);
    expect(useErrorConsoleStore.getState().entries).toHaveLength(RING_CAP);
  });

  it('dedups within DEDUP_WINDOW_MS and increments count', () => {
    const t0 = 10_000;
    pushEntry('canvas.save', t0);
    pushEntry('canvas.save', t0 + DEDUP_WINDOW_MS - 1);
    const entries = useErrorConsoleStore.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]!.count).toBe(2);
    expect(entries[0]!.at).toBe(t0 + DEDUP_WINDOW_MS - 1);
  });

  it('treats entries outside DEDUP_WINDOW_MS as new', () => {
    const t0 = 10_000;
    pushEntry('canvas.save', t0);
    pushEntry('canvas.save', t0 + DEDUP_WINDOW_MS + 1);
    expect(useErrorConsoleStore.getState().entries).toHaveLength(2);
  });

  it('mute prevents future inserts and persists to sessionStorage', () => {
    useErrorConsoleStore.getState().mute('canvas.save');
    pushEntry('canvas.save');
    expect(useErrorConsoleStore.getState().entries).toHaveLength(0);
    expect(JSON.parse(sessionStorage.getItem(MUTE_KEY) ?? '[]')).toEqual(['canvas.save']);
  });

  it('hydrates muted set from sessionStorage', async () => {
    sessionStorage.setItem(MUTE_KEY, JSON.stringify(['x', 'y']));
    const { hydrateMutedFromSession } = await import('../errorConsoleStore');
    hydrateMutedFromSession();
    expect(useErrorConsoleStore.getState().muted.has('x')).toBe(true);
    expect(useErrorConsoleStore.getState().muted.has('y')).toBe(true);
  });

  it('clear() empties entries but keeps mute list', () => {
    pushEntry('a');
    useErrorConsoleStore.getState().mute('z');
    useErrorConsoleStore.getState().clear();
    expect(useErrorConsoleStore.getState().entries).toEqual([]);
    expect(useErrorConsoleStore.getState().muted.has('z')).toBe(true);
  });
});
