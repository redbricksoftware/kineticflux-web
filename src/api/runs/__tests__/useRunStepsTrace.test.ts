import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { VertexContentBlockEvent } from '@kineticflux/shared-dto/runs/runEvent.dto';
import type React from 'react';
import { createElement } from 'react';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Mock fetchEventSource so useRunEvents doesn't open real connections
const fetchEventSourceMock = vi.fn(() => new Promise<void>(() => {}));
vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: (...args: unknown[]) => fetchEventSourceMock(...(args as [])),
  EventStreamContentType: 'text/event-stream',
}));

// Mock the axios client
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useRunStepsTrace } from '../useRunStepsTrace';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  return wrapper;
}

function makeTextBlock(text = 'hello'): VertexContentBlockEvent {
  return {
    type: 'vertex-content-block',
    category: 'content',
    runId: 'run-1',
    vertexId: 'agent-1',
    ts: '2026-05-23T21:14:32.001Z',
    block: { type: 'text-delta', text },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useRunStepsTrace', () => {
  it('returns status=loading then status=unavailable when no step-trace artifact exists', async () => {
    // The run is NOT active (useRunEvents stays idle with no real SSE).
    // List endpoint returns rows with no step-trace.
    vi.mocked(client.get).mockResolvedValueOnce({ data: [
      {
        runArtifactId: 'art-1', filename: 'output.csv', metadataJson: null,
        vertexId: 'v1', destinationKind: 'S3', signedUrl: null,
        sizeBytes: 100, mimeType: 'text/csv',
      },
    ] });

    const { result } = renderHook(() => useRunStepsTrace('org-1', 'run-1'), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.blocks).toHaveLength(0);
    expect(result.current.malformedLineCount).toBe(0);
  });

  it('returns parsed blocks when artifact + signed URL + JSONL fetch all succeed', async () => {
    const block1 = makeTextBlock('hello');
    const block2 = makeTextBlock('world');

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [
        {
          runArtifactId: 'trace-1',
          filename: 'steps.jsonl',
          metadataJson: { kind: 'step-trace', schemaVersion: 1 },
          vertexId: 'run',
          destinationKind: 'S3',
          signedUrl: 'https://bucket.s3.amazonaws.com/signed',
          sizeBytes: 200,
          mimeType: 'application/x-ndjson',
        },
      ] }) // list artifacts
      .mockResolvedValueOnce({ data: {
        runArtifactId: 'trace-1',
        signedUrl: 'https://bucket.s3.amazonaws.com/signed-fresh',
        metadataJson: { kind: 'step-trace', schemaVersion: 1 },
      } }); // single GET for signed URL

    // Mock fetch for JSONL
    global.fetch = vi.fn().mockResolvedValueOnce({
      text: () => Promise.resolve(
        JSON.stringify(block1) + '\n' + JSON.stringify(block2) + '\n',
      ),
    }) as typeof fetch;

    const { result } = renderHook(() => useRunStepsTrace('org-1', 'run-1'), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks).toHaveLength(2);
    expect(result.current.malformedLineCount).toBe(0);
    expect(result.current.blocks[0]!.block).toEqual({ type: 'text-delta', text: 'hello' });
  });

  it('passes react-query AbortSignal to the replay fetch (W19)', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [
        {
          runArtifactId: 'trace-sig',
          filename: 'steps.jsonl',
          metadataJson: { kind: 'step-trace', schemaVersion: 1 },
          vertexId: 'run',
          destinationKind: 'S3',
          signedUrl: 'https://bucket.s3.amazonaws.com/signed',
          sizeBytes: 200,
          mimeType: 'application/x-ndjson',
        },
      ] })
      .mockResolvedValueOnce({ data: {
        runArtifactId: 'trace-sig',
        signedUrl: 'https://bucket.s3.amazonaws.com/signed-fresh',
        metadataJson: { kind: 'step-trace', schemaVersion: 1 },
      } });

    const fetchSpy = vi.fn().mockResolvedValueOnce({
      text: () => Promise.resolve(JSON.stringify(makeTextBlock('x')) + '\n'),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { result } = renderHook(() => useRunStepsTrace('org-1', 'run-1'), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://bucket.s3.amazonaws.com/signed-fresh',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  // WEB-SEC-024: isSafeSignedUrl's host allowlist must actually be wired in
  // here — a valid https URL on a non-S3 host must still be refused.
  it('refuses a signed URL on a non-allowlisted host even though it is https (WEB-SEC-024)', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [
        {
          runArtifactId: 'trace-evil',
          filename: 'steps.jsonl',
          metadataJson: { kind: 'step-trace', schemaVersion: 1 },
          vertexId: 'run',
          destinationKind: 'S3',
          signedUrl: 'https://bucket.s3.amazonaws.com/signed',
          sizeBytes: 200,
          mimeType: 'application/x-ndjson',
        },
      ] }) // list artifacts
      .mockResolvedValueOnce({ data: {
        runArtifactId: 'trace-evil',
        // Valid https, but not the S3 domain family — a compromised or
        // misconfigured svc response.
        signedUrl: 'https://evil.com/signed',
        metadataJson: { kind: 'step-trace', schemaVersion: 1 },
      } }); // single GET for signed URL

    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { result } = renderHook(() => useRunStepsTrace('org-1', 'run-1'), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses a non-https signed URL and never fetches it (W18 guard)', async () => {
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [
        {
          runArtifactId: 'trace-x',
          filename: 'steps.jsonl',
          metadataJson: { kind: 'step-trace', schemaVersion: 1 },
          vertexId: 'run',
          destinationKind: 'S3',
          signedUrl: 'https://bucket.s3.amazonaws.com/signed',
          sizeBytes: 200,
          mimeType: 'application/x-ndjson',
        },
      ] }) // list artifacts
      .mockResolvedValueOnce({ data: {
        runArtifactId: 'trace-x',
        // A tampered / downgraded URL — must be rejected before any network read.
        signedUrl: 'http://evil.example.com/signed',
        metadataJson: { kind: 'step-trace', schemaVersion: 1 },
      } }); // single GET for signed URL

    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { result } = renderHook(() => useRunStepsTrace('org-1', 'run-1'), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('increments malformedLineCount when JSONL has malformed lines', async () => {
    const block1 = makeTextBlock('good');

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [
        {
          runArtifactId: 'trace-2',
          filename: 'steps.jsonl',
          metadataJson: { kind: 'step-trace', schemaVersion: 1 },
          vertexId: 'run',
          destinationKind: 'S3',
          signedUrl: 'https://bucket.s3.amazonaws.com/signed2',
          sizeBytes: 50,
          mimeType: 'application/x-ndjson',
        },
      ] })
      .mockResolvedValueOnce({ data: {
        runArtifactId: 'trace-2',
        signedUrl: 'https://bucket.s3.amazonaws.com/signed2',
        metadataJson: { kind: 'step-trace', schemaVersion: 1 },
      } });

    global.fetch = vi.fn().mockResolvedValueOnce({
      text: () => Promise.resolve(
        JSON.stringify(block1) + '\n' + 'NOT_VALID_JSON' + '\n',
      ),
    }) as typeof fetch;

    const { result } = renderHook(() => useRunStepsTrace('org-1', 'run-1'), {
      wrapper: makeWrapper(),
    });

    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks).toHaveLength(1);
    expect(result.current.malformedLineCount).toBe(1);
  });

  it('does not open a second SSE when liveExpected=false (W27b)', async () => {
    // RunInspectPage only mounts this hook after its terminal-status guard, so
    // the run is always finished — no live SSE should be opened. The replay
    // path still resolves (here: no trace artifact → unavailable).
    vi.mocked(client.get).mockResolvedValueOnce({ data: [] });

    const { result } = renderHook(
      () => useRunStepsTrace('org-1', 'run-1', undefined, false),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(fetchEventSourceMock).not.toHaveBeenCalled();
  });

  it('filters blocks by vertexId when provided', async () => {
    const blockAgent1 = makeTextBlock('agent1 text');
    const blockAgent2: VertexContentBlockEvent = {
      ...makeTextBlock('agent2 text'),
      vertexId: 'agent-2',
    };

    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [
        {
          runArtifactId: 'trace-3',
          filename: 'steps.jsonl',
          metadataJson: { kind: 'step-trace', schemaVersion: 1 },
          vertexId: 'run',
          destinationKind: 'S3',
          signedUrl: 'https://bucket.s3.amazonaws.com/signed3',
          sizeBytes: 300,
          mimeType: 'application/x-ndjson',
        },
      ] })
      .mockResolvedValueOnce({ data: {
        runArtifactId: 'trace-3',
        signedUrl: 'https://bucket.s3.amazonaws.com/signed3',
        metadataJson: { kind: 'step-trace', schemaVersion: 1 },
      } });

    global.fetch = vi.fn().mockResolvedValueOnce({
      text: () => Promise.resolve(
        JSON.stringify(blockAgent1) + '\n' + JSON.stringify(blockAgent2) + '\n',
      ),
    }) as typeof fetch;

    const { result } = renderHook(
      () => useRunStepsTrace('org-1', 'run-1', 'agent-1'),
      { wrapper: makeWrapper() },
    );

    await waitFor(() => expect(result.current.status).toBe('replay'));
    expect(result.current.blocks).toHaveLength(1);
    expect(result.current.blocks[0]!.vertexId).toBe('agent-1');
  });
});
