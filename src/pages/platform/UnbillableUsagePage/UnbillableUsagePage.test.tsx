import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

import type { DroppedLlmUsageAggregateRowDTO } from '@kineticflux/shared-dto/runs/droppedLlmUsage.dto';
import type { UnbillableUsageParams } from '@/api/platform/useUnbillableUsage';

let mockUnbillableUsageState: {
  data: DroppedLlmUsageAggregateRowDTO[] | undefined;
  isLoading: boolean;
  isError: boolean;
};

// vi.fn wrapper (not a plain closure) so tests can assert on the params the
// page actually passed through — required to verify the source filter causes
// a refetch with the selected source, not just that the Select re-renders.
const mockUseUnbillableUsage = vi.fn((_params: UnbillableUsageParams) => mockUnbillableUsageState);

vi.mock('@/api/platform/useUnbillableUsage', () => ({
  useUnbillableUsage: (params: UnbillableUsageParams) => mockUseUnbillableUsage(params),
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

// token-svc rejections have no component context on the metering path.
const ROW_NULL_COMPONENT: DroppedLlmUsageAggregateRowDTO = {
  organizationId: 'org-dddd',
  flowId: 'flow-eeee',
  componentType: null,
  source: 'TOKEN_SVC_REJECT',
  droppedCount: 5,
  totalInputTokens: 100,
  totalOutputTokens: 50,
  firstOccurredAt: '2026-07-05T00:00:00.000Z',
  lastOccurredAt: '2026-07-06T00:00:00.000Z',
};

// Simulates an svc response predating ROULETTE-2B's `source` field, so the
// page must degrade gracefully instead of rendering the raw i18n key.
const ROW_SOURCE_SKEW = {
  organizationId: 'org-ffff',
  flowId: 'flow-gggg',
  componentType: 'LlmChat',
  droppedCount: 2,
  totalInputTokens: 10,
  totalOutputTokens: 5,
  firstOccurredAt: '2026-07-07T00:00:00.000Z',
  lastOccurredAt: '2026-07-08T00:00:00.000Z',
} as unknown as DroppedLlmUsageAggregateRowDTO;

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

  it('refetches with the selected source when the source filter changes', () => {
    mockUnbillableUsageState = { data: [ROW_A, ROW_B], isLoading: false, isError: false };
    render(<UnbillableUsagePage />);

    mockUseUnbillableUsage.mockClear();
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'TOKEN_SVC_REJECT' } });

    const lastCall = mockUseUnbillableUsage.mock.calls.at(-1)?.[0];
    expect(lastCall?.source).toBe('TOKEN_SVC_REJECT');
  });

  it('renders — for a null componentType (token-svc rejections carry no component context)', () => {
    mockUnbillableUsageState = { data: [ROW_NULL_COMPONENT], isLoading: false, isError: false };
    render(<UnbillableUsagePage />);

    const table = within(screen.getByRole('table'));
    expect(table.getByText('org-dddd')).toBeInTheDocument();
    expect(table.getByText('Rejected by token-svc')).toBeInTheDocument();
    // Only the componentType cell is null here, so exactly one '—' in the table.
    expect(table.getByText('—')).toBeInTheDocument();
  });

  it('degrades to — instead of a raw i18n key when a row has no source (pre-ROULETTE-2B svc skew)', () => {
    mockUnbillableUsageState = { data: [ROW_SOURCE_SKEW], isLoading: false, isError: false };
    render(<UnbillableUsagePage />);

    const table = within(screen.getByRole('table'));
    expect(table.getByText('org-ffff')).toBeInTheDocument();
    expect(table.getByText('—')).toBeInTheDocument();
    expect(table.queryByText('unbillableUsage.sourceFilter.undefined')).not.toBeInTheDocument();
  });
});
