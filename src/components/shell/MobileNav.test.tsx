import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppShell } from './AppShell';

vi.mock('@/hooks/useTheme', () => ({ useTheme: () => {} }));
vi.mock('./Toaster', () => ({ Toaster: () => null }));
vi.mock('./VaultLockBanner', () => ({ VaultLockBanner: () => null }));
vi.mock('./OfflineBanner', () => ({ OfflineBanner: () => null }));
vi.mock('./ErrorDetailsModal', () => ({ ErrorDetailsModal: () => null }));
vi.mock('./ErrorConsoleDock', () => ({ ErrorConsoleDock: () => null }));
vi.mock('./ImpersonationBanner', () => ({ ImpersonationBanner: () => null }));
vi.mock('./ElevationConfirmDialog', () => ({ ElevationConfirmDialog: () => null }));
vi.mock('./AppWideConsentGate', () => ({ AppWideConsentGate: () => null }));
vi.mock('./OrgLabel', () => ({ OrgLabel: () => <span>Acme</span> }));
vi.mock('./UserMenu', () => ({ UserMenu: () => <span>User</span> }));
vi.mock('./NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('@/components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/api/platform/useImpersonationCurrent', () => ({
  useImpersonationCurrent: () => ({ data: null }),
}));
vi.mock('@/api/flows/useListFlows', () => ({
  useListFlows: () => ({ data: [] }),
}));

function renderShell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/home']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/home" element={<div>Home page</div>} />
            <Route path="/logs" element={<div>Logs page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Mobile navigation drawer', () => {
  it('opens from the topbar button and closes via Escape, close button, and nav link click', async () => {
    const user = userEvent.setup();
    renderShell();

    const toggle = screen.getByTestId('mobile-nav-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('mobile-nav-drawer')).not.toBeInTheDocument();

    // Open and close via Escape — verify dialog semantics, focus trap entry, and focus return
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const drawer = screen.getByTestId('mobile-nav-drawer');
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('mobile-nav-drawer')).not.toBeInTheDocument());
    await waitFor(() => expect(toggle).toHaveFocus());

    // Open and close via Close button inside drawer
    await user.click(toggle);
    const openDrawer = await screen.findByTestId('mobile-nav-drawer');
    const closeBtn = openDrawer.querySelector('button[aria-label="Close menu"]') as HTMLButtonElement;
    expect(closeBtn).toBeTruthy();
    await user.click(closeBtn);
    await waitFor(() => expect(screen.queryByTestId('mobile-nav-drawer')).not.toBeInTheDocument());

    // Open and navigate via a link — drawer closes automatically
    await user.click(toggle);
    await screen.findByTestId('mobile-nav-drawer');
    const logsLinks = screen.getAllByRole('link', { name: /runs & logs/i });
    await user.click(logsLinks[logsLinks.length - 1]!);
    expect(screen.getByText('Logs page')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('mobile-nav-drawer')).not.toBeInTheDocument());
  });
});
