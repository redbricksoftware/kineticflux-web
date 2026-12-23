import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { PlatformQueueHealthPage } from './PlatformQueueHealthPage';

vi.mock('@/api/platform/usePlatformQueueHealthEvents', () => ({ usePlatformQueueHealthEvents: () => ({ connected: true, status: 'connected' }) }));

const EMPTY = { queues: [], workers: [], wedgedCount: 0, recentFailures: [], generatedAt: '2026-12-23T00:00:00.000Z' };
const UNREAD = /could not be read just now/;

function show(unavailable?: { queues: boolean; workers: boolean; recentFailures: boolean }) {
  server.use(http.get('*/platform/queue-health', () => HttpResponse.json({ ...EMPTY, ...(unavailable && { unavailable }) })));
  renderWithProviders(<PlatformQueueHealthPage />);
}

describe('PlatformQueueHealthPage: parts that svc could not read (svc-086-11)', () => {
  it('says so in their place, and claims nothing about them', async () => {
    show({ queues: true, workers: true, recentFailures: true });
    expect(await screen.findAllByText(UNREAD)).toHaveLength(3);
    expect(screen.queryByText(/No live workers/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No recent failures/)).not.toBeInTheDocument();
  });

  it('says it of that part only', async () => {
    show({ queues: false, workers: true, recentFailures: false });
    expect(await screen.findAllByText(UNREAD)).toHaveLength(1);
    expect(screen.queryByText(/No live workers/)).not.toBeInTheDocument();
    expect(screen.getByText(/No recent failures/)).toBeInTheDocument();
  });

  it('shows a snapshot of an older svc, which does not say it', async () => {
    show();
    expect(await screen.findByText(/No live workers/)).toBeInTheDocument();
    expect(screen.queryByText(UNREAD)).not.toBeInTheDocument();
  });
});
