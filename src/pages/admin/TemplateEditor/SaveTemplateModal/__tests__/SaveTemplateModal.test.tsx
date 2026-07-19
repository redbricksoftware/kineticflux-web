import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { SaveTemplateModal } from '../index';

// ── Mocks ─────────────────────────────────────────────────────────────────────

// useUpdateTemplateMutation is mocked per-test via muteMock below.
const mutate = vi.fn();
vi.mock('../../api/useUpdateTemplateMutation', () => ({
  useUpdateTemplateMutation: () => ({ mutate, isPending: false }),
}));

// Component manifests drive scanFields' secret classification. InputTypeENUM is
// a string enum, so raw string types work in this hoisted fixture.
const { testManifests } = vi.hoisted(() => ({
  testManifests: new Map([
    [
      'test.node',
      {
        componentId: 'test.node',
        displayName: 'OpenAI',
        inputs: [
          { type: 'SECRET', name: 'apiKey', displayName: 'API Key' },
          { type: 'STRING', name: 'prompt', displayName: 'Prompt' },
        ],
      },
    ],
  ]),
}));
vi.mock('@/hooks/useComponentManifests', () => ({
  useManifests: () => testManifests,
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

const mkQC = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const wrapper =
  (qc: QueryClient) =>
  ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );

const baseProps = {
  open: true,
  onClose: vi.fn(),
  templateId: 't1',
  currentMetadata: {
    name: 'Customer Onboarding',
    description: null,
    icon: null,
    gradient: null,
    categoryIds: [] as string[],
  },
  currentGraph: {
    nodes: [
      {
        id: 'n1',
        // Flat node: componentId + field values. prompt is STRING → OPTIONAL.
        data: { componentId: 'test.node', prompt: 'You are helpful' },
      },
    ],
    edges: [],
  },
  lockVersion: 1,
  onSaved: vi.fn(),
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SaveTemplateModal', () => {
  let qc: QueryClient;

  beforeEach(() => {
    qc = mkQC();
    vi.clearAllMocks();
  });

  it('renders ExpandedStripPanel with rows from canvas state when open', () => {
    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    // The ExpandedStripPanel summary text is "What gets stored in this template"
    expect(screen.getByText(/What gets stored/i)).toBeInTheDocument();
    // The field row "Prompt" should appear
    expect(screen.getByText('Prompt')).toBeInTheDocument();
  });

  it('renders nothing when open=false', () => {
    const { container } = render(<SaveTemplateModal {...baseProps} open={false} />, {
      wrapper: wrapper(qc),
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('calls mutate with correct payload when Save is clicked', () => {
    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(mutate).toHaveBeenCalledOnce();
    const [payload] = mutate.mock.calls[0] as [Record<string, unknown>];
    expect(payload).toMatchObject({
      name: 'Customer Onboarding',
      lockVersion: 1,
    });
  });

  it('shows ConcurrencyConflictBanner when mutate calls onError with 409', async () => {
    // Override mutate to immediately call onError with a 409-shaped error
    mutate.mockImplementationOnce((_payload: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError({
        response: {
          status: 409,
          data: {
            currentLockVersion: 2,
            yourLockVersion: 1,
            lastUpdatedByUserId: 'alice@example.com',
          },
        },
      });
    });

    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Server has version 2/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/alice@example.com/i)).toBeInTheDocument();
  });

  it('shows ZodValidationBanner when mutate calls onError with 422', async () => {
    mutate.mockImplementationOnce((_payload: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError({
        response: {
          status: 422,
          data: {
            nodeId: 'n1',
            fieldName: 'prompt',
            zodIssues: [{ path: ['value'], message: 'Too short', code: 'too_small' }],
          },
        },
      });
    });

    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Validation failed/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Too short/i)).toBeInTheDocument();
  });

  it('shows generic error banner when mutate calls onError with a non-409/422 error', async () => {
    mutate.mockImplementationOnce((_payload: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError({
        response: {
          status: 500,
          data: {},
        },
      });
    });

    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
    // Should NOT show the concurrency or zod banners
    expect(screen.queryByText(/Server has version/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Validation failed/i)).not.toBeInTheDocument();
  });
});
