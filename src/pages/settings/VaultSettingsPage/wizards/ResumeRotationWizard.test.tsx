import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { useAlertStore } from '@/stores/alertStore';
import { ResumeRotationWizard } from './ResumeRotationWizard';

function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/', element: <ResumeRotationWizard open orgId="org-A" threshold={2} onClose={onClose} /> }]);
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const CURRENT = 'a'.repeat(40);
const NEW = 'n'.repeat(40);

/** Answers one request after the other, and keeps what was sent. */
function answers(...list: (() => Response)[]) {
  const sent: unknown[] = [];
  server.use(http.post('/organizations/:orgId/vault/resume-rotation', async ({ request }) => {
    sent.push(await request.json());
    return list[sent.length - 1]!();
  }));
  return sent;
}
const done = { orgVaultId: 'ov-1', kekVersion: 2, rotatedAt: '2026-12-22T00:00:00Z' };

async function resumeWith(tokens: { current?: string; next?: string }) {
  if (tokens.current) await userEvent.type(screen.getByLabelText(/current organization vault token/i), tokens.current);
  if (tokens.next) await userEvent.type(screen.getByLabelText(/new organization vault token/i), tokens.next);
  await userEvent.click(screen.getByRole('button', { name: /continue/i }));
  await userEvent.click(screen.getByRole('button', { name: /^resume$/i }));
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

  // The bodies as svc sends them.
  it.each([
    ['the new token', { statusCode: 422, message: 'NEWTOKEN_MISMATCH', error: 'Unprocessable Entity' }, /this is not the new token of the interrupted rotation/i],
    ['the current token', { statusCode: 422, message: 'Unprocessable Entity' }, /this is not the current token/i],
  ])('names the token that is wrong: %s (web-060-07)', async (_which, body, text) => {
    server.use(http.post('/organizations/:orgId/vault/resume-rotation', () => HttpResponse.json(body, { status: 422 })));
    renderWiz();
    await userEvent.type(screen.getByLabelText(/current organization vault token/i), 'a'.repeat(40));
    await userEvent.type(screen.getByLabelText(/new organization vault token/i), 'b'.repeat(40));
    await userEvent.click(screen.getByRole('button', { name: /continue/i }));
    await userEvent.click(screen.getByRole('button', { name: /^resume$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('blames neither token for a 422 about something else', async () => {
    server.use(http.post('/organizations/:orgId/vault/resume-rotation', () => HttpResponse.json({ code: 'SECRETS_UNREADABLE', message: 'Two secrets cannot be read.' }, { status: 422 })));
    useAlertStore.setState({ alerts: [] });
    renderWiz();
    await userEvent.type(screen.getByLabelText(/current organization vault token/i), 'a'.repeat(40));
    await userEvent.type(screen.getByLabelText(/new organization vault token/i), 'b'.repeat(40));
    await userEvent.click(screen.getByRole('button', { name: /continue/i }));
    await userEvent.click(screen.getByRole('button', { name: /^resume$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Two secrets cannot be read\.$/);
    expect(useAlertStore.getState().alerts).toEqual([]);
  });

  it('the current token alone is enough, and the new one and its shares are shown before it closes (web-911-01)', async () => {
    const sent = answers(() => HttpResponse.json({ ...done, generatedToken: NEW, newShares: ['share-1', 'share-2', 'share-3'] }));
    const onClose = vi.fn();
    renderWiz(onClose);
    await resumeWith({ current: CURRENT });
    expect(await screen.findByText(NEW)).toBeInTheDocument();
    expect(screen.getByText(/share-3/)).toBeInTheDocument();
    expect(screen.getByText(/2-of-3/)).toBeInTheDocument();
    expect(sent).toEqual([{ currentToken: CURRENT }]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the new token alone is enough too (web-911-01)', async () => {
    const sent = answers(() => HttpResponse.json(done));
    const onClose = vi.fn();
    renderWiz(onClose);
    await resumeWith({ next: NEW });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent).toEqual([{ newToken: NEW }]);
  });

  it.each([
    [{ code: 'ROTATION_NEEDS_NEW_TOKEN', message: 'raw' }, 409, /with the new token as well/i],
    [{ code: 'ROTATION_NEEDS_CURRENT_TOKEN', message: 'raw' }, 409, /in use when it began/i],
    [{ code: 'RECOVERY_IN_PROGRESS', message: 'raw' }, 409, /repeat the recovery/i],
    [{ message: 'NO_ROTATION_IN_PROGRESS' }, 409, /no unfinished rotation/i],
    [{ message: ['currentToken must be longer than or equal to 32 characters'] }, 400, /at least 32 characters/i],
  ])('says in its own words why it cannot be completed: %j (web-911-01, web-911-04)', async (body, status, text) => {
    answers(() => HttpResponse.json(body, { status }));
    renderWiz();
    await resumeWith({ current: CURRENT });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('when the answer is lost, the same request can be sent again, and leaving is asked about', async () => {
    const sent = answers(() => HttpResponse.error(), () => HttpResponse.json({ message: 'NO_ROTATION_IN_PROGRESS' }, { status: 409 }));
    const onClose = vi.fn();
    renderWiz(onClose);
    await resumeWith({ current: CURRENT });
    expect(await screen.findByRole('alert')).toHaveTextContent(/within ten minutes/i);
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
    const question = await screen.findByRole('dialog', { name: /leave without the new token/i });
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(within(question).getByRole('button', { name: /cancel/i }));
    await resumeWith({});
    expect(await screen.findByText(/cannot be shown again/i)).toBeInTheDocument();
    expect(sent).toEqual(Array(2).fill({ currentToken: CURRENT }));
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

  it('has given it up as well when no rotation is left (web-911-07)', async () => {
    server.use(http.post('/organizations/:orgId/vault/rotate/cancel', () => HttpResponse.json({ message: 'NO_ROTATION_IN_PROGRESS' }, { status: 409 })));
    useAlertStore.setState({ alerts: [] });
    const onClose = vi.fn();
    renderWiz(onClose);
    await userEvent.type(screen.getByLabelText(/current organization vault token/i), CURRENT);
    await userEvent.click(screen.getByRole('button', { name: /give up the rotation/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(useAlertStore.getState().alerts).toMatchObject([{ variant: 'success' }]);
  });
});
