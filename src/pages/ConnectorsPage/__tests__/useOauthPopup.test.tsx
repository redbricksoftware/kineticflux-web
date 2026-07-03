import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, fireEvent } from '@testing-library/react';
import { useOauthPopup } from '../useOauthPopup';

const SVC_ORIGIN = 'http://localhost:3000';

// Minimal test harness component that uses the hook
interface HarnessProps {
  onSuccess: (p: { id: string }) => void;
  onError: (msg: string) => void;
  canceledMessage?: string;
}

function Harness({ onSuccess, onError, canceledMessage }: HarnessProps) {
  const { openPopup } = useOauthPopup<{ id: string }>({
    messageType: 'test-oauth',
    extractSuccess: (data) => {
      const d = data as { ok: boolean; id?: unknown };
      if (typeof d.id === 'string') return { id: d.id };
      return null;
    },
    onSuccess,
    onError,
    canceledMessage,
  });

  return (
    <button
      type="button"
      onClick={() => openPopup('https://example.com/oauth', 'kf-test')}
      data-testid="open-btn"
    >
      Open
    </button>
  );
}

describe('useOauthPopup', () => {
  let originalApiBase: string | undefined;

  beforeEach(() => {
    originalApiBase = import.meta.env.VITE_API_BASE_URL;
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = SVC_ORIGIN;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = originalApiBase;
  });

  it('calls onSuccess when a valid success postMessage arrives from expected origin', () => {
    const onSuccess = vi.fn();
    render(<Harness onSuccess={onSuccess} onError={vi.fn()} />);

    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: SVC_ORIGIN,
          data: { type: 'test-oauth', ok: true, id: 'ci-123' },
        }),
      );
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 'ci-123' });
  });

  it('calls onError when a failure postMessage arrives', () => {
    const onError = vi.fn();
    render(<Harness onSuccess={vi.fn()} onError={onError} />);

    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: SVC_ORIGIN,
          data: { type: 'test-oauth', ok: false, message: 'User denied' },
        }),
      );
    });

    expect(onError).toHaveBeenCalledWith('User denied');
  });

  it('ignores postMessages from unexpected origins', () => {
    const onSuccess = vi.fn();
    render(<Harness onSuccess={onSuccess} onError={vi.fn()} />);

    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: 'https://evil.example.com',
          data: { type: 'test-oauth', ok: true, id: 'ci-evil' },
        }),
      );
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('ignores postMessages with a different type', () => {
    const onSuccess = vi.fn();
    render(<Harness onSuccess={onSuccess} onError={vi.fn()} />);

    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: SVC_ORIGIN,
          data: { type: 'slack-oauth', ok: true, id: 'ci-123' },
        }),
      );
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('openPopup calls window.open with the given URL and window name', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as Window);
    const { getByTestId } = render(<Harness onSuccess={vi.fn()} onError={vi.fn()} />);

    fireEvent.click(getByTestId('open-btn'));

    expect(openSpy).toHaveBeenCalledWith(
      'https://example.com/oauth',
      'kf-test',
      expect.stringContaining('width='),
    );
  });

  it('cleans up the event listener on unmount (no lingering listeners)', () => {
    const onSuccess = vi.fn();
    const { unmount } = render(<Harness onSuccess={onSuccess} onError={vi.fn()} />);
    unmount();

    act(() => {
      fireEvent(
        window,
        new MessageEvent('message', {
          origin: SVC_ORIGIN,
          data: { type: 'test-oauth', ok: true, id: 'ci-after-unmount' },
        }),
      );
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('calls onError with canceledMessage when popup is closed before postMessage', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();

    // Simulate a popup that starts open but closes after a tick
    const mockPopup = { closed: false } as Window & { closed: boolean };
    vi.spyOn(window, 'open').mockReturnValue(mockPopup);

    const { getByTestId } = render(
      <Harness onSuccess={vi.fn()} onError={onError} canceledMessage="OAuth connection was canceled." />,
    );

    // Open the popup
    fireEvent.click(getByTestId('open-btn'));

    // Simulate popup being closed by the user
    mockPopup.closed = true;

    // Advance timer past the 500ms poll interval
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(onError).toHaveBeenCalledWith('OAuth connection was canceled.');

    vi.useRealTimers();
  });

  // WEB-BUG-006: Harness's extractSuccess is a fresh inline closure every
  // render (matching real callers like ConnectWithSlackButton), so the
  // message-listener effect tears down and re-subscribes on every re-render.
  // The bug: that effect's cleanup used to also clearPoll(), killing the
  // popup-close poll installed by openPopup on any such re-render — e.g. a
  // refetchOnWindowFocus-triggered re-render while the popup is open.
  it('still fires canceledMessage after an intervening re-render (regression: poll survives unrelated re-renders)', () => {
    vi.useFakeTimers();
    const onError = vi.fn();

    const mockPopup = { closed: false } as Window & { closed: boolean };
    vi.spyOn(window, 'open').mockReturnValue(mockPopup);

    const { getByTestId, rerender } = render(
      <Harness onSuccess={vi.fn()} onError={onError} canceledMessage="OAuth connection was canceled." />,
    );

    fireEvent.click(getByTestId('open-btn'));

    // Force a re-render with fresh callback/prop identities — Harness's own
    // extractSuccess is already a new closure each render, exercising the
    // exact effect-teardown path the bug lived in.
    rerender(
      <Harness onSuccess={vi.fn()} onError={onError} canceledMessage="OAuth connection was canceled." />,
    );

    mockPopup.closed = true;
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(onError).toHaveBeenCalledWith('OAuth connection was canceled.');

    vi.useRealTimers();
  });

  it('does not call onError for popup closure when canceledMessage is not provided', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();

    const mockPopup = { closed: false } as Window & { closed: boolean };
    vi.spyOn(window, 'open').mockReturnValue(mockPopup);

    const { getByTestId } = render(
      <Harness onSuccess={vi.fn()} onError={onError} />,
    );

    fireEvent.click(getByTestId('open-btn'));
    mockPopup.closed = true;

    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(onError).not.toHaveBeenCalled();

    vi.useRealTimers();
  });
});
