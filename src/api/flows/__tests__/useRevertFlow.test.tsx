/**
 * Revert is the reason the canvas reseed was unconditional in the first place,
 * so the guard added in WEB-BUG-0XX only holds if Revert actually declares
 * itself. These cover that declaration — the canvas-side half is in
 * src/pages/FlowsCanvasPage/__tests__/canvasVersionSeed.test.tsx.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useRevertFlow } from '../useFlowVersions';
import { consumeReseedIntent, resetReseedIntents } from '@/lib/canvasReseedIntent';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({ client: { post: vi.fn(), get: vi.fn() } }));

function renderRevert() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return renderHook(() => useRevertFlow('org1', 'f1'), { wrapper });
}

describe('useRevertFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetReseedIntents();
  });

  it('declares the reseed intent for the version it reverts to', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { flowId: 'f1', publishedVersionId: 'v7', publishedVersionNumber: 7, publishedAt: 'now' },
    });
    const { result } = renderRevert();

    await result.current.revert('v7');

    // svc repoints draftVersionId at the reverted version too, so this is the
    // id the canvas is about to resolve to.
    expect(consumeReseedIntent('f1', 'v7')).toBe('revert');
  });

  it('withdraws the declaration when the revert fails', async () => {
    (client.post as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    const { result } = renderRevert();

    await expect(result.current.revert('v7')).rejects.toThrow('boom');

    // A revert that never landed must not leave a token behind that later
    // authorizes replacing the canvas with v7 from some unrelated cause.
    expect(consumeReseedIntent('f1', 'v7')).toBeNull();
  });
});
