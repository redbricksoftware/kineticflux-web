import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DestinationKindENUM } from '@kineticflux/shared-dto/enums/destination-kind.enum';
import type { RunArtifactResponseDTO } from '@kineticflux/shared-dto/run-artifact/dto/run-artifact.response.dto';
import { ArtifactsTab } from '../ArtifactsTab';

// ---------------------------------------------------------------------------
// Mock axios client
// ---------------------------------------------------------------------------
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function renderWithClient(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

function makeArtifact(
  overrides: Partial<RunArtifactResponseDTO> = {},
): RunArtifactResponseDTO {
  return {
    runArtifactId: 'art-1',
    organizationId: 'org-1',
    flowRunId: 'run-1',
    vertexId: 'v1',
    destinationKind: DestinationKindENUM.S3,
    destinationRef: { bucket: 'my-bucket', key: 'path/file.csv' },
    filename: 'orders.csv',
    mimeType: 'text/csv',
    sizeBytes: '204800',
    checksum: 'abc123',
    createdAt: new Date('2026-05-23T10:00:00Z'),
    expiresAt: new Date('2026-05-24T10:00:00Z'),
    metadataJson: null,
    signedUrl: 'https://bucket.s3.amazonaws.com/path/file.csv?X-Amz-Signature=xyz',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ArtifactsTab', () => {
  it('renders rows returned by the list endpoint', async () => {
    const arts = [
      makeArtifact({ runArtifactId: 'art-1', filename: 'orders.csv' }),
      makeArtifact({
        runArtifactId: 'art-2',
        filename: 'report.pdf',
        vertexId: 'v2',
      }),
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: arts });

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());
    expect(screen.getByTestId('artifact-row-art-2')).toBeInTheDocument();
    expect(screen.getByText('orders.csv')).toBeInTheDocument();
    expect(screen.getByText('report.pdf')).toBeInTheDocument();
  });

  it('shows the empty state when no artifacts are returned', async () => {
    vi.mocked(client.get).mockResolvedValueOnce({ data: [] });

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() =>
      expect(screen.getByText(/no artifacts produced by this run yet/i)).toBeInTheDocument(),
    );
  });

  it('filters artifacts by initialVertexId', async () => {
    const arts = [
      makeArtifact({ runArtifactId: 'art-1', vertexId: 'v1', filename: 'v1file.csv' }),
      makeArtifact({ runArtifactId: 'art-2', vertexId: 'v2', filename: 'v2file.csv' }),
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: arts });

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" initialVertexId="v1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());
    expect(screen.queryByTestId('artifact-row-art-2')).toBeNull();
    expect(screen.getByText('v1file.csv')).toBeInTheDocument();
    expect(screen.queryByText('v2file.csv')).toBeNull();
  });

  it('clears vertex filter when clear-filter button is clicked', async () => {
    const arts = [
      makeArtifact({ runArtifactId: 'art-1', vertexId: 'v1', filename: 'v1file.csv' }),
      makeArtifact({ runArtifactId: 'art-2', vertexId: 'v2', filename: 'v2file.csv' }),
    ];
    vi.mocked(client.get).mockResolvedValueOnce({ data: arts });

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" initialVertexId="v1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());

    // clear filter
    fireEvent.click(screen.getByLabelText(/show all vertices/i));

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-2')).toBeInTheDocument());
    expect(screen.getByText('v2file.csv')).toBeInTheDocument();
  });

  it('download click calls single-GET endpoint then window.open for S3 rows', async () => {
    // WEB-SEC-024: useDownloadArtifact host-allowlists signed URLs to
    // amazonaws.com — a non-AWS host (e.g. the old `s3.example.com` fixture)
    // is correctly refused, so this fixture must use a real S3 host to
    // exercise the intended (allowed) path.
    const art = makeArtifact({
      signedUrl: 'https://my-bucket.s3.amazonaws.com/signed',
    });
    vi.mocked(client.get)
      .mockResolvedValueOnce({ data: [art] }) // list
      .mockResolvedValueOnce({ data: art }); // single GET for re-mint

    const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('artifact-download-art-1'));

    await waitFor(() =>
      expect(client.get).toHaveBeenCalledWith('/organizations/org-1/artifacts/art-1'),
    );
    expect(windowOpen).toHaveBeenCalledWith(
      'https://my-bucket.s3.amazonaws.com/signed',
      '_blank',
      'noopener,noreferrer',
    );

    windowOpen.mockRestore();
  });

  it('delete confirm flow removes artifact on success', async () => {
    const art = makeArtifact();
    vi.mocked(client.get).mockResolvedValueOnce({ data: [art] });
    vi.mocked(client.delete).mockResolvedValueOnce({});

    // Second list call after invalidation returns empty
    vi.mocked(client.get).mockResolvedValueOnce({ data: [] });

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());

    // Click delete button to open confirm dialog
    fireEvent.click(screen.getByTestId('artifact-delete-btn-art-1'));

    // Confirm dialog should appear
    expect(screen.getByText(/delete artifact/i)).toBeInTheDocument();

    // Click submit
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));

    await waitFor(() =>
      expect(client.delete).toHaveBeenCalledWith('/organizations/org-1/artifacts/art-1'),
    );
  });

  it('shows deleteForbidden message when DELETE returns 405', async () => {
    const art = makeArtifact({
      destinationKind: DestinationKindENUM.SFTP,
      signedUrl: null,
    });
    vi.mocked(client.get).mockResolvedValueOnce({ data: [art] });
    const axiosError = Object.assign(new Error('Method Not Allowed'), {
      response: { status: 405 },
    });
    vi.mocked(client.delete).mockRejectedValueOnce(axiosError);

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('artifact-delete-btn-art-1'));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));

    await waitFor(() =>
      expect(screen.getByTestId('artifact-delete-error')).toBeInTheDocument(),
    );
    // The localized message for deleteForbidden
    expect(screen.getByTestId('artifact-delete-error').textContent).toMatch(
      /destination does not support deletion/i,
    );
  });

  it('shows a localized error message for non-405 delete failures (item 7)', async () => {
    const art = makeArtifact();
    vi.mocked(client.get).mockResolvedValueOnce({ data: [art] });
    // Simulate a 500 server error (not 405 → not ArtifactNotDeletableError)
    const serverError = Object.assign(new Error('Internal Server Error'), {
      isAxiosError: true,
      response: { status: 500, data: {} },
    });
    vi.mocked(client.delete).mockRejectedValueOnce(serverError);

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('artifact-delete-btn-art-1'));
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/i }));

    await waitFor(() =>
      expect(screen.getByTestId('artifact-delete-error')).toBeInTheDocument(),
    );
    // Should NOT show raw err.message — the error text comes from messageFor
    // which resolves to a localized string (key string in test env).
    expect(screen.getByTestId('artifact-delete-error').textContent).not.toBe(
      'Internal Server Error',
    );
  });

  it('shows copy-path button instead of download for non-S3 rows', async () => {
    const art = makeArtifact({
      destinationKind: DestinationKindENUM.SFTP,
      signedUrl: null,
      destinationRef: { path: '/remote/exports/orders.csv' },
    });
    vi.mocked(client.get).mockResolvedValueOnce({ data: [art] });

    renderWithClient(<ArtifactsTab orgId="org-1" flowRunId="run-1" />);

    await waitFor(() => expect(screen.getByTestId('artifact-row-art-1')).toBeInTheDocument());

    expect(screen.getByTestId('artifact-copy-path-art-1')).toBeInTheDocument();
    expect(screen.queryByTestId('artifact-download-art-1')).toBeNull();
  });
});
