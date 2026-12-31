import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { RunInProgressState } from '../RunInProgressState';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
}));

function makeRun(overrides: Partial<{ status: RunStatusENUM; startedAt: string | null }> = {}) {
  const startedAt =
    overrides.startedAt === undefined ? '2026-05-21T14:00:00Z' : overrides.startedAt;
  return {
    flowRunId: 'r1',
    flowId: 'f1',
    organizationId: 'o1',
    status: overrides.status ?? RunStatusENUM.RUNNING,
    triggeredBy: 'WEBHOOK',
    enqueuedAt: startedAt ?? '2026-05-21T14:00:00Z',
    startedAt,
    finishedAt: null,
    flowSnapshot: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
  } as unknown as Parameters<typeof RunInProgressState>[0]['flowRun'];
}

const MANIFESTS = new Map([['slack-send', { displayName: 'Send a message' }]]);

function asWrapper(children: ReactNode) {
  return <>{children}</>;
}

describe('RunInProgressState', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-21T14:00:07Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the elapsed counter computed from startedAt', () => {
    render(asWrapper(<RunInProgressState flowRun={makeRun()} manifests={MANIFESTS} onRefresh={() => {}} />));
    expect(screen.getByText(/0:07/)).toBeTruthy();
  });

  it('ticks the elapsed counter every second without prop changes', () => {
    render(asWrapper(<RunInProgressState flowRun={makeRun()} manifests={MANIFESTS} onRefresh={() => {}} />));
    expect(screen.getByText(/0:07/)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByText(/0:10/)).toBeTruthy();
  });

  it('clears its interval on unmount', () => {
    const { unmount } = render(
      asWrapper(<RunInProgressState flowRun={makeRun()} manifests={MANIFESTS} onRefresh={() => {}} />),
    );
    const clearSpy = vi.spyOn(globalThis, 'clearInterval');
    unmount();
    expect(clearSpy).toHaveBeenCalled();
  });

  it('says which steps a waiting run waits for, and in which version', () => {
    const run = {
      ...makeRun({ status: RunStatusENUM.QUEUED, startedAt: null }),
      flowSnapshot: { nodes: [{ id: 'n1', data: { componentId: 'slack-send' } }], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
      waitingForSteps: [{ nodeId: 'n1', componentId: 'slack-send', version: 3 }],
    } as unknown as Parameters<typeof RunInProgressState>[0]['flowRun'];
    const { rerender } = render(<RunInProgressState flowRun={run} manifests={MANIFESTS} onRefresh={() => {}} />);
    expect(screen.getByRole('status').textContent).toContain('"name":"Send a message","component":"slack-send","version":3');

    rerender(<RunInProgressState flowRun={makeRun()} manifests={MANIFESTS} onRefresh={() => {}} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
