import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { BillingModeENUM } from '@kineticflux/shared-dto/enums/billingMode.enum';
import { useAdminUpdateCreditPolicy, useIssueCreditGrant } from '../useOrgCreditAdmin';
import { creditPolicyQueryKey } from '../useCreditPolicy';
import { creditBalanceQueryKey } from '../useCreditBalance';

const patchMock = vi.fn();
const postMock = vi.fn();
vi.mock('@/api/client', () => ({
  client: {
    patch: (...args: unknown[]) => patchMock(...args),
    post: (...args: unknown[]) => postMock(...args),
    get: vi.fn(),
    delete: vi.fn(),
  },
}));

const ORG = 'org-1';

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

/** The query keys handed to every `invalidateQueries` call, as JSON for comparison. */
function invalidatedKeys(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map(([arg]) =>
    JSON.stringify((arg as { queryKey?: unknown } | undefined)?.queryKey),
  );
}

describe('useOrgCreditAdmin', () => {
  let qc: QueryClient;
  beforeEach(() => {
    qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    patchMock.mockReset();
    postMock.mockReset();
  });

  describe('useAdminUpdateCreditPolicy', () => {
    // The billing terms feed the BALANCE verdict too (configured /
    // effectiveLimitCredits / canProceed), not just the policy row — so a
    // terms save that invalidated only the policy key left a bootstrapped org
    // showing the stale "not on a credit plan" verdict until a manual retry.
    it('invalidates the balance verdict as well as the policy on success', async () => {
      patchMock.mockResolvedValue({ data: { orgId: ORG } });
      const spy = vi.spyOn(qc, 'invalidateQueries');
      const { result } = renderHook(() => useAdminUpdateCreditPolicy(ORG), {
        wrapper: makeWrapper(qc),
      });

      act(() => {
        result.current.mutate({ billingMode: BillingModeENUM.PREPAID, allotmentCredits: '1000' });
      });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      const keys = invalidatedKeys(spy);
      expect(keys).toContain(JSON.stringify(creditPolicyQueryKey(ORG)));
      expect(keys).toContain(JSON.stringify(creditBalanceQueryKey(ORG)));
    });

    it('invalidates nothing when the PATCH fails', async () => {
      patchMock.mockRejectedValue(new Error('boom'));
      const spy = vi.spyOn(qc, 'invalidateQueries');
      const { result } = renderHook(() => useAdminUpdateCreditPolicy(ORG), {
        wrapper: makeWrapper(qc),
      });

      act(() => {
        result.current.mutate({ allotmentCredits: '1000' });
      });
      await waitFor(() => expect(result.current.isError).toBe(true));

      expect(invalidatedKeys(spy)).toEqual([]);
    });
  });

  describe('useIssueCreditGrant', () => {
    // Symmetric counterpart to the terms path above: a grant moves
    // grantedCredits/remainingCredits/canProceed but never the policy shape.
    it('invalidates the balance verdict on success', async () => {
      postMock.mockResolvedValue({ data: { id: 'grant-1' } });
      const spy = vi.spyOn(qc, 'invalidateQueries');
      const { result } = renderHook(() => useIssueCreditGrant(ORG), { wrapper: makeWrapper(qc) });

      act(() => {
        result.current.mutate({ amountCredits: '100', reason: 'trial', idempotencyKey: 'k-1' });
      });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(invalidatedKeys(spy)).toContain(JSON.stringify(creditBalanceQueryKey(ORG)));
    });
  });
});
