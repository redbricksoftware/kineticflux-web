import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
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
    postSpy.mockRejectedValueOnce({ response: { status: 400, data: { message: 'Token expired' } } });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/^new password$/i), 'correct-horse-battery-staple-92');
    await user.type(screen.getByLabelText(/confirm new password/i), 'correct-horse-battery-staple-92');
    await user.click(screen.getByRole('button', { name: /update password/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
  });
});
