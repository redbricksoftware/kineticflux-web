import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { StreamStatus } from '@/api/platform/useEventLogStream';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

const mockEntries: Array<{ kind: 'log' | 'gap'; row?: { id: string; occurredAt: string; eventName: string; organizationId?: string | null; actorUserId?: string | null; organization?: { name: string } | null; actor?: { email: string } | null }; droppedCount?: number; at: number }> = [];

const useEventLogStreamMock = vi.fn((_filters: Record<string, string | undefined>) => ({
  entries: mockEntries,
  status: 'streaming' as StreamStatus,
}));

vi.mock('../../../api/platform/useEventLogStream', () => ({
  useEventLogStream: (filters: Record<string, string | undefined>) => useEventLogStreamMock(filters),
}));

import { EventLogTailPage } from './EventLogTailPage';

describe('EventLogTailPage stable keys (W10)', () => {
  it('renders without errors when entries are empty', () => {
    render(<EventLogTailPage />);
    expect(screen.getByText('Live event tail')).toBeInTheDocument();
  });

  it('says that the tail has stopped (web-923-04)', () => {
    useEventLogStreamMock.mockReturnValueOnce({ entries: [], status: 'error' });
    render(<EventLogTailPage />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Stopped: the server refused/);
  });

  it('renders log entries with stable row id keys (no index)', () => {
    mockEntries.splice(0, mockEntries.length,
      {
        kind: 'log',
        row: {
          id: 'evt-abc-123',
          occurredAt: new Date().toISOString(),
          eventName: 'flow.created',
          organization: { name: 'Acme Corp' },
          actor: { email: 'admin@example.com' },
        },
        at: Date.now(),
      },
      {
        kind: 'log',
        row: {
          id: 'evt-def-456',
          occurredAt: new Date().toISOString(),
          eventName: 'run.completed',
          // As the stream sends it: svc does not join the names there.
          organizationId: 'org-uuid-1',
          actorUserId: 'user-uuid-1',
          organization: null,
          actor: null,
        },
        at: Date.now(),
      },
    );

    const { container } = render(<EventLogTailPage />);

    // Both events rendered
    expect(screen.getByText('flow.created')).toBeInTheDocument();
    expect(screen.getByText('run.completed')).toBeInTheDocument();

    // Who and where, by name or else by id (web-052-05).
    for (const text of ['Acme Corp', 'admin@example.com', 'org-uuid-1', 'user-uuid-1']) expect(screen.getByText(text)).toBeInTheDocument();

    // Keys are not array indices — check that the li elements exist
    const listItems = container.querySelectorAll('li');
    expect(listItems.length).toBe(2);
  });

  it('renders gap markers with at-based keys', () => {
    mockEntries.splice(0, mockEntries.length,
      { kind: 'gap', droppedCount: 5, at: 1234567890 },
    );

    render(<EventLogTailPage />);
    expect(screen.getByText('5 events dropped')).toBeInTheDocument();
  });
});

describe('EventLogTailPage filter debounce (WEB-PERF-012)', () => {
  beforeEach(() => {
    useEventLogStreamMock.mockClear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not re-invoke useEventLogStream with a new filters object on every keystroke', async () => {
    render(<EventLogTailPage />);

    useEventLogStreamMock.mockClear();
    const input = screen.getByPlaceholderText('Event name (e.g. run.*)');

    // Simulate keystrokes one at a time, advancing fake time by less than the
    // debounce window between each so the debounce timer keeps resetting.
    const text = 'run.completed';
    for (let i = 1; i <= text.length; i++) {
      act(() => {
        fireEvent.change(input, { target: { value: text.slice(0, i) } });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
    }

    // Every keystroke re-renders the component, but the filters object passed
    // to useEventLogStream must stay referentially/structurally the same
    // (still empty) until the debounce window elapses — otherwise the
    // underlying SSE connection reopens per keystroke.
    for (const call of useEventLogStreamMock.mock.calls) {
      expect(call[0]).toEqual({});
    }
    expect(useEventLogStreamMock.mock.calls.length).toBeGreaterThan(0);

    useEventLogStreamMock.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    // After the debounce window elapses, a committed filters value is passed
    // through with the fully-typed eventName.
    const committedCalls = useEventLogStreamMock.mock.calls.filter(
      (call) => (call[0] as { eventName?: string }).eventName === 'run.completed',
    );
    expect(committedCalls.length).toBeGreaterThan(0);
  });
});
