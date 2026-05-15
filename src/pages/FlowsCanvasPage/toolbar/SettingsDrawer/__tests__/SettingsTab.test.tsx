import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsTab } from '../tabs/SettingsTab';

const mutateAsync = vi.fn().mockResolvedValue({});
vi.mock('@/api/flows/useUpdateFlow', () => ({
  useUpdateFlow: () => ({ mutateAsync, isPending: false }),
}));

const push = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (selector: (s: { push: typeof push }) => unknown) => selector({ push }),
}));

function renderTab(initial: string | null = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SettingsTab
        organizationId="org-1"
        flowId="flow-1"
        flowFailureContact={initial}
      />
    </QueryClientProvider>,
  );
}

describe('SettingsTab', () => {
  beforeEach(() => {
    mutateAsync.mockClear();
    push.mockClear();
  });

  it('shows initial contact email', () => {
    renderTab('foo@bar.com');
    expect(screen.getByDisplayValue('foo@bar.com')).toBeInTheDocument();
  });

  it('rejects invalid email and pushes error alert', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.type(screen.getByLabelText(/failure-notification recipient/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
  });

  it('saves trimmed email and pushes success alert', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.type(screen.getByLabelText(/failure-notification recipient/i), '  ops@x.com  ');
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: 'ops@x.com' }));
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
  });

  it('saves null when cleared', async () => {
    const user = userEvent.setup();
    renderTab('old@x.com');
    await user.clear(screen.getByLabelText(/failure-notification recipient/i));
    await user.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ flowFailureContact: null }));
  });

  it('does not overwrite in-progress edits when the prop changes after mount', async () => {
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <SettingsTab organizationId="org-1" flowId="flow-1" flowFailureContact="old@x.com" />
      </QueryClientProvider>,
    );
    const input = screen.getByDisplayValue('old@x.com');
    await user.clear(input);
    await user.type(input, 'mid-edit@x.com');

    rerender(
      <QueryClientProvider client={qc}>
        <SettingsTab organizationId="org-1" flowId="flow-1" flowFailureContact="server@x.com" />
      </QueryClientProvider>,
    );

    expect(screen.getByDisplayValue('mid-edit@x.com')).toBeInTheDocument();
  });
});
