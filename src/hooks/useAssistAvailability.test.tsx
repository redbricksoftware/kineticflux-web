import { describe, it, expect } from 'vitest';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useUpdateMyAssistConfig } from '@/api/assistConfig';
import { useAssistAvailability } from './useAssistAvailability';

const yes = { available: true, reason: null };
const no = { available: false, reason: 'org_not_configured' };

/** The configuration itself is only for those who may change it. */
function svcAnswers(availability: () => object) {
  server.use(
    http.get('*/organizations/o1/assist-config', () => new HttpResponse(null, { status: 403 })),
    http.get('*/organizations/o1/assist-config/me/availability', () => HttpResponse.json(availability())),
    http.patch('*/organizations/o1/assist-config/me', () => HttpResponse.json({})),
  );
}

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('useAssistAvailability', () => {
  it('tells a member who may not see the configuration that Assist is available (web-007-02, web-013-01)', async () => {
    svcAnswers(() => ({ mine: yes, org: yes }));
    const { result } = renderHook(() => useAssistAvailability('o1'), { wrapper: wrapper() });
    expect(result.current).toEqual({ available: false, reason: null });
    await waitFor(() => expect(result.current).toEqual(yes));
  });

  it('keeps apart what a personal key gives and what needs the key of the organization', async () => {
    svcAnswers(() => ({ mine: yes, org: no }));
    const { result } = renderHook(() => ({ mine: useAssistAvailability('o1'), org: useAssistAvailability('o1', 'org') }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current).toEqual({ mine: yes, org: no }));
  });

  it('asks again when a personal key was saved', async () => {
    let mine: object = no;
    svcAnswers(() => ({ mine, org: no }));
    const { result } = renderHook(() => ({ mine: useAssistAvailability('o1'), save: useUpdateMyAssistConfig('o1') }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.mine).toEqual(no));
    mine = yes;
    act(() => result.current.save.mutate({ apiKey: 'k' } as never));
    await waitFor(() => expect(result.current.mine).toEqual(yes));
  });

  it('is not available when the answer cannot be read', async () => {
    svcAnswers(() => { throw new Error('down'); });
    const { result } = renderHook(() => useAssistAvailability('o1'), { wrapper: wrapper() });
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current).toEqual({ available: false, reason: null });
  });
});
