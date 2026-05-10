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
    expect(await screen.findByText(/wizard\.common\.errors\.newTokenMismatch|this new token doesn't match/i)).toBeInTheDocument();
  });
});
