import { act, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '@/api/client';
import { useAuthStore } from '@/auth/authStore';
import { FormDialog, Input } from '@/components/ui';
import { RefusedBanner } from '@/components/ui/unsaved-work';
import { axiosResponse } from '@/test/axiosResponse';
import { makeAxiosError } from '@/test/makeAxiosError';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AssistConfigPage } from './admin/AssistConfigPage';
import { ConnectorAppsPage } from './admin/ConnectorAppsPage';
import { OrganizationDetailPage } from './admin/OrganizationDetailPage/OrganizationDetailPage';
import { AdminQuoteDetailPage } from './admin/quotes/AdminQuoteDetailPage';
import { ProServiceQuoteSettingsPage } from './admin/settings/ProServiceQuoteSettingsPage';
import { UserDetailPage } from './admin/UserDetailPage/UserDetailPage';
import { SigningSecretBlock } from './FlowsCanvasPage/nodes/SigningSecretBlock';
import { AssistOrgConfigPage } from './settings/AssistOrgConfigPage/AssistOrgConfigPage';
import { BillingPage } from './settings/billing/BillingPage';
import { McpServerDetail } from './settings/McpServersPage/McpServerDetail';
import { MyAssistConfigPage } from './settings/MyAssistConfigPage/MyAssistConfigPage';
import { ProfilePage } from './settings/ProfilePage/ProfilePage';
import { TierPolicyPage } from './settings/TierPolicyPage';

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'o-1', useNavOrgId: () => 'o-1' }));
vi.mock('@redbricksoftware/token-svc-ui', async (original) => ({ ...(await original<object>()), usePublicCatalogLlms: () => ({ data: { items: [] }, isLoading: false }) }));

const at = '2026-12-22T10:00:00.000Z';
const TYPED = 'typed-by-me';
const KEPT = /What is on the screen stays.*nothing on this page can be saved/;
const ownKey = { provider: 'ANTHROPIC', modelId: 'm', hasApiKey: false, baseUrl: null, updatedAt: null, mode: 'ORG_KEY', autonomyMaxSelfDrivenRuns: null, autonomyMaxLoopWallClockMs: null };
const slack = { vendor: 'slack', clientId: null, redirectUri: null, hasClientSecret: false, hasSigningSecret: false, enabled: true, updatedAt: at, updatedByUserId: null };
const policy = { billingMode: 'PREPAID', billingPeriod: 'MONTHLY', allotmentCredits: '1', overageCapCredits: null, rolloverPercent: 0, negotiatedOverageRateMicroCents: null, thresholdPercents: [80], dailyWarningCredits: null, dailyCutoffCredits: null, weeklyWarningCredits: null, weeklyCutoffCredits: null, termsEffectiveAt: null };
const bodies: Record<string, unknown> = {
  '/organizations/o-1/mcp-servers/i-1': { mcpServerId: 'i-1', name: 'Payroll', description: null, slug: 's', mode: 'SELECTED', isEnabled: true, syncTimeoutMs: 1000, toolCount: 0, tools: [], canonicalUrl: 'https://mcp.example/s' },
  '/organizations/o-1/mcp-servers/i-1/eligible-flows': [{ flowId: 'f-1', flowName: 'Payroll', eligible: true, reason: null, assignment: { kind: 'INCLUDE', toolName: null, toolDescription: null, enabled: true } }],
  '/organizations/o-1/token-svc/billing/subscription': { planKey: 'PRO', status: 'ACTIVE' },
  '/organizations/o-1/token-svc/credit/policy': policy,
  '/organizations/o-1/token-svc/billing/invoices': { items: [], nextCursor: null },
  '/organizations/o-1/tier-policy': { providerAllowlist: [], modelDisclosure: false, updatedAt: null },
  '/organizations/o-1/tiers/published': { items: [], nextCursor: null },
  '/organizations/o-1/assist-config': ownKey,
  '/organizations/o-1/assist-config/me': ownKey,
  '/admin/assist-config': ownKey,
  '/admin/connector-apps': [slack],
  '/admin/connector-apps/slack': slack, // the answer when it is saved
  '/admin/pro-service-quotes/i-1': { id: 'i-1', headlineSummary: 'Payroll', status: 'OPEN', organizationId: 'o-1', submittedAt: at, estimatedMinutesLow: 1, estimatedMinutesHigh: 2, flowSnapshot: null, adminNotes: null },
  '/admin/pro-service-quote-settings': { defaultRateLowPerHour: null, defaultRateHighPerHour: null, webhookUrl: null, hasWebhookSecret: false },
  '/admin/users/u-1': { userId: 'u-1', name: 'Payroll', emailOrUserName: 'p@example.com', isAccountActive: true, createdAt: at, memberships: [], platformRole: null },
  '/organizations/o-1': { organizationId: 'o-1', name: 'Payroll', slug: 'p', isActive: true, createdAt: at, updatedAt: at, flowFailureContacts: [] },
  '/auth/profile': { user: { userId: 'me', name: 'Payroll', emailOrUserName: 'p@example.com', preferredTheme: 'light' } },
  '/organizations/o-1/flows/f-1/triggers': [{ triggerId: 't-1', vertexId: 'v-1', config: { secretProvenance: 'VENDOR_MINTED' } }],
};

