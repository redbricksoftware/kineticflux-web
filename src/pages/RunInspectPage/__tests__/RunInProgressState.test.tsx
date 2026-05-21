import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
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
    render(asWrapper(<RunInProgressState flowRun={makeRun()} onRefresh={() => {}} />));
    expect(screen.getByText(/0:07/)).toBeTruthy();
  });

  it('ticks the elapsed counter every second without prop changes', () => {
    render(asWrapper(<RunInProgressState flowRun={makeRun()} onRefresh={() => {}} />));
    expect(screen.getByText(/0:07/)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByText(/0:10/)).toBeTruthy();
  });

  it('clears its interval on unmount', () => {
    const { unmount } = render(
      asWrapper(<RunInProgressState flowRun={makeRun()} onRefresh={() => {}} />),
    );
    const clearSpy = vi.spyOn(globalThis, 'clearInterval');
    unmount();
    expect(clearSpy).toHaveBeenCalled();
  });
});
