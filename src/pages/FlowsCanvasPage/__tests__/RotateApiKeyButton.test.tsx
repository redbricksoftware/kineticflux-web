import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RotateApiKeyButton } from '../RotateApiKeyButton';
import { WebhookSecretCacheProvider } from '../WebhookSecretCacheContext';
import { client } from '@/api/client';

vi.mock('@/api/client', () => ({
  client: { patch: vi.fn() },
}));

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WebhookSecretCacheProvider>{ui}</WebhookSecretCacheProvider>
  </QueryClientProvider>
);

describe('RotateApiKeyButton', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('shows confirm dialog on click, calls rotate on confirm', async () => {
    (client.patch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      data: { triggerId: 't1', vertexId: 'wh1', signingSecret: 'new-secret' },
    });
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh1" />));
    fireEvent.click(screen.getByRole('button', { name: /rotate/i }));
    expect(await screen.findByText(/old key stops working/i)).toBeInTheDocument();
    // After opening, there are two buttons matching /rotate/i — the trigger and the confirm.
    // Use the dialog's confirm button (exact label "Rotate"). The dialog confirm
    // is the last one rendered (inside the portaled DialogFooter).
    const confirmButtons = screen.getAllByRole('button', { name: /^rotate$/i });
    const lastConfirm = confirmButtons[confirmButtons.length - 1];
    expect(lastConfirm).toBeDefined();
    fireEvent.click(lastConfirm!);
    await waitFor(() =>
      expect(client.patch).toHaveBeenCalledWith('/organizations/org1/flows/f1/triggers/by-vertex/wh1/rotate'),
    );
  });

  it('cancel closes dialog without firing mutation', async () => {
    render(wrap(<RotateApiKeyButton orgId="org1" flowId="f1" vertexId="wh1" />));
    fireEvent.click(screen.getByRole('button', { name: /rotate/i }));
    fireEvent.click(await screen.findByRole('button', { name: /cancel/i }));
    expect(client.patch).not.toHaveBeenCalled();
  });
});
