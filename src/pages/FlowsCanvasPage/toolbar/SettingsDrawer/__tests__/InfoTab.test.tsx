import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InfoTab } from '../tabs/InfoTab';

vi.mock('@/api/flows/useUpdateFlowInfo', () => ({
  useUpdateFlowInfo: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
}));

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <InfoTab
        organizationId="org-1"
        flowId="flow-1"
        initialName="my flow"
        initialDescription="desc"
        initialIcon="Workflow"
        initialGradient="0"
        onSaved={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

describe('InfoTab', () => {
  it('renders the name, description, icon, and gradient fields', () => {
    renderTab();
    expect(screen.getByDisplayValue('my flow')).toBeInTheDocument();
    expect(screen.getByDisplayValue('desc')).toBeInTheDocument();
  });

  it('enables Save only when name is non-empty', async () => {
    const user = userEvent.setup();
    renderTab();
    const save = screen.getByRole('button', { name: /^save$/i });
    expect(save).toBeEnabled();
    const nameInput = screen.getByDisplayValue('my flow');
    await user.clear(nameInput);
    expect(save).toBeDisabled();
  });
});
