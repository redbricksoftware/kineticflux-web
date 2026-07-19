import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

import type { DroppedLlmUsageAggregateRowDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';

let mockUnbillableUsageState: {
  data: DroppedLlmUsageAggregateRowDTO[] | undefined;
  isLoading: boolean;
  isError: boolean;
};

vi.mock('@/api/platform/useUnbillableUsage', () => ({
  useUnbillableUsage: () => mockUnbillableUsageState,
}));

import { UnbillableUsagePage } from './UnbillableUsagePage';

const ROW_A: DroppedLlmUsageAggregateRowDTO = {
  organizationId: 'org-aaaa',
  flowId: 'flow-bbbb',
  componentType: 'LlmChat',
  source: 'RUNNER_DROP',
  droppedCount: 3,
  totalInputTokens: 1200,
  totalOutputTokens: 450,
  firstOccurredAt: '2026-07-01T00:00:00.000Z',
  lastOccurredAt: '2026-07-02T00:00:00.000Z',
};

const ROW_B: DroppedLlmUsageAggregateRowDTO = {
  organizationId: 'org-cccc',
  flowId: null,
  componentType: 'LlmSummarize',
  source: 'TOKEN_SVC_REJECT',
  droppedCount: 7,
  totalInputTokens: 900,
  totalOutputTokens: 300,
  firstOccurredAt: '2026-07-03T00:00:00.000Z',
  lastOccurredAt: '2026-07-04T00:00:00.000Z',
};

describe('UnbillableUsagePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUnbillableUsageState = { data: undefined, isLoading: false, isError: false };
  });

  it('renders both aggregate rows with their real field values', () => {
    mockUnbillableUsageState = { data: [ROW_A, ROW_B], isLoading: false, isError: false };
    render(<UnbillableUsagePage />);

    expect(screen.getByText('org-aaaa')).toBeInTheDocument();
    expect(screen.getByText('flow-bbbb')).toBeInTheDocument();
    expect(screen.getByText('LlmChat')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('1,200 / 450')).toBeInTheDocument();

    expect(screen.getByText('org-cccc')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('LlmSummarize')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('900 / 300')).toBeInTheDocument();

    // Source column renders a human label per row. Scoped to the table because the
    // source filter <select> renders the same option labels elsewhere on the page.
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Runner drop')).toBeInTheDocument();
    expect(table.getByText('Rejected by token-svc')).toBeInTheDocument();
  });

  it('shows the empty state when the hook returns no rows', () => {
    mockUnbillableUsageState = { data: [], isLoading: false, isError: false };
    render(<UnbillableUsagePage />);

    expect(screen.getByText('No unbillable usage in this window.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
