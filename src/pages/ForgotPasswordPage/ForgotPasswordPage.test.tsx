import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ForgotPasswordPage } from './ForgotPasswordPage';

// The axios client is mocked globally in vitest setup; we just control per-test behavior.
import { client } from '@/api/client';
const postSpy = vi.spyOn(client, 'post');

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/auth/forgot-password']}>
      <ForgotPasswordPage />
    </MemoryRouter>,
  );
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    postSpy.mockReset();
  });

  it('renders email input and submit button', () => {
    renderPage();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send reset link/i })).toBeInTheDocument();
  });

  it('shows generic success message after successful POST (never reveals email existence)', async () => {
    postSpy.mockResolvedValueOnce({ status: 204, data: undefined });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/email/i), 'bryce@acme.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    await waitFor(() => {
      expect(screen.getByText(/if that email matches an account/i)).toBeInTheDocument();
    });
    // The form should no longer be present once the success state is shown.
    expect(screen.queryByRole('button', { name: /send reset link/i })).not.toBeInTheDocument();
  });

  it('shows inline error on POST failure', async () => {
    postSpy.mockRejectedValueOnce(new Error('network error'));
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText(/email/i), 'bryce@acme.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });
  });

  it('shows validation error when email is empty on submit', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    await waitFor(() => {
      expect(screen.getByText(/required/i)).toBeInTheDocument();
    });
  });
});
