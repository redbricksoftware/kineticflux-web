import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';

// ── Mock react-router navigate ────────────────────────────────────────────────

const mockNavigate = vi.fn();

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// ── Mock axios client ─────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';

// ── Component under test ──────────────────────────────────────────────────────

import { NewFlowDialog } from '../NewFlowDialog';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderDialog(
  props: Partial<{ orgId: string; onClose: () => void }> = {},
) {
  const { orgId = 'org-1', onClose = vi.fn() } = props;

  return render(
    <MemoryRouter>
      <QueryClientProvider client={makeQC()}>
        <NewFlowDialog orgId={orgId} onClose={onClose} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

// Helper to wrap async children so they can receive arbitrary children
function Wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <QueryClientProvider client={makeQC()}>{children}</QueryClientProvider>
    </MemoryRouter>
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('NewFlowDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigate.mockResolvedValue(undefined);
  });

  // ── Test 1: Create button disabled while name is empty ────────────────────

  it('disables Create button when name is empty', () => {
    renderDialog();
    const createBtn = screen.getByRole('button', { name: /create/i });
    expect(createBtn).toBeDisabled();
  });

  it('enables Create button when name has a value', async () => {
    renderDialog();
    const nameInput = screen.getByLabelText(/name/i);
    await act(async () => {
      fireEvent.change(nameInput, { target: { value: 'My Flow' } });
    });
    const createBtn = screen.getByRole('button', { name: /^create$/i });
    expect(createBtn).not.toBeDisabled();
  });

  // ── Test 2: Fills name + description, calls mutation, navigates ───────────

  it('calls mutation with trimmed name and description and navigates on success', async () => {
    const mockFlow = {
      flowId: 'flow-abc',
      organizationId: 'org-1',
      name: 'My Flow',
      description: 'Some description',
      isActive: true,
      data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
      basedOnTemplateId: null,
      basedOnTemplate: null,
      organization: null,
      standardFields: null,
    };

    vi.mocked(client.post).mockResolvedValueOnce({ data: mockFlow });

    renderDialog();

    // Fill name
    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: '  My Flow  ' },
    });

    // Fill description
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: '  Some description  ' },
    });

    // Submit
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(client.post).toHaveBeenCalledWith(
        '/organizations/org-1/flows',
        { name: 'My Flow', description: 'Some description' },
      );
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/flows/flow-abc');
    });
  });

  it('omits description from payload when description is blank', async () => {
    const mockFlow = {
      flowId: 'flow-xyz',
      organizationId: 'org-1',
      name: 'Minimal Flow',
      description: null,
      isActive: true,
      data: { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
      basedOnTemplateId: null,
      basedOnTemplate: null,
      organization: null,
      standardFields: null,
    };

    vi.mocked(client.post).mockResolvedValueOnce({ data: mockFlow });

    renderDialog();

    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: 'Minimal Flow' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(client.post).toHaveBeenCalledWith(
        '/organizations/org-1/flows',
        { name: 'Minimal Flow' },
      );
    });
  });

  // ── Test 3: 400 server error → inline alert, modal stays open ────────────

  it('renders inline error from server and keeps modal open on 400', async () => {
    const axiosErr = Object.assign(new Error('Bad Request'), {
      isAxiosError: true,
      response: {
        status: 400,
        data: { message: 'name too long' },
      },
    });

    vi.mocked(client.post).mockRejectedValueOnce(axiosErr);

    renderDialog();

    fireEvent.change(screen.getByLabelText(/name/i), {
      target: { value: 'A'.repeat(256) },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(screen.getByRole('alert')).toHaveTextContent('name too long');

    // Dialog is still open (Create button still present)
    expect(screen.getByRole('button', { name: /^create$/i })).toBeInTheDocument();

    // Navigate was NOT called
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