let failing: number | undefined;
afterEach(() => vi.restoreAllMocks());
beforeEach(() => {
  failing = undefined;
  vi.spyOn(client, 'get').mockImplementation((url) => (failing ? Promise.reject(makeAxiosError(failing)) : Promise.resolve(axiosResponse(bodies[url] ?? []))));
  useAuthStore.setState({ hasPermission: () => true });
});

function show(page: ReactElement, tab = '') {
  return renderWithProviders(
    <>
      <RefusedBanner />
      <Routes><Route path="/x/:orgId/:id/:userId" element={page} /></Routes>
    </>,
    { initialEntries: [`/x/o-1/i-1/u-1${tab}`] },
  );
}

const typeInto = (label: string | RegExp, text = TYPED) => async (user: UserEvent) => {
  const input = await screen.findByLabelText<HTMLInputElement>(label, { selector: 'input, textarea' });
  await user.clear(input);
  await user.type(input, text);
  return () => expect(screen.getByLabelText(label, { selector: 'input, textarea' })).toHaveValue(text);
};
const switchOn = (label: string | RegExp) => async (user: UserEvent) => {
  await user.click(await screen.findByRole('switch', { name: label }));
  return () => expect(screen.getByRole('switch', { name: label })).toBeChecked();
};
const typeKey = async (user: UserEvent) => {
  await user.type(await screen.findByTestId('apikey-input'), TYPED);
  return () => expect(screen.getByTestId('apikey-input')).toHaveValue(TYPED);
};

// The canvas has its own test, in FlowsCanvasPage.test.tsx; so has the template editor.
describe.each<[string, ReactElement, string, (user: UserEvent) => Promise<() => void>, string | RegExp]>([
  ['the settings of an MCP server', <McpServerDetail />, '?tab=settings', typeInto('Name'), 'Save'],
  ['the tools of an MCP server', <McpServerDetail />, '?tab=flows', typeInto('Tool description override'), 'Save'],
  ['the tier policy', <TierPolicyPage />, '', switchOn(/disclos|model/i), /save/i],
  ['the caps of an organization', <BillingPage />, '', async (user) => {
    await user.type(await waitFor(() => { const el = document.getElementById('daily-warning-credits'); if (!el) throw new Error('not yet'); return el; }), '123');
    await user.type(document.getElementById('daily-cutoff-credits')!, '456');
    return () => expect(document.getElementById('daily-warning-credits')).toHaveValue(123);
  }, 'Save'],
  ['the profile', <ProfilePage />, '', typeInto('Name'), /save/i],
  ["one's own Assist key", <MyAssistConfigPage />, '', typeKey, /save/i],
  ['the Assist key of an organization', <AssistOrgConfigPage />, '', typeKey, /save/i],
  ['the Assist key of the platform', <AssistConfigPage />, '', typeKey, /save/i],
  ['the app of a connector', <ConnectorAppsPage />, '', typeInto('Client secret'), /save/i],
  ['the notes about a quote', <AdminQuoteDetailPage />, '', typeInto('Admin notes'), /save/i],
  ['the settings of the quotes', <ProServiceQuoteSettingsPage />, '', typeInto(/webhook secret/i), /save/i],
  ['a user', <UserDetailPage />, '', typeInto('Name'), /save/i],
  ['the settings of an organization', <OrganizationDetailPage />, '', typeInto('Name'), /save/i],
])('%s with unsaved changes (web-924-05)', (_name, page, tab, edit, save) => {
  it.each([403, 404])('stays after a %i, cannot be saved, and can be again afterwards', async (status) => {
    const user = userEvent.setup();
    const { queryClient } = show(page, tab);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0)); // a form may be there before what it is about
    const isStillThere = await edit(user);
    const saveButton = () => screen.getAllByRole('button', { name: save }).at(save === 'Save' ? -1 : 0)!;

    failing = status;
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    isStillThere();
    expect(saveButton()).toBeDisabled();
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state))).not.toContain(TYPED);

    failing = undefined;
    await user.click(screen.getAllByRole('button', { name: 'Retry' })[0]!);
    await waitFor(() => expect(screen.queryByText(KEPT)).not.toBeInTheDocument());
    isStillThere();
    expect(saveButton()).toBeEnabled();
  });

  it('does not stay after a refusal that comes with the save: what is saved is no longer unsaved', async () => {
    const user = userEvent.setup();
    for (const method of ['patch', 'put'] as const) {
      vi.spyOn(client, method).mockImplementation((url, body) => Promise.resolve(axiosResponse({ ...(bodies[url] as object | undefined), ...(body as object) })));
    }
    const { queryClient } = show(page, tab);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await edit(user);
    failing = 403;
    await user.click(screen.getAllByRole('button', { name: save }).at(save === 'Save' ? -1 : 0)!);
    await act(() => queryClient.refetchQueries());
    await waitFor(() => expect(screen.queryByText(KEPT)).not.toBeInTheDocument(), { timeout: 4000 });
    expect(queryClient.getQueryCache().getAll().filter((q) => q.state.error && q.state.data !== undefined)).toEqual([]);
  });
});

