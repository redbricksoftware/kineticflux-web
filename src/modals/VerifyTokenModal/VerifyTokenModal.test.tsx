import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VerifyTokenModal } from './VerifyTokenModal';

function renderModal(orgId: string, onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <VerifyTokenModal open orgId={orgId} onClose={onClose} />
    </QueryClientProvider>,
  );
}

describe('VerifyTokenModal', () => {
  it('autofocuses input and submits on Enter; closes on valid', async () => {
    const onClose = vi.fn();
    renderModal('org-A', onClose);
    const input = screen.getByLabelText(/wizard\.verify\.tokenLabel|organization vault token/i);
    expect(input).toHaveFocus();
    await userEvent.type(input, 'a'.repeat(40) + '{Enter}');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('shows inline error on valid:false; field stays editable', async () => {
    server.use(http.post('/organizations/:orgId/vault/verify-token', () =>
      HttpResponse.json({ valid: false })));
    const onClose = vi.fn();
    renderModal('org-A', onClose);
    const input = screen.getByLabelText(/wizard\.verify\.tokenLabel|organization vault token/i);
    await userEvent.type(input, 'a'.repeat(40) + '{Enter}');
    expect(await screen.findByText(/wizard\.common\.errors\.canaryMismatch|that token didn't match/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(input).not.toBeDisabled();
  });

  it.each([
    ['a failure of the vault', () => new HttpResponse(null, { status: 503 }), /could not be checked/i],
    ['no connection', () => HttpResponse.error(), /could not be checked/i],
    ['too many attempts', () => HttpResponse.json({ code: 'VAULT_VERIFY_LOCKED_OUT', message: 'raw' }, { status: 429 }), /too many attempts/i],
    ['a vault without its key', () => HttpResponse.json({ code: 'VAULT_STRANDED', message: 'Vault is STRANDED' }, { status: 409 }), /vault is stranded/i],
  ])('does not call the token wrong after %s', async (_what, answer, says) => {
    server.use(http.post('/organizations/:orgId/vault/verify-token', () => answer() as never));
    renderModal('org-A');
    await userEvent.type(screen.getByLabelText(/organization vault token/i), 'a'.repeat(40) + '{Enter}');
    expect(await screen.findByText(says)).toBeInTheDocument();
    expect(screen.queryByText(/that token didn't match/i)).not.toBeInTheDocument();
  });
});
