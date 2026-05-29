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
});
