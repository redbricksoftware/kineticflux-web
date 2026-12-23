import { useQuery, MutationCache, QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import { newQueryCache } from '@/api/queryClient';
import { useAuthStore } from '@/auth/authStore';
import { ErrorState, Input } from '@/components/ui';
import { RefusedBanner } from '@/components/ui/unsaved-work';
import { holdWhileRunning } from '@/lib/unsavedWork';
import { defaultVaultView } from '@/mocks/fixtures/vault';
import { axiosResponse } from '@/test/axiosResponse';
import { makeAxiosError } from '@/test/makeAxiosError';
import { OrganizationDetailPage } from './admin/OrganizationDetailPage/OrganizationDetailPage';
import { AgentsPage } from './settings/AgentsPage/AgentsPage';
import { McpServerDetail } from './settings/McpServersPage/McpServerDetail';
import { VaultSettingsPage } from './settings/VaultSettingsPage/VaultSettingsPage';

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'o-1', useNavOrgId: () => 'o-1' }));

const at = '2026-12-22T10:00:00.000Z';
const TOKEN = 'TOKEN-shown-once-abcdefghijklmnopqrstuvwxyz01';
const KEPT = /What is on the screen stays until you are done with it/;
const PATH = '/organizations/o-1';
const active = { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', recoveryThreshold: 2, recoveryTotalShares: 3 };
let bodies: Record<string, unknown>;
const answers: Record<string, unknown> = {
  '/vault/initialize': { orgVaultId: 'v', status: 'ACTIVE', kekVersion: 1, generatedToken: TOKEN },
  '/vault/recover': { orgVaultId: 'v', status: 'ACTIVE', kekVersion: 1, generatedToken: TOKEN },
  '/vault/rotate/preview': { orgVaultId: 'v', organizationId: 'o-1', pendingKekVersion: 2, newToken: TOKEN, generatedToken: true, newShares: [], warning: '' },
  '/rotate-session-token': { sessionToken: TOKEN },
  '/regenerate-registration-token': { agentId: 'a-1', registrationToken: TOKEN, registrationTokenExpiresAt: at, cliCommand: `runner register ${TOKEN}` },
  '/clients': { clientId: 'c-1', clientName: 'mine', clientSecret: TOKEN },
};

let failing: number | undefined;
let sending: Promise<void> | undefined;
let queryClient: QueryClient;
beforeEach(() => {
  failing = undefined;
  sending = undefined;
  bodies = {
    [`${PATH}/vault/status`]: active,
    [PATH]: { organizationId: 'o-1', name: 'Payroll', slug: 'p', isActive: true, createdAt: at, updatedAt: at, flowFailureContacts: [] },
    [`${PATH}/agents`]: [{ agentId: 'a-1', organizationId: 'o-1', name: 'Plant', status: 'ACTIVE', connected: true, runsMaxConcurrent: 1, createdDate: at, updatedDate: at }],
    [`${PATH}/mcp-servers/i-1`]: { mcpServerId: 'i-1', name: 'Payroll', description: null, slug: 's', mode: 'SELECTED', isEnabled: true, syncTimeoutMs: 1000, toolCount: 0, tools: [], canonicalUrl: 'https://mcp.example/s' },
  };
  vi.spyOn(client, 'get').mockImplementation((url) => (failing ? Promise.reject(makeAxiosError(failing)) : Promise.resolve(axiosResponse(bodies[url] ?? []))));
  vi.spyOn(client, 'post').mockImplementation(async (url) => {
    await sending;
    return axiosResponse(answers[Object.keys(answers).find((end) => url.endsWith(end)) ?? ''] ?? {});
  });
  useAuthStore.setState({ hasPermission: () => true });
});
afterEach(() => vi.restoreAllMocks());

function show(page: ReactElement, tab = '') {
  queryClient = new QueryClient({ queryCache: newQueryCache(), mutationCache: new MutationCache(holdWhileRunning), defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/x/:orgId/:id', element: <><RefusedBanner />{page}</> }], { initialEntries: [`/x/o-1/i-1${tab}`] });
  render(<QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider>);
}
const refuse = (status: number) => {
  failing = status;
  return act(() => queryClient.refetchQueries());
};
const click = async (user: UserEvent, name: string | RegExp) => user.click((await screen.findAllByRole('button', { name })).at(-1)!); // that of the dialog, not of the page

const init = async (user: UserEvent) => {
  await click(user, /^initialize$/i);
  await click(user, /continue/i);
  await click(user, /continue/i);
  await click(user, /^initialize$/i);
};
const recover = async (user: UserEvent) => {
  await click(user, /recover with shares/i);
  await click(user, /continue/i);
  for (const [i, field] of screen.getAllByRole('textbox').slice(0, 2).entries()) await user.type(field, `SHARE-${i}`);
  await click(user, /continue/i);
  await click(user, /^recover$/i);
};
const rotate = async (user: UserEvent) => {
  await click(user, /^rotate$/i);
  await click(user, /continue/i);
  await user.type(await screen.findByLabelText(/current organization vault token/i), 'a'.repeat(40));
  await click(user, /continue/i);
  await click(user, /^rotate$/i);
};
const uninitialized = () => { bodies[`${PATH}/vault/status`] = defaultVaultView(); };

const KINDS: [string, ReactElement, string, (user: UserEvent) => Promise<void>, (() => void)?][] = [
  ['the token of a new vault', <VaultSettingsPage />, '', init, uninitialized],
  ['the token of a recovered vault', <VaultSettingsPage />, '', recover],
  ['the token of a rotated vault', <VaultSettingsPage />, '', rotate],
  ["the token of a vault that is recovered in the admin's page", <OrganizationDetailPage />, '?tab=vault', recover],
  ['the session token of an agent', <AgentsPage />, '', async (user) => {
    await click(user, /rotate/i);
    await click(user, /rotate/i);
  }],
  ['the secret of an MCP client', <McpServerDetail />, '?tab=clients', async (user) => {
    await user.type(await screen.findByLabelText('Client name'), 'mine');
    await click(user, /create|mint/i);
  }],
];

describe.each(KINDS)('%s, which is shown once (web-924-05)', (_name, page, tab, act_, prepare) => {
  it.each([403, 404])('stays after a %i, with the reason in the same dialog', async (status) => {
    prepare?.();
    show(page, tab);
    await act_(userEvent.setup());
    await screen.findAllByText(new RegExp(TOKEN));
    await refuse(status);
    expect(screen.getAllByText(new RegExp(TOKEN)).length).toBeGreaterThan(0);
    expect(screen.getByRole('dialog')).toHaveTextContent(KEPT);
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state))).not.toContain(TOKEN);
  });

  it('is shown although the refusal comes before it does', async () => {
    let answer!: () => void;
    sending = new Promise((resolve) => { answer = resolve; });
    prepare?.();
    show(page, tab);
    await act_(userEvent.setup());
    await refuse(404);
    await act(async () => answer());
    expect((await screen.findAllByText(new RegExp(TOKEN))).length).toBeGreaterThan(0);
  });
});

