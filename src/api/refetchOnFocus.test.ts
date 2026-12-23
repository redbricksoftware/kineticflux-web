import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { useBillingInvoices, useBillingSubscription } from './billing/useBilling';
import { client } from './client';
import { useConnectorInstances } from './connectors/useConnectorInstances';
import { useCreditBalance } from './credits/useCreditBalance';
import { useCreditPolicy } from './credits/useCreditPolicy';
import { useListFlows } from './flows/useListFlows';
import { useAdminProServiceQuotes, useProServiceQuotes } from './proServiceQuotes/useProServiceQuotes';
import { queryClient } from './queryClient';
import { useFlowRuns } from './runs/useFlowRuns';
import { useListRuns } from './runs/useListRuns';

// No stream keeps these fresh, and others change them: a tab that comes back
// after a while must not go on showing the balance of the morning.
const hooks: Record<string, [use: () => unknown, answer: unknown]> = {
  'the runs': [() => useListRuns('o-1', 50, { staleTime: 15_000 }), []],
  'the runs of a flow': [() => useFlowRuns({ orgId: 'o-1', flowId: 'f-1' }), []],
  'the credit balance': [() => useCreditBalance('o-1'), {}],
  'the credit policy': [() => useCreditPolicy('o-1'), {}],
  'the subscription': [() => useBillingSubscription('o-1'), {}],
  'the invoices': [() => useBillingInvoices('o-1'), { items: [], nextCursor: null }],
  'the flows': [() => useListFlows('o-1'), { items: [], nextCursor: null }],
  'the connectors': [() => useConnectorInstances('o-1'), []],
  'the quotes': [() => useProServiceQuotes('o-1', undefined), { items: [] }],
  'the quotes of all organizations': [() => useAdminProServiceQuotes(undefined, undefined), { items: [], nextCursor: null }],
};

describe('with the query client of the app, coming back to the tab refetches', () => {
  beforeEach(() => {
    queryClient.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    focusManager.setFocused(undefined);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(Object.entries(hooks))('%s', async (_what, [use, data]) => {
    const get = vi.spyOn(client, 'get').mockResolvedValue({ data });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: queryClient }, children);
    renderHook(use, { wrapper });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(get).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 60_000);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });
});
