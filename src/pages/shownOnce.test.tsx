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
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import i18n from '@/i18n';
import { dropAllAfterRefusal, holdWhileRunning } from '@/lib/unsavedWork';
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
let router: ReturnType<typeof createMemoryRouter>;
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
  router = createMemoryRouter([{ path: '/before' }, { path: '/x/:orgId/:id', element: <><RefusedBanner />{page}</> }], { initialEntries: ['/before', `/x/o-1/i-1${tab}`] });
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
  ['the registration token of a new agent', <AgentsPage />, '', async (user) => {
    await click(user, /regenerate/i);
  }, () => { bodies[`${PATH}/agents`] = [{ ...(bodies[`${PATH}/agents`] as object[])[0], status: 'PENDING_REGISTRATION', connected: false }]; }],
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

  it("is not lost with the browser's Back before a question is answered", async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    prepare?.();
    show(page, tab);
    await act_(userEvent.setup());
    await screen.findAllByText(new RegExp(TOKEN));
    await act(() => router.navigate(-1));
    expect(confirm).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/if you leave now/i));
    expect(screen.getAllByText(new RegExp(TOKEN)).length).toBeGreaterThan(0);
    confirm.mockReturnValue(true);
    await act(() => router.navigate(-1));
    await waitFor(() => expect(router.state.location.pathname).toBe('/before'));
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

  describe('and a change that was saved', () => {
    function Form({ sent = (text: string) => ({ reason: text }) as unknown }) {
      const { data } = useQuery({ queryKey: ['any'], queryFn: async () => (await client.get<{ name: string }>('/any')).data });
      const [text, setText] = useState('');
      const save = useMutation({ mutationFn: async (body: unknown) => client.post('/x', body) });
      if (!data) return <ErrorState title={REFUSED} />;
      return <><p>{data.name}</p><Input aria-label="Reason" value={text} onChange={(e) => setText(e.target.value)} /><button onClick={() => save.mutate(sent(text))}>Save</button></>;
    }
    const typeAndSave = async (user: UserEvent, form: ReactElement, text: string) => {
      show(form);
      await user.type(await screen.findByLabelText('Reason'), text);
      await user.click(screen.getByRole('button', { name: 'Save' }));
    };

    it.each<[string, string, (text: string) => unknown]>([
      ['as it is', 'new', (text) => ({ reason: text })],
      ['deep in it, without the spaces', ' new ', (text) => ({ a: [{ reason: text.trim() }] })],
      ['as a number', '12', (text) => ({ seconds: Number(text) })],
      ['as JSON', '{{"a": [[1, 2]}', (text) => ({ data: { b: JSON.parse(text) as unknown } })],
    ])('is not unsaved any more, sent %s', async (_how, text, sent) => {
      await typeAndSave(userEvent.setup(), <Form sent={sent} />, text);
      await refuse(403);
      expect(await screen.findByText(REFUSED, {}, { timeout: 4000 })).toBeInTheDocument();
    });

    it('counts no text that was typed while it was being saved', async () => {
      const user = userEvent.setup();
      let answer!: () => void;
      sending = new Promise((resolve) => { answer = resolve; });
      await typeAndSave(user, <Form />, 'new');
      await user.type(screen.getByLabelText('Reason'), 'er');
      await act(async () => answer());
      await refuse(403);
      await new Promise((resolve) => setTimeout(resolve, 2200));
      expect(screen.getByLabelText('Reason')).toHaveValue('newer');
      expect(screen.getByText(KEPT)).toBeInTheDocument();
    });

    it('is not held by what the page writes into the field then, but by what is typed after that', async () => {
      const user = userEvent.setup();
      function Rate() {
        const { data } = useQuery({ queryKey: ['any'], queryFn: async () => (await client.get<{ name: string }>('/any')).data });
        const [text, setText] = useState('');
        const save = useMutation({ mutationFn: async (rate: string) => client.post('/x', { rate }), onSuccess: () => setText((rate) => `${rate}.00`) });
        if (!data) return <ErrorState title={REFUSED} />;
        return <><p>{data.name}</p><Input aria-label="Reason" value={text} onChange={(e) => setText(e.target.value)} /><button onClick={() => save.mutate(text)}>Save</button></>;
      }
      await typeAndSave(user, <Rate />, '61');
      await waitFor(() => expect(screen.getByLabelText('Reason')).toHaveValue('61.00'));
      await user.type(screen.getByLabelText('Reason'), '5');
      await refuse(403);
      await new Promise((resolve) => setTimeout(resolve, 2200));
      expect(screen.getByLabelText('Reason')).toHaveValue('61.005');
      await user.type(screen.getByLabelText('Reason'), '{Backspace}');
      expect(await screen.findByText(REFUSED, {}, { timeout: 4000 })).toBeInTheDocument();
    }, 15_000);

    it('counts text that the page puts into another form when the field is left', async () => {
      function Trimmed() {
        const { data } = useQuery({ queryKey: ['any'], queryFn: async () => (await client.get<{ name: string }>('/any')).data });
        const [text, setText] = useState('');
        return data ? <><p>{data.name}</p><Input aria-label="Reason" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => setText(text.trim())} /></> : <ErrorState title={REFUSED} />;
      }
      show(<Trimmed />);
      await userEvent.type(await screen.findByLabelText('Reason'), 'new ');
      await userEvent.tab();
      await refuse(403);
      await new Promise((resolve) => setTimeout(resolve, 2200));
      expect(screen.getByLabelText('Reason')).toHaveValue('new');
    });

    it('counts no text that something else on the page did not send', async () => {
      await typeAndSave(userEvent.setup(), <Form sent={() => ({ other: 'x' })} />, 'new');
      await refuse(403);
      await new Promise((resolve) => setTimeout(resolve, 2200));
      expect(screen.getByLabelText('Reason')).toHaveValue('new');
    });
  });

  it('is not held by the language, which is saved at once', async () => {
    show(<><LanguageSwitcher compact /><AnyPage /></>);
    await screen.findByText('Payroll');
    const language = screen.getByRole('combobox', { name: 'Language' });
    fireEvent.focusIn(language);
    await userEvent.selectOptions(language, 'fr');
    await refuse(403);
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    await act(() => i18n.changeLanguage('en'));
  });

  it('leaves nothing that is no longer on the screen, although something else holds', async () => {
    function Page() {
      const [open, setOpen] = useState(true);
      return <><Input aria-label="Note" />{open && <AnyPage />}<button onClick={() => setOpen(false)}>Leave</button></>;
    }
    show(<Page />);
    await screen.findByText('Payroll');
    await userEvent.type(screen.getByLabelText('Note'), 'x');
    await refuse(403);
    expect(queryClient.getQueryData(['any'])).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(queryClient.getQueryData(['any'])).toBeUndefined(), { timeout: 4000 });
  });

  it('leaves nothing for another organization or another person, whatever holds it', async () => {
    show(<AnyPage />);
    await userEvent.type(await screen.findByLabelText('Reason'), 'er');
    await refuse(403);
    expect(screen.getByText('Payroll')).toBeInTheDocument();
    act(dropAllAfterRefusal);
    expect(await screen.findByText(REFUSED)).toBeInTheDocument();
    expect(queryClient.getQueryData(['any'])).toBeUndefined();
  });
});