describe('a page that knows nothing of all this (web-924-05)', () => {
  const REFUSED = 'You may not see this.';
  function AnyPage({ filter = false, once = false }) {
    const { data } = useQuery({ queryKey: ['any'], queryFn: async () => (await client.get<{ name: string }>('/any')).data });
    const [secret, setSecret] = useState('');
    const send = useMutation({ mutationFn: async () => (await client.post<{ sessionToken: string }>('/rotate-session-token')).data, onSuccess: (sent) => setSecret(sent.sessionToken) });
    if (!data) return <ErrorState title={REFUSED} />;
    const field = <Input aria-label="Reason" defaultValue="old" />;
    return <><p>{data.name}</p>{filter ? <div role="search">{field}</div> : field}{once && <button onClick={() => send.mutate()}>Send</button>}{secret}</>;
  }
  beforeEach(() => { bodies['/any'] = { name: 'Payroll' }; });

  it.each(['in', 'left'])('keeps what was typed in a field that the person is %s, and goes when it is taken back', async (where) => {
    show(<AnyPage />);
    const user = userEvent.setup();
    const field = await screen.findByLabelText('Reason');
    await user.type(field, 'er');
    if (where === 'left') fireEvent.blur(field);
    await refuse(403);
    expect(screen.getByLabelText('Reason')).toHaveValue('older');
    expect(screen.getByText(KEPT)).toBeInTheDocument();
    await user.type(field, '{Backspace}{Backspace}');
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(screen.queryByText(KEPT)).not.toBeInTheDocument();
    expect(queryClient.getQueryData(['any'])).toBeUndefined();
  });

  it('keeps nothing for a filter, or for a field in which nothing was changed', async () => {
    show(<><AnyPage filter /></>);
    await userEvent.type(await screen.findByLabelText('Reason'), 'er');
    await refuse(403);
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
  });

  it('is not taken away under a request that changes something, and not for ever', async () => {
    let answer!: () => void;
    sending = new Promise((resolve) => { answer = resolve; });
    show(<AnyPage once />);
    await userEvent.click(await screen.findByRole('button', { name: 'Send' }));
    await refuse(403);
    expect(screen.getByText(KEPT)).toBeInTheDocument();
    await act(async () => answer());
    expect(await screen.findByText(new RegExp(TOKEN))).toBeInTheDocument();
    expect(await screen.findByText(REFUSED, {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('goes when the field is gone from the page', async () => {
    function Page() {
      const [open, setOpen] = useState(true);
      return <>{open && <Input aria-label="Note" />}<button onClick={() => setOpen(false)}>Close</button><AnyPage /></>;
    }
    show(<Page />);
    await screen.findByText('Payroll');
    await userEvent.type(screen.getByLabelText('Note'), 'x');
    await refuse(404);
    expect(screen.getByText(KEPT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('Payroll')).not.toBeInTheDocument(), { timeout: 4000 });
  });
});
