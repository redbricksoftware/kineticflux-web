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
// index-1-1 / index-1-4: mirror the REAL useManifests contract — a falsy org id
// (undefined manifestOrgId AND a null active org, i.e. the /admin/templates
// route) yields an EMPTY map; a concrete org id populates the catalog. This lets
// the tests below exercise both the disabled and enabled secret-scan paths.
vi.mock('@/hooks/useComponentManifests', () => ({
  useManifests: (orgId?: string) => (orgId ? testManifests : new Map()),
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
  // A concrete org id so the manifest catalog populates (the ORG-scoped template
  // case). The empty-manifest path is exercised explicitly by overriding this to
  // undefined below.
  manifestOrgId: 'org-1',
  currentMetadata: {
    name: 'Customer Onboarding',
    description: null,
    icon: null,
    gradient: null,
    aiSummary: null,
    aiUsageNotes: null,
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

// A fixture whose SECRET-typed `apiKey` holds a bound secretRefId UUID — used to
// exercise the SECRET_LOCKED force-add + the blankedFields payload (index-1-1 /
// index-1-4). A canonical UUID is content-heuristic-exempt, so the ONLY thing
// that classifies it as a secret is the manifest input TYPE — proving the scan
// is genuinely manifest-driven.
const secretProps = {
  ...baseProps,
  currentGraph: {
    nodes: [
      {
        id: 'n1',
        data: {
          componentId: 'test.node',
          apiKey: '11111111-1111-1111-1111-111111111111',
          prompt: 'You are helpful',
        },
      },
    ],
    edges: [],
  },
};

const zodError = {
  response: {
    status: 422,
    data: {
      nodeId: 'n1',
      fieldName: 'prompt',
      zodIssues: [{ path: ['value'], message: 'Too short', code: 'too_small' }],
    },
  },
};

const conflictError = {
  response: {
    status: 409,
    data: { currentLockVersion: 2, yourLockVersion: 1, lastUpdatedByUserId: null },
  },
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
      opts.onError(zodError);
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

  // ── index-1-1 / index-1-4: manifest-driven SECRET_LOCKED scan ────────────────

  it('populated manifest map: a SECRET-typed field is masked and force-added to blankedFields', () => {
    render(<SaveTemplateModal {...secretProps} />, { wrapper: wrapper(qc) });
    // apiKey (SECRET) is SECRET_LOCKED → its value is masked in the review list.
    expect(screen.getByText('API Key')).toBeInTheDocument();
    expect(screen.getByText('••••••••')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    const [payload] = mutate.mock.calls[0] as [
      { blankedFields: { nodeId: string; fieldName: string }[] },
    ];
    // The SECRET_LOCKED row is force-added even though the user never ticked it.
    expect(payload.blankedFields).toContainEqual({ nodeId: 'n1', fieldName: 'apiKey' });
  });

  it('empty manifest map (no manifestOrgId): SECRET_LOCKED gate never fires — field not masked, not force-blanked', () => {
    render(<SaveTemplateModal {...secretProps} manifestOrgId={undefined} />, { wrapper: wrapper(qc) });
    // Without a manifest the type gate can't fire; a canonical UUID is
    // content-heuristic-exempt, so nothing is masked.
    expect(screen.queryByText('••••••••')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    const [payload] = mutate.mock.calls[0] as [
      { blankedFields: { nodeId: string; fieldName: string }[] },
    ];
    // The bug this pins: with an empty catalog the bound-secret field is NOT
    // force-blanked (would ship the raw secretRefId). Passing the template org
    // (previous test) closes it.
    expect(payload.blankedFields).not.toContainEqual({ nodeId: 'n1', fieldName: 'apiKey' });
  });

  // ── index-1-2: malformed 409 / 422 bodies still surface a banner ─────────────

  it('shows the generic banner when a 409 body fails the conflict shape guard', async () => {
    mutate.mockImplementationOnce((_p: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError({ response: { status: 409, data: { unexpected: 'shape' } } });
    });
    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByText(/Server has version/i)).not.toBeInTheDocument();
  });

  it('shows the generic banner when a 422 body fails the zod shape guard', async () => {
    mutate.mockImplementationOnce((_p: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError({ response: { status: 422, data: { not: 'a zod error' } } });
    });
    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.queryByText(/Validation failed/i)).not.toBeInTheDocument();
  });

  // ── index-1-3: stale banners/selections cleared on reopen ────────────────────

  it('clears a stale conflict banner when the modal is closed and reopened', async () => {
    mutate.mockImplementationOnce((_p: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError(conflictError);
    });
    const { rerender } = render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText(/Server has version 2/i)).toBeInTheDocument());

    // Cancel (parent sets open=false) — the modal stays mounted, returns null.
    rerender(<SaveTemplateModal {...baseProps} open={false} />);
    // Reopen.
    rerender(<SaveTemplateModal {...baseProps} open={true} />);

    expect(screen.queryByText(/Server has version 2/i)).not.toBeInTheDocument();
  });

  // ── index-1-5: "Jump to node" hidden without a handler ───────────────────────

  it('hides the "Jump to node" button when no onJumpToNode handler is wired', async () => {
    mutate.mockImplementationOnce((_p: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError(zodError);
    });
    render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText(/Validation failed/i)).toBeInTheDocument());

    expect(screen.queryByRole('button', { name: /Jump to node/i })).not.toBeInTheDocument();
  });

  it('fires onJumpToNode when a handler is wired and the button is clicked', async () => {
    const onJumpToNode = vi.fn();
    mutate.mockImplementationOnce((_p: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError(zodError);
    });
    render(<SaveTemplateModal {...baseProps} onJumpToNode={onJumpToNode} />, { wrapper: wrapper(qc) });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText(/Validation failed/i)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Jump to node/i }));
    expect(onJumpToNode).toHaveBeenCalledWith('n1');
  });

  // ── index-1-6: reload gated behind window.confirm ────────────────────────────

  it('reloads only after window.confirm is accepted', async () => {
    mutate.mockImplementationOnce((_p: unknown, opts: { onError: (e: unknown) => void }) => {
      opts.onError(conflictError);
    });
    const reload = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...originalLocation, reload },
    });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      render(<SaveTemplateModal {...baseProps} />, { wrapper: wrapper(qc) });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
      await waitFor(() => expect(screen.getByText(/Server has version 2/i)).toBeInTheDocument());

      // Confirm declined → no reload.
      fireEvent.click(screen.getByRole('button', { name: /^Reload$/i }));
      expect(confirmSpy).toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();

      // Confirm accepted → reload fires.
      confirmSpy.mockReturnValue(true);
      fireEvent.click(screen.getByRole('button', { name: /^Reload$/i }));
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: originalLocation,
      });
      confirmSpy.mockRestore();
    }
  });
});
