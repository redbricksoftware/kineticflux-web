import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import {
  ConsentGateTypeENUM,
  ConsentFeatureKeyENUM,
  ConsentAckModeENUM,
  ConsentFrequencyENUM,
  ConsentNoticeStatusENUM,
} from '@kineticflux/shared-dto/enums/consent.enum';
import { RoleENUM } from '@kineticflux/shared-dto/enums/index';
import type { ConsentNotice } from '@kineticflux/shared-dto/consent/consentNotice.entity';
import { ConsentNoticesPage } from './ConsentNoticesPage';

const draftNotice: ConsentNotice = {
  noticeId: 'n1',
  key: 'community-templates-disclaimer',
  title: 'Community Templates Disclaimer',
  body: 'Body text',
  version: 1,
  gateType: ConsentGateTypeENUM.FEATURE,
  featureKey: ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES,
  ackMode: ConsentAckModeENUM.PER_USER,
  minAckRole: null,
  targetRoles: [],
  frequency: ConsentFrequencyENUM.ONCE,
  everyTimeTtlHours: 24,
  status: ConsentNoticeStatusENUM.DRAFT,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
};

const activeNotice: ConsentNotice = {
  ...draftNotice,
  noticeId: 'n2',
  key: 'terms-of-service',
  title: 'Terms of Service',
  gateType: ConsentGateTypeENUM.APP_WIDE,
  featureKey: null,
  status: ConsentNoticeStatusENUM.ACTIVE,
  version: 2,
};

// ACTIVE + ackMode ORG so featureKey AND minAckRole both render, letting the
// "5 immutable fields disabled" test cover every one of them in a single pass.
const activeOrgNotice: ConsentNotice = {
  ...activeNotice,
  noticeId: 'n3',
  key: 'org-wide-notice',
  title: 'Org-wide Notice',
  gateType: ConsentGateTypeENUM.FEATURE,
  featureKey: ConsentFeatureKeyENUM.COMMUNITY_FORUM,
  ackMode: ConsentAckModeENUM.ORG,
  minAckRole: RoleENUM.ADMIN,
};

const archivedNotice: ConsentNotice = {
  ...activeNotice,
  noticeId: 'n4',
  key: 'legacy-notice',
  title: 'Legacy Notice',
  status: ConsentNoticeStatusENUM.ARCHIVED,
};

const notices: ConsentNotice[] = [draftNotice, activeNotice, activeOrgNotice, archivedNotice];

const mockActionMutate = vi.fn();
const mockCreateMutate = vi.fn();
const mockUpdateMutate = vi.fn();

vi.mock('@/api/admin-consent/useAdminConsentNotices', () => ({
  useAdminConsentNotices: () => ({ data: notices, isLoading: false, isError: false }),
  useCreateConsentNotice: () => ({ mutate: mockCreateMutate, isPending: false }),
  useUpdateConsentNotice: () => ({ mutate: mockUpdateMutate, isPending: false }),
  useConsentNoticeAction: () => ({ mutate: mockActionMutate, isPending: false }),
  useConsentNoticeAcks: () => ({ data: { items: [], total: 0 }, isLoading: false, isError: false }),
}));