describe('unsaved work after a refusal (web-924-05)', () => {
  it('goes with the page when it is given up, as without it', async () => {
    const user = userEvent.setup();
    const { queryClient } = show(<UserDetailPage />);
    await typeInto('Name')(user);
    failing = 403;
    await act(() => queryClient.refetchQueries());
    await screen.findByText(KEPT);
    await typeInto('Name', 'Payroll')(user);
    expect(await screen.findByText(/You may not see this/)).toBeInTheDocument();
    expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    expect(queryClient.getQueryData(['admin', 'users', 'u-1'])).toBeUndefined();
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain('Payroll');
  });

  it('does not make the data come back after an outage that follows the refusal', async () => {
    const user = userEvent.setup();
    const { queryClient } = show(<UserDetailPage />);
    await typeInto('Name')(user);
    for (failing of [403, 500]) await act(() => queryClient.refetchQueries());
    expect(screen.getByText(KEPT)).toBeInTheDocument();
    await typeInto('Name', 'Payroll')(user);
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument());
  });

  it('keeps a secret that a person was entering for a trigger, and nowhere else', async () => {
    const user = userEvent.setup();
    const { queryClient } = show(<SigningSecretBlock orgId="o-1" flowId="f-1" vertexId="v-1" componentId="stripe.events" />);
    const isStillThere = await typeInto('Signing secret')(user);
    failing = 403;
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    isStillThere();
    expect(JSON.stringify([queryClient.getQueryCache().getAll().map((q) => q.state), localStorage, sessionStorage])).not.toContain(TYPED);
  });

  it('is kept in every dialog with a form, which says it itself', async () => {
    function Page() {
      return <FormDialog open onClose={() => {}} title="Form" footer={null}><Input aria-label="Reason" /></FormDialog>;
    }
    const { queryClient } = renderWithProviders(<UserDetailPageWith><Page /></UserDetailPageWith>, { initialEntries: ['/x/u-1'] });
    await userEvent.type(await screen.findByLabelText('Reason'), TYPED);
    failing = 403;
    await act(() => queryClient.refetchQueries());
    expect(await screen.findByRole('dialog')).toHaveTextContent(KEPT);
    expect(screen.getByLabelText('Reason')).toHaveValue(TYPED);
    expect(screen.getAllByText('Payroll', { ignore: 'input' }).length).toBeGreaterThan(0);
  });
});

function UserDetailPageWith({ children }: { children: ReactElement }) {
  return <Routes><Route path="/x/:userId" element={<><UserDetailPage />{children}</>} /></Routes>;
}
