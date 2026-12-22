import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { I18nextProvider } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupI18nForTests } from '@/i18n/testUtils';
import i18nInstance from '@/i18n';
import { MemberOrgSwitcherModal } from '../MemberOrgSwitcherModal';

setupI18nForTests();

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

const mockSetExplicitOrgId = vi.fn();
vi.mock('@/stores/activeOrgStore', () => ({
  useActiveOrgStore: <T,>(sel: (s: { setExplicitOrgId: (id: string | null) => void }) => T) =>
    sel({ setExplicitOrgId: mockSetExplicitOrgId }),
}));

const twoOrgs = [
  { organizationId: 'org-1', name: 'Acme Corp', slug: 'acme' },
  { organizationId: 'org-2', name: 'Globex', slug: 'globex' },
];

const mockUseMyOrgs = vi.fn(() => ({
  orgs: twoOrgs,
  isLoading: false,
  isError: false,
}));
vi.mock('@/api/organizations/useMyOrgs', () => ({
  useMyOrgs: () => mockUseMyOrgs(),
}));

function renderModal(props: {
  open: boolean;
  onClose: () => void;
  currentOrgId: string | null;
}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18nInstance}>
        <MemoryRouter>
          <MemberOrgSwitcherModal {...props} />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('MemberOrgSwitcherModal', () => {
  const onClose = vi.fn();

  beforeEach(() => {
    mockNavigate.mockReset();
    mockSetExplicitOrgId.mockReset();
    onClose.mockReset();
    mockUseMyOrgs.mockReturnValue({ orgs: twoOrgs, isLoading: false, isError: false });
  });

  it('renders both orgs as options', () => {
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    expect(screen.getByRole('option', { name: /Acme Corp/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Globex/ })).toBeInTheDocument();
  });

  it('marks the current org as selected', () => {
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    const currentOption = screen.getByRole('option', { name: /Acme Corp/ });
    expect(currentOption).toHaveAttribute('aria-selected', 'true');
    const otherOption = screen.getByRole('option', { name: /Globex/ });
    expect(otherOption).toHaveAttribute('aria-selected', 'false');
  });

  it('shows the "Current" badge on the current org', () => {
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    expect(screen.getByText('Current')).toBeInTheDocument();
  });

  it('clicking a different org calls setExplicitOrgId and navigate then closes', () => {
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    fireEvent.click(screen.getByRole('option', { name: /Globex/ }));
    expect(mockSetExplicitOrgId).toHaveBeenCalledWith('org-2');
    expect(onClose).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/home');
  });

  it('clicking the current org only calls onClose, not setExplicitOrgId or navigate', () => {
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    fireEvent.click(screen.getByRole('option', { name: /Acme Corp/ }));
    expect(mockSetExplicitOrgId).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('shows loading state', () => {
    mockUseMyOrgs.mockReturnValue({ orgs: [], isLoading: true, isError: false });
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    expect(screen.getByText(/Loading organizations/i)).toBeInTheDocument();
  });

  it('shows error state', () => {
    mockUseMyOrgs.mockReturnValue({ orgs: [], isLoading: false, isError: true });
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    expect(screen.getByText(/Couldn't load organizations/i)).toBeInTheDocument();
  });

  it('still lets one switch when the names could not be loaded (web-011-01)', () => {
    mockUseMyOrgs.mockReturnValue({ orgs: [{ organizationId: 'org-2', name: 'org-2', slug: '' }], isLoading: false, isError: true });
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    expect(screen.getByText(/Couldn't load organizations/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'org-2' }));
    expect(mockSetExplicitOrgId).toHaveBeenCalledWith('org-2');
  });

  it('shows empty state when orgs list is empty', () => {
    mockUseMyOrgs.mockReturnValue({ orgs: [], isLoading: false, isError: false });
    renderModal({ open: true, onClose, currentOrgId: 'org-1' });
    expect(screen.getByText(/No organizations match/i)).toBeInTheDocument();
  });
});
