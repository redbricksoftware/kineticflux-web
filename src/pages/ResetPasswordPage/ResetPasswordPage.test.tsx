import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import type * as ReactRouter from 'react-router';
import { ResetPasswordPage } from './ResetPasswordPage';

import { client } from '@/api/client';
const postSpy = vi.spyOn(client, 'post');

const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

function renderPage(token = 'valid-token.abc123') {
  return render(
    <MemoryRouter initialEntries={[`/auth/reset-password?token=${token}`]}>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
}

describe('ResetPasswordPage', () => {
  beforeEach(() => {
    postSpy.mockReset();
    navigateMock.mockReset();
  });

  it('renders new password, confirm password, and submit button', () => {
    renderPage();
    expect(screen.getByLabelText(/^new password$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /update password/i })).toBeInTheDocument();
  });

  it('shows mismatch error when passwords do not match', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'a-different-passphrase-77');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(screen.getByText(/passwords don't match/i)).toBeInTheDocument();
    });
  });

  it('re-validates confirm field when new password changes after it matched', async () => {
    const user = userEvent.setup();
    renderPage();
    const newPw = screen.getByLabelText(/^new password$/i);
    const confirmPw = screen.getByLabelText(/confirm new password/i);
    // First make them match, then surface the confirm error by submitting.
    await user.type(newPw, 'correct-horse-battery-staple-92');
    await user.type(confirmPw, 'correct-horse-battery-staple-92');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    // No mismatch yet — they're equal.
    await waitFor(() => {
      expect(screen.queryByText(/passwords don't match/i)).not.toBeInTheDocument();
    });
    // Now edit the NEW password so it no longer matches confirm. The confirm
    // field must re-validate reactively (cross-field check is not stale).
    await user.type(newPw, '-changed');
    await waitFor(() => {
      expect(screen.getByText(/passwords don't match/i)).toBeInTheDocument();
    });
  });

  it('shows too short error when password is under 12 chars', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'short');
    await user.type(screen.getByLabelText(/confirm new password/i), 'short');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(screen.getByText(/at least 12 characters/i)).toBeInTheDocument();
    });
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('shows too weak error for a 12+ char but guessable password', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'password1234');
    await user.type(screen.getByLabelText(/confirm new password/i), 'password1234');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/too easy to guess/i).length).toBeGreaterThan(0);
    });
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('navigates to /login on success', async () => {
    postSpy.mockResolvedValueOnce({ status: 204, data: undefined });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'correct-horse-battery-staple-92');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/login', { replace: true });
    });
  });

  it('shows inline error on 400 (invalid/expired token)', async () => {
    postSpy.mockRejectedValueOnce({ response: { status: 400, data: { statusCode: 400, message: 'The password link is not valid' } } });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'correct-horse-battery-staple-92');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/link/i);
    });
  });

  // svc also knows the person's name and email, so it can refuse what this page
  // let through. It says so with a code, whatever its wording.
  it('does not blame the link when svc finds the password too easy for this account', async () => {
    postSpy.mockRejectedValueOnce({
      response: { status: 400, data: { code: 'PASSWORD_TOO_WEAK', message: 'raw' } },
    });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'correct-horse-battery-staple-92');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/leave out your name and email/i);
  });

  it.each([
    ['the fragment', '/reset?lang=fr#token=u-1.code'],
    ['the query, as in links that were sent before', '/reset?token=u-1.code&lang=fr'],
    ['the fragment rather than the query', '/reset?token=u-1.old&lang=fr#token=u-1.code'],
  ])('takes the code out of the address at once, and still sends it, also after a refusal: %s', async (_, link) => {
    const router = createMemoryRouter([{ path: '/reset', element: <ResetPasswordPage /> }], { initialEntries: [link] });
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(router.state.location.search).toBe('?lang=fr'));
    expect(router.state.location.hash).toBe('');
    // Replaced, not pushed: going back must not bring the code up again.
    expect(router.state.historyAction).toBe('REPLACE');

    postSpy.mockRejectedValue({ response: { status: 400, data: { code: 'PASSWORD_TOO_WEAK' } } });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'correct-horse-battery-staple-92');
    for (const attempt of [1, 2]) {
      await user.click(screen.getByRole('button', { name: /update password/i }));
      await waitFor(() => expect(postSpy).toHaveBeenCalledTimes(attempt));
      expect(postSpy).toHaveBeenLastCalledWith('/auth/password-reset/confirm', { token: 'u-1.code', newPassword: 'correct-horse-battery-staple-92' });
      await waitFor(() => expect(screen.getByRole('button', { name: /update password/i })).toBeEnabled());
    }
  });

  // Only the fragment differs then, so the browser does not load the page anew.
  it('takes the code of a second link that is opened on the same page', async () => {
    const router = createMemoryRouter([{ path: '/reset', element: <ResetPasswordPage /> }], { initialEntries: ['/reset#token=u-1.old'] });
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await act(() => router.navigate('/reset#token=u-1.new'));
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    postSpy.mockResolvedValueOnce({ status: 204, data: undefined });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'correct-horse-battery-staple-92');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/auth/password-reset/confirm', { token: 'u-1.new', newPassword: 'correct-horse-battery-staple-92' }));
  });

  it('says that the link must be opened again when there is no code, as after a reload', () => {
    render(<MemoryRouter initialEntries={['/reset']}><ResetPasswordPage /></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent(/open the link in the email again/i);
    expect(screen.getByRole('button', { name: /update password/i })).toBeDisabled();
  });
});
