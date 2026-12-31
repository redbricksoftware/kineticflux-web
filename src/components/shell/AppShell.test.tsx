import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore, type AuthUser } from '@/auth/authStore';
import { makeAxiosError } from '@/test/makeAxiosError';
import { renderWithProviders } from '@/test/renderWithProviders';

for (const path of ['Sidebar', 'Toaster', 'VaultLockBanner', 'OfflineBanner', 'ErrorDetailsModal', 'ErrorConsoleDock', 'ImpersonationBanner', 'ElevationConfirmDialog', 'AppWideConsentGate', 'OrgLabel', 'UserMenu', 'NotificationBell']) {
  vi.doMock(`./${path}`, () => ({ [path]: () => null }));
}

vi.mock('@/hooks/useTheme', () => ({ useTheme: () => {} }));
vi.mock('@/components/ui/ThemeToggle', () => ({ ThemeToggle: () => null }));

const KEPT = /What is on the screen stays/;
let failing = false;
beforeEach(() => {
  failing = false;
  useAuthStore.setState({ user: { userId: 'u-1' } as AuthUser });
});
afterEach(() => useAuthStore.setState({ user: null }));

function Page() {
  const { data } = useQuery({ queryKey: ['any'], queryFn: () => (failing ? Promise.reject(makeAxiosError(403)) : Promise.resolve('Payroll')) });
  return <>{data ?? 'Refused'}<input aria-label="Reason" /><Link to="/x/o-2">Other organization</Link></>;
}

async function show() {
  const { AppShell: Shell } = await import('./AppShell');
  return renderWithProviders(
    <Routes><Route element={<Shell />}><Route path="/x/:orgId" element={<Page />} /></Route></Routes>,
    { initialEntries: ['/x/o-1'] },
  );
}

describe('AppShell after a refusal (web-924-05)', () => {
  it.each<[string, () => void]>([
    ['organization', () => fireEvent.click(screen.getByRole('link', { name: 'Other organization' }))],
    ['person', () => useAuthStore.setState({ user: { userId: 'u-2' } as AuthUser })],
  ])('keeps nothing for another %s, although something is typed', async (_what, change) => {
    const { queryClient } = await show();
    await screen.findByText('Payroll');
    await userEvent.type(screen.getByLabelText('Reason'), 'x');
    failing = true;
    await act(() => queryClient.refetchQueries());
    expect(screen.getByText(KEPT)).toBeInTheDocument();
    act(change);
    expect(await screen.findByText('Refused')).toBeInTheDocument();
    expect(queryClient.getQueryData(['any'])).toBeUndefined();
  });

  it('does not take the language in the header for something typed', async () => {
    const { queryClient } = await show();
    await screen.findByText('Payroll');
    fireEvent.input(screen.getByRole('combobox', { name: 'Language' }), { target: { value: 'fr' } });
    failing = true;
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByText('Refused')).toBeInTheDocument();
  });

  it('renders a skip-to-content link targeting the main landmark', async () => {
    await show();
    const skip = screen.getByRole('link', { name: /skip to content/i });
    expect(skip).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
  });
});
