import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunInspectMeta } from '../RunInspectMeta';

vi.mock('@/api/runs/useDroppedUsage', () => ({
  useDroppedUsage: () => ({ data: [] }),
}));

function renderMeta(startedAt: string, finishedAt: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const run = {
    flowRunId: 'run-1',
    flowId: 'flow-1',
    organizationId: 'org-1',
    status: RunStatusENUM.SUCCEEDED,
    triggeredBy: RunTriggerENUM.MANUAL_UI,
    startedAt,
    finishedAt,
  } as unknown as FlowRun;
  return render(
    <QueryClientProvider client={qc}>
      <RunInspectMeta orgId="org-1" run={run} />
    </QueryClientProvider>,
  );
}

describe('RunInspectMeta duration formatting', () => {
  it('shows milliseconds when duration is under 1 second', () => {
    renderMeta('2026-12-31T10:00:00.000Z', '2026-12-31T10:00:00.025Z');
    expect(screen.getByText('25ms')).toBeInTheDocument();
  });

  it('shows seconds with one decimal place when duration is 1 second or longer', () => {
    renderMeta('2026-12-31T10:00:00.000Z', '2026-12-31T10:00:02.400Z');
    expect(screen.getByText('2.4s')).toBeInTheDocument();
  });
});
