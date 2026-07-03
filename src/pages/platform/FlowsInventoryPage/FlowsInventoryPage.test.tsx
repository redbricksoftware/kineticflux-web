import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';

setupI18nForTests();

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('@/api/platform/useImpersonationCurrent', () => ({
  useImpersonationCurrent: () => ({ data: undefined }),
}));

// StartImpersonationForm pulls in several hooks; stub it out.
vi.mock('../ImpersonationHistoryPage/StartImpersonationForm', () => ({
  StartImpersonationForm: () => null,
}));

const useAllFlowsMock = vi.fn((_filters: Record<string, unknown>) => ({
  data: undefined,
  isLoading: false,
  isError: false,
  hasNextPage: false,
  fetchNextPage: vi.fn(),
  isFetchingNextPage: false,
}));

vi.mock('@/api/platform/useAllFlows', () => ({
  useAllFlows: (filters: Record<string, unknown>) => useAllFlowsMock(filters),
}));

import { FlowsInventoryPage } from './FlowsInventoryPage';

describe('FlowsInventoryPage filter debounce (WEB-PERF-013)', () => {
  beforeEach(() => {
    useAllFlowsMock.mockClear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not fire a new useAllFlows query with every keystroke in the search filter', async () => {
    render(<FlowsInventoryPage />);

    useAllFlowsMock.mockClear();
    const input = screen.getByLabelText('Search');

    const text = 'acme';
    for (let i = 1; i <= text.length; i++) {
      act(() => {
        fireEvent.change(input, { target: { value: text.slice(0, i) } });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50);
      });
    }

    // Each keystroke re-renders, but the committed filters passed to
    // useAllFlows must remain unchanged (search still undefined) until the
    // debounce window elapses — otherwise every character fires a fresh
    // server query against /platform/flows.
    for (const call of useAllFlowsMock.mock.calls) {
      expect((call[0] as { search?: string }).search).toBeUndefined();
    }
    expect(useAllFlowsMock.mock.calls.length).toBeGreaterThan(0);

    useAllFlowsMock.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    const committedCalls = useAllFlowsMock.mock.calls.filter(
      (call) => (call[0] as { search?: string }).search === 'acme',
    );
    expect(committedCalls.length).toBeGreaterThan(0);
  });
});
