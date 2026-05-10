import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { FlowSettingsButton } from './FlowSettingsButton';

const mockUpdate = vi.fn().mockResolvedValue(undefined);

vi.mock('@/api/flows/useUpdateFlow', () => ({
  useUpdateFlow: () => ({ mutateAsync: mockUpdate, isPending: false }),
}));
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: () => vi.fn(),
}));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { userPermissions: { organizationId: string | null }[] }) => unknown) =>
    selector({ userPermissions: [{ organizationId: 'org-1' }] }),
}));

function r(props: { flowId: string; flowFailureContact: string | null }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FlowSettingsButton {...props} />
    </QueryClientProvider>,
  );
}

describe('FlowSettingsButton', () => {
  beforeEach(() => {
    mockUpdate.mockReset();
    mockUpdate.mockResolvedValue(undefined);
  });

  it('opens the dialog and shows the current contact', async () => {
    r({ flowId: 'flow-1', flowFailureContact: 'owner@acme.com' });
    await userEvent.click(screen.getByRole('button', { name: /flow settings/i }));
    expect(screen.getByDisplayValue('owner@acme.com')).toBeInTheDocument();
  });

  it('saves a new email', async () => {
    r({ flowId: 'flow-1', flowFailureContact: null });
    await userEvent.click(screen.getByRole('button', { name: /flow settings/i }));
    const input = screen.getByPlaceholderText(/email/i);
    await userEvent.type(input, 'new@acme.com');
    await userEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ flowFailureContact: 'new@acme.com' }),
      );
    });
  });

  it('clears the field via the Clear button', async () => {
    r({ flowId: 'flow-1', flowFailureContact: 'old@acme.com' });
    await userEvent.click(screen.getByRole('button', { name: /flow settings/i }));
    await userEvent.click(screen.getByRole('button', { name: /^clear$/i }));
    await userEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ flowFailureContact: null }),
      );
    });
  });
});
