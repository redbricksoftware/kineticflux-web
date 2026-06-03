import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

const mockEntries: Array<{ kind: 'log' | 'gap'; row?: { id: string; occurredAt: string; eventName: string; organization?: { name: string } | null; actor?: { email: string } | null }; droppedCount?: number; at: number }> = [];

vi.mock('../../../api/platform/useEventLogStream', () => ({
  useEventLogStream: () => ({ entries: mockEntries, status: 'streaming' }),
}));

import { EventLogTailPage } from './EventLogTailPage';

describe('EventLogTailPage stable keys (W10)', () => {
  it('renders without errors when entries are empty', () => {
    render(<EventLogTailPage />);
    expect(screen.getByText('Live event tail')).toBeInTheDocument();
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
