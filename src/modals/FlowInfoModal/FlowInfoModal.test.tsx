import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { FlowInfoModal } from './FlowInfoModal';

const mockFlow: Flow = {
  flowId: 'flow-1',
  organizationId: 'org-1',
  name: 'Renamed',
  description: 'New description',
  isActive: true,
  basedOnTemplateId: null,
  data: {},
  createdAt: null,
  updatedAt: null,
} as unknown as Flow;

beforeEach(() => {
  vi.clearAllMocks();
});

function renderModal(overrides: Partial<React.ComponentProps<typeof FlowInfoModal>> = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const utils = render(
    <QueryClientProvider client={qc}>
      <FlowInfoModal
        open
        organizationId="org-1"
        flowId="flow-1"
        initialName="Old name"
        initialDescription="Old description"
        onClose={onClose}
        onSaved={onSaved}
        {...overrides}
      />
    </QueryClientProvider>,
  );
  return { ...utils, onClose, onSaved };
}

describe('FlowInfoModal', () => {
  it('renders initial values into name and description fields', () => {
    renderModal();
    expect(screen.getByLabelText(/name/i)).toHaveValue('Old name');
    expect(screen.getByLabelText(/description/i)).toHaveValue('Old description');
  });

  it('disables Save when name is empty/whitespace', () => {
    renderModal();
    const name = screen.getByLabelText(/name/i);
    fireEvent.change(name, { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled();
  });

  it('PATCHes trimmed name and description, calls onSaved + onClose', async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: mockFlow });
    const { onClose, onSaved } = renderModal();

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: '  Renamed  ' } });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: 'New description' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(client.patch).toHaveBeenCalledWith(
        '/organizations/org-1/flows/flow-1',
        expect.objectContaining({ name: 'Renamed', description: 'New description' }),
      );
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Renamed', description: 'New description' }),
    ));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('sends description: null when textarea is cleared', async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: { ...mockFlow, description: null } });
    renderModal();

    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(client.patch).toHaveBeenCalledWith(
        '/organizations/org-1/flows/flow-1',
        expect.objectContaining({ name: 'Old name', description: null }),
      );
    });
  });

  it('pre-fills icon and gradient from initial values', () => {
    renderModal({
      initialIcon: 'Mail',
      initialGradient: '3',
    });
    // Gradient index 3 → aria-label "Gradient 4"
    expect(screen.getByRole('button', { name: /gradient 4/i })).toHaveAttribute('aria-pressed', 'true');
  });

  it('sends icon and gradient in PATCH body when changed', async () => {
    vi.mocked(client.patch).mockResolvedValueOnce({ data: mockFlow });
    renderModal({
      initialIcon: 'Workflow',
      initialGradient: '0',
    });

    // Change gradient to index 5 (Gradient 6)
    fireEvent.click(screen.getByRole('button', { name: /gradient 6/i }));

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(client.patch).toHaveBeenCalledWith(
        '/organizations/org-1/flows/flow-1',
        expect.objectContaining({ icon: 'Workflow', gradient: '5' }),
      );
    });
  });

  it('shows an inline error on PATCH failure', async () => {
    vi.mocked(client.patch).mockRejectedValueOnce({
      isAxiosError: true,
      message: 'Request failed',
      response: { data: { message: 'name already taken' } },
    });
    renderModal();
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/name already taken|failed/i);
  });

  it('calls onClose when Cancel clicked, does not PATCH', () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
    expect(client.patch).not.toHaveBeenCalled();
  });

  it('does not render anything when open is false', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <FlowInfoModal
          open={false}
          organizationId="org-1"
          flowId="flow-1"
          initialName="x"
          initialDescription={null}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
