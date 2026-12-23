import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ResumeRotationWizard } from './ResumeRotationWizard';

function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ResumeRotationWizard open orgId="org-A" onClose={onClose} />
    </QueryClientProvider>,
  );
}

describe('ResumeRotationWizard', () => {
  it('submits both tokens and closes on success', async () => {
    const onClose = vi.fn();
    renderWiz(onClose);
    await userEvent.type(screen.getByLabelText(/wizard\.resume\.currentLabel|current organization vault token/i), 'a'.repeat(40));
    await userEvent.type(screen.getByLabelText(/wizard\.resume\.newLabel|new organization vault token/i), 'b'.repeat(40));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.continue|continue/i }));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.resume\.cta|^resume$/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('shows newTokenMismatch error on 422', async () => {
    server.use(http.post('/organizations/:orgId/vault/resume-rotation', () =>
      HttpResponse.json({ code: 'NEWTOKEN_MISMATCH' }, { status: 422 })));
    renderWiz();
    await userEvent.type(screen.getByLabelText(/wizard\.resume\.currentLabel|current organization vault token/i), 'a'.repeat(40));
    await userEvent.type(screen.getByLabelText(/wizard\.resume\.newLabel|new organization vault token/i), 'b'.repeat(40));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.continue|continue/i }));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.resume\.cta|^resume$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/this new token doesn't match/i);
  });

  it('gives the rotation up with the current token alone (web-910-02)', async () => {
    const sent: unknown[] = [];
    server.use(http.post('/organizations/:orgId/vault/rotate/cancel', async ({ request }) => {
      sent.push(await request.json());
      return sent.length === 1 ? HttpResponse.json({ message: 'TOKEN_INVALID' }, { status: 422 }) : HttpResponse.json({ status: 'ACTIVE', kekVersion: 1 });
    }));
    const onClose = vi.fn();
    renderWiz(onClose);
    const button = screen.getByRole('button', { name: /give up the rotation/i });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/current organization vault token/i), 'a'.repeat(40));
    await userEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(/that token didn't match/i);
    await userEvent.click(button);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent).toEqual(Array(2).fill({ currentToken: 'a'.repeat(40) }));
  });
});
