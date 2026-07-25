import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { useRunArtifacts, useDownloadArtifact, runArtifactsQueryKey } from '../useRunArtifacts';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

// A QueryClient shared across both hook renders so the second caller reads the
// cache populated by the first — this is the scenario the cache-poisoning bug
// manifests in.
let sharedQc: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: sharedQc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
  sharedQc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});

const ROWS = [
  { runArtifactId: 'a-1', vertexId: 'v1', flowRunId: 'run-1' },
  { runArtifactId: 'a-2', vertexId: 'v2', flowRunId: 'run-1' },
  { runArtifactId: 'a-3', vertexId: 'v1', flowRunId: 'run-1' },
];

describe('useRunArtifacts', () => {
  it('caches the FULL unfiltered list so different vertexId callers each see their own rows', async () => {
    // The network is hit exactly once; the second caller reads the shared cache.
    vi.mocked(client.get).mockResolvedValue({ data: ROWS });

    // First caller filters to v1.
    const first = renderHook(
      () => useRunArtifacts('org-1', 'run-1', { vertexId: 'v1' }),
      { wrapper },
    );
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data?.map((r) => r.runArtifactId)).toEqual([
      'a-1',
      'a-3',
    ]);

    // Second caller, different vertexId, reads from the same shared cache entry.
    // Pre-fix: the cache holds only v1's filtered rows, so v2 re-filters to [].
    const second = renderHook(
      () => useRunArtifacts('org-1', 'run-1', { vertexId: 'v2' }),
      { wrapper },
    );
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));
    expect(second.result.current.data?.map((r) => r.runArtifactId)).toEqual([
      'a-2',
    ]);

    // Network was called once; the cache is shared on (orgId, flowRunId).
    expect(client.get).toHaveBeenCalledTimes(1);

    // The cache entry itself must hold the COMPLETE unfiltered list.
    const cached = sharedQc.getQueryData(runArtifactsQueryKey('org-1', 'run-1'));
    expect(cached).toHaveLength(3);
  });

  it('returns all rows when no vertexId filter is supplied', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: ROWS });

    const { result } = renderHook(
      () => useRunArtifacts('org-1', 'run-1'),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(3);
  });

  it('is disabled when orgId or flowRunId is empty', () => {
    const { result } = renderHook(() => useRunArtifacts('', 'run-1'), {
      wrapper,
    });
    expect(result.current.isLoading).toBe(false);
    expect(client.get).not.toHaveBeenCalled();
  });
});

// WEB-SEC-024: isSafeSignedUrl's host allowlist must actually be wired in
// here, not just available as a parameter — an unused parameter is zero
// protection.
describe('useDownloadArtifact', () => {
  const openSpy = vi.fn();

  beforeEach(() => {
    window.open = openSpy;
  });

  afterEach(() => {
    openSpy.mockReset();
  });

  it('opens a real S3 signed URL', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: {
        runArtifactId: 'a-1',
        destinationKind: 'S3',
        signedUrl: 'https://my-bucket.s3.us-east-1.amazonaws.com/obj?sig=x',
      },
    });

    const { result } = renderHook(() => useDownloadArtifact(), { wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync({ orgId: 'org-1', runArtifactId: 'a-1' });
    });

    expect(outcome).toEqual({ kind: 'opened' });
    expect(openSpy).toHaveBeenCalledWith(
      'https://my-bucket.s3.us-east-1.amazonaws.com/obj?sig=x',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('refuses a signed URL on a non-allowlisted host even though it is https', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: {
        runArtifactId: 'a-2',
        destinationKind: 'S3',
        // A compromised/misconfigured svc returning an attacker host — valid
        // https, but not the S3 domain family (WEB-SEC-024).
        signedUrl: 'https://evil.com/steal',
      },
    });

    const { result } = renderHook(() => useDownloadArtifact(), { wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({ orgId: 'org-1', runArtifactId: 'a-2' }),
      ).rejects.toThrow('unsafe signed URL');
    });

    expect(openSpy).not.toHaveBeenCalled();
  });
});
