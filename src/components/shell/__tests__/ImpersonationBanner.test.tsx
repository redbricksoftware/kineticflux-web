import { beforeEach, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { confirmLeaving } from '@/hooks/useUnsavedChangesGuard';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ImpersonationBanner } from '../ImpersonationBanner';

vi.mock('@/auth/loadPage', async (actual) => ({ ...(await actual<object>()), loadPage: vi.fn() }));
vi.mock('@/hooks/useUnsavedChangesGuard', () => ({ confirmLeaving: vi.fn() }));

beforeEach(() => {
  useAuthStore.getState().reset();
  useAuthStore.setState({ hasPermission: (_org: unknown, p: unknown) => p === PermissionENUM.PLATFORM_ADMIN } as never);
});

// Ending it loads the page anew, and with that goes what was not saved (web-905-05).
it('ends the impersonation only when the person agrees to lose unsaved changes', async () => {
  const end = vi.fn(() => HttpResponse.json({}));
  server.use(
    http.get('*/platform/impersonate/current', () => HttpResponse.json({
      session: { id: 'i-1', reason: 'support', expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
      targetUser: { name: 'Anna', emailOrUserName: 'anna' }, targetOrg: { name: 'Acme' },
    })),
    http.post('*/platform/impersonate/end', end),
  );
  renderWithProviders(<ImpersonationBanner />);
  const button = await screen.findByRole('button', { name: /end/i });
  vi.mocked(confirmLeaving).mockReturnValueOnce(false);
  await userEvent.click(button);
  await new Promise((r) => setTimeout(r, 30));
  expect(end).not.toHaveBeenCalled();
  vi.mocked(confirmLeaving).mockReturnValueOnce(true);
  await userEvent.click(button);
  await waitFor(() => expect(end).toHaveBeenCalledTimes(1));
});