function withProviders(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

function openRowMenu(rowIndex: number) {
  const menuButtons = screen.getAllByRole('button', { name: /notice actions/i });
  fireEvent.click(menuButtons[rowIndex]!);
}

describe('ConsentNoticesPage', () => {
  it('renders notices from the list hook', () => {
    render(withProviders(<ConsentNoticesPage />));
    expect(screen.getByText('Community Templates Disclaimer')).toBeInTheDocument();
    expect(screen.getByText('Terms of Service')).toBeInTheDocument();
  });

  it('fires useConsentNoticeAction().mutate with { noticeId, action: "publish" } for the DRAFT row', async () => {
    render(withProviders(<ConsentNoticesPage />));
    openRowMenu(0);
    const publishItem = await screen.findByRole('menuitem', { name: /^publish$/i });
    fireEvent.click(publishItem);

    expect(mockActionMutate).toHaveBeenCalledWith(
      expect.objectContaining({ noticeId: 'n1', action: 'publish' }),
      expect.anything(),
    );
  });

  it('shows Publish only for the DRAFT row, not the ACTIVE row', async () => {
    render(withProviders(<ConsentNoticesPage />));

    openRowMenu(0);
    expect(await screen.findByRole('menuitem', { name: /^publish$/i })).toBeInTheDocument();
    // Close the first menu before opening the second (Escape closes Headless UI menus).
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    openRowMenu(1);
    expect(screen.queryByRole('menuitem', { name: /^publish$/i })).not.toBeInTheDocument();
  });

  it('shows Publish-new-version only for the ACTIVE row, not the DRAFT row', async () => {
    render(withProviders(<ConsentNoticesPage />));

    openRowMenu(1);
    expect(await screen.findByRole('menuitem', { name: /publish new version/i })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    openRowMenu(0);
    expect(screen.queryByRole('menuitem', { name: /publish new version/i })).not.toBeInTheDocument();
  });

  // The server allows archiving any non-ARCHIVED notice (and there is no
  // delete endpoint), so Archive must be reachable on a DRAFT row too —
  // otherwise a mistakenly-created draft is stuck forever.
  it('shows Archive for DRAFT and ACTIVE rows, hidden only once a notice is ARCHIVED', async () => {
    render(withProviders(<ConsentNoticesPage />));

    openRowMenu(0); // draftNotice
    expect(await screen.findByRole('menuitem', { name: /^archive$/i })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    openRowMenu(1); // activeNotice
    expect(await screen.findByRole('menuitem', { name: /^archive$/i })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    openRowMenu(3); // archivedNotice
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: /^archive$/i })).not.toBeInTheDocument();
  });

  it('Edit and Acknowledgements actions are present on every row regardless of status', async () => {
    render(withProviders(<ConsentNoticesPage />));
    openRowMenu(0);
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /^edit notice$/i })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /acknowledgements/i })).toBeInTheDocument();
  });

  // Correction to the brief: the server (ConsentNoticeService.IMMUTABLE_AFTER_DRAFT)
  // freezes FIVE fields once a notice leaves DRAFT — gateType, featureKey,
  // ackMode, frequency, AND minAckRole — not just gateType/featureKey. The
  // Edit form must disable all five for a non-DRAFT notice so it never sends a
  // change the server would 400 on.
  it('disables all 5 immutable fields when editing an ACTIVE notice (gateType, featureKey, ackMode, minAckRole, frequency)', async () => {
    render(withProviders(<ConsentNoticesPage />));
    openRowMenu(2); // activeOrgNotice: ACTIVE, gateType FEATURE, ackMode ORG — featureKey + minAckRole both render
    fireEvent.click(await screen.findByRole('menuitem', { name: /^edit notice$/i }));

    expect(await screen.findByLabelText(/gate type/i)).toBeDisabled();
    expect(screen.getByLabelText(/^feature$/i)).toBeDisabled();
    expect(screen.getByLabelText(/acknowledgement mode/i)).toBeDisabled();
    expect(screen.getByLabelText(/minimum signing role/i)).toBeDisabled();
    expect(screen.getByLabelText(/^frequency$/i)).toBeDisabled();

    // Title/body remain editable even on a locked notice.
    expect(screen.getByLabelText(/^title$/i)).not.toBeDisabled();
    expect(screen.getByLabelText(/body \(markdown\)/i)).not.toBeDisabled();
  });

  it('leaves all fields editable when editing a DRAFT notice', async () => {
    render(withProviders(<ConsentNoticesPage />));
    openRowMenu(0); // draftNotice: DRAFT, gateType FEATURE — featureKey renders; ackMode PER_USER — minAckRole does not
    fireEvent.click(await screen.findByRole('menuitem', { name: /^edit notice$/i }));

    expect(await screen.findByLabelText(/gate type/i)).not.toBeDisabled();
    expect(screen.getByLabelText(/^feature$/i)).not.toBeDisabled();
    expect(screen.getByLabelText(/acknowledgement mode/i)).not.toBeDisabled();
    expect(screen.getByLabelText(/^frequency$/i)).not.toBeDisabled();
  });
});
