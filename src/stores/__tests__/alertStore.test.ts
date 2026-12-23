import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useAlertStore } from '../alertStore';

describe('alertStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useAlertStore.setState({ alerts: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('auto-dismisses after default ttl', () => {
    useAlertStore.getState().push({ variant: 'success', title: 'ok' });
    expect(useAlertStore.getState().alerts).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    expect(useAlertStore.getState().alerts).toHaveLength(0);
  });

  it('stays sticky when ttl is null', () => {
    useAlertStore.getState().push({ variant: 'error', title: 'sticky', ttl: null });
    vi.advanceTimersByTime(60_000);
    expect(useAlertStore.getState().alerts).toHaveLength(1);
  });

  it('replaces the alert with the same key, and its time begins anew (web-023-02)', () => {
    const { push } = useAlertStore.getState();
    push({ variant: 'info', title: 'one', dedupeKey: 'k' });
    vi.advanceTimersByTime(3000);
    push({ variant: 'info', title: 'two', dedupeKey: 'k' });
    expect(useAlertStore.getState().alerts.map((a) => a.title)).toEqual(['two']);
    vi.advanceTimersByTime(3000);
    expect(useAlertStore.getState().alerts.map((a) => a.title)).toEqual(['two']);
    vi.advanceTimersByTime(1000);
    expect(useAlertStore.getState().alerts).toHaveLength(0);
  });

  it('stores an optional action', () => {
    const onClick = vi.fn();
    useAlertStore.getState().push({
      variant: 'error',
      title: 'with action',
      ttl: null,
      action: { label: 'Show details', onClick },
    });
    const alert = useAlertStore.getState().alerts[0]!;
    expect(alert.action?.label).toBe('Show details');
    alert.action?.onClick();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('assigns distinct ids to two pushes in the same tick', () => {
    useAlertStore.getState().push({ variant: 'info', title: 'a', ttl: null });
    useAlertStore.getState().push({ variant: 'info', title: 'b', ttl: null });
    const [a, b] = useAlertStore.getState().alerts;
    expect(a!.id).not.toBe(b!.id);
  });

  it('clears the pending auto-dismiss timer when an alert is dismissed manually', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    useAlertStore.getState().push({ variant: 'info', title: 'manual', ttl: 4000 });
    const id = useAlertStore.getState().alerts[0]!.id;

    useAlertStore.getState().dismiss(id);
    expect(useAlertStore.getState().alerts).toHaveLength(0);
    expect(clearSpy).toHaveBeenCalled();

    // The timer must NOT fire later (no setState-after-remove on a stale id).
    expect(() => vi.advanceTimersByTime(4000)).not.toThrow();
    expect(useAlertStore.getState().alerts).toHaveLength(0);
    clearSpy.mockRestore();
  });

  it('does not leak a timer entry after auto-dismiss fires', () => {
    useAlertStore.getState().push({ variant: 'info', title: 'auto', ttl: 1000 });
    const id = useAlertStore.getState().alerts[0]!.id;
    vi.advanceTimersByTime(1000);
    expect(useAlertStore.getState().alerts).toHaveLength(0);
    // Dismissing an already-removed id is a harmless no-op (no second clear crash).
    expect(() => useAlertStore.getState().dismiss(id)).not.toThrow();
  });
});
