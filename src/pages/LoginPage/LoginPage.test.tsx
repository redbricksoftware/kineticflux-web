import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { LoginPage } from './LoginPage';
import { useAuthStore } from '@/auth/authStore';

// WEB-SEC-006: assert the actual navigate() target rather than relying on a
// second mounted route (none is rendered here), so a backslash-smuggled
// redirect param can be proven rejected.
const navigateMock = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return { ...actual, useNavigate: () => navigateMock };
});

function renderLogin(initialPath = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    useAuthStore.getState().reset();
    localStorage.clear();
    navigateMock.mockReset();
  });

  it('shows email + password fields and submit button', () => {
    renderLogin();
    expect(screen.getByLabelText(/email or username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('logs in successfully and updates authStore', async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.type(screen.getByLabelText(/email or username/i), 'bryce@acme.com');
    await user.type(screen.getByLabelText(/password/i), 'password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });
  });

  it('shows an inline error on bad credentials', async () => {
    const user = userEvent.setup();
    renderLogin();
    await user.type(screen.getByLabelText(/email or username/i), 'bryce@acme.com');
    await user.type(screen.getByLabelText(/password/i), 'wrong-password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/invalid credentials/i)).toBeInTheDocument();
  });

  // RW-POLISH-web-4: svc down (5xx) previously showed the SAME generic
  // "sign-in failed" copy as a wrong password — indistinguishable from a
  // typo'd credential. A distinct message tells the user it's not them.
  it('shows a distinct "server unreachable" message on a 5xx (not the generic or invalid-credentials copy)', async () => {
    server.use(
      http.post('/auth/login', () => HttpResponse.json({ message: 'down' }, { status: 503 })),
    );
    const user = userEvent.setup();
    renderLogin();
    await user.type(screen.getByLabelText(/email or username/i), 'bryce@acme.com');
    await user.type(screen.getByLabelText(/password/i), 'password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/can't reach the server/i)).toBeInTheDocument();
    expect(screen.queryByText(/invalid credentials/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^sign-in failed\. try again\.$/i)).not.toBeInTheDocument();
  });

  // Same classification, network-error branch (httpStatusOf returns undefined
  // for a non-axios-response failure — a dropped connection, not svc answering).
  it('shows the same "server unreachable" message on a network error (no response at all)', async () => {
    server.use(http.post('/auth/login', () => HttpResponse.error()));
    const user = userEvent.setup();
    renderLogin();
    await user.type(screen.getByLabelText(/email or username/i), 'bryce@acme.com');
    await user.type(screen.getByLabelText(/password/i), 'password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/can't reach the server/i)).toBeInTheDocument();
  });

  it('navigates to a legitimate path-relative redirect target after login', async () => {
    const user = userEvent.setup();
    renderLogin('/login?redirect=%2Fadmin%2Forganizations');
    await user.type(screen.getByLabelText(/email or username/i), 'bryce@acme.com');
    await user.type(screen.getByLabelText(/password/i), 'password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/admin/organizations', { replace: true });
    });
  });

  // WEB-SEC-006: "%2F%5C" decodes to "/\" — the browser's URL parser
  // normalizes that to protocol-relative "//evil.com", resolving cross-origin
  // to https://evil.com/ even though the raw string naively "starts with /".
  it('rejects a backslash-smuggled redirect target and falls back to / (WEB-SEC-006)', async () => {
    const user = userEvent.setup();
    renderLogin('/login?redirect=%2F%5Cevil.com');
    await user.type(screen.getByLabelText(/email or username/i), 'bryce@acme.com');
    await user.type(screen.getByLabelText(/password/i), 'password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/', { replace: true });
    });
  });
});
