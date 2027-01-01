import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import { useEndImpersonation } from '@/api/platform/useEndImpersonation';
import { IMPERSONATION_CURRENT_KEY, useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { useStartImpersonation } from '@/api/platform/useStartImpersonation';
import { packagePagesQueryClient, queryClient } from '@/api/queryClient';
import { Providers } from '@/app/providers';
import { UserMenu } from '@/components/shell/UserMenu';
import { server } from '@/mocks/server';
import { LoginPage } from '@/pages/LoginPage/LoginPage';
import { fakeLocks } from '@/test/fakeLocks';
import { MUTE_KEY } from '@/stores/errorConsoleStore';
import { useAuthStore, type AuthUser } from './authStore';
import { RequireAuth } from './guards/RequireAuth';
import { loadPage } from './loadPage';
import { listenToOtherTabs } from './sessionChannel';

// jsdom cannot load a page. What the page shows until then is tested here.
vi.mock('./loadPage', async (importOriginal) => ({ ...(await importOriginal<object>()), loadPage: vi.fn() }));

const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Whoever signed in later comes later here. */
const SIGNED_IN_AT: Record<string, number> = { anna: 1000.1, ben: 1000.2, carl: 1000.3 };
const token = (sub: string, expiresIn = 3600, claims: object = { auth_time: SIGNED_IN_AT[sub] }) =>
  `${enc({ alg: 'HS256' })}.${enc({
    sub, username: `${sub}@acme.com`, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + expiresIn, ...claims,
    userPermissions: [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }],
  })}.${enc('sig')}`;
const user = (userId: string): AuthUser =>
  ({ userId, emailOrUserName: `${userId}@acme.com`, name: userId, preferredLanguage: 'en', preferredTheme: 'light', mustChangePassword: false });
const session = (userId: string) => HttpResponse.json({ accessToken: token(userId), user: user(userId) });

/** What was on the screen after each render: whose session, and whose data. */
const drawn: string[] = [];
const unmounted = vi.fn();
function Page() {
  const me = useAuthStore((s) => s.user?.name);
  const { data } = useQuery({ queryKey: ['whoami'], queryFn: () => new Promise<string>(() => {}) });
  useEffect(() => () => unmounted(), []);
  useEffect(() => {
    const keep = (e: BeforeUnloadEvent) => e.preventDefault(); // as useUnsavedChangesGuard does
    window.addEventListener('beforeunload', keep);
    return () => window.removeEventListener('beforeunload', keep);
  }, []);
  drawn.push(`${me} sees ${data}`);
  return <p>{`${me} sees ${data}`}</p>;
}
const inApp = (extra: React.ReactNode = <UserMenu />) =>
  render(
    <Providers>
      <MemoryRouter initialEntries={['/flows?tab=1']}>
        <Routes>
          <Route path="/flows" element={<RequireAuth><Page />{extra}</RequireAuth>} />
          <Route path="/login" element={<p>login page</p>} />
        </Routes>
      </MemoryRouter>
    </Providers>,
  );

function expectSessionOver(to: string) {
  expect(loadPage).toHaveBeenCalledTimes(1);
  expect(loadPage).toHaveBeenCalledWith(to);
  expect(document.body.textContent).toBe('');
  expect(unmounted).toHaveBeenCalled(); // so its streams and prompts are gone too
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  expect(new Set(drawn)).toEqual(new Set(['anna sees data of anna']));
  expect(useAuthStore.getState()).toMatchObject({ user: null, accessToken: null, userPermissions: [], isAuthenticated: false });
}
/** Long enough for anything that wrongly goes on. */
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 50)));

describe('a session that ends takes everything on the page with it', () => {
  let otherTab: BroadcastChannel;
  let heard: unknown[];
  let stopListening: () => void;

  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', window.location.origin); // the packages want an absolute address
    vi.mocked(loadPage).mockClear();
    unmounted.mockClear();
    drawn.length = 0;
    sessionStorage.clear();
    queryClient.clear();
    queryClient.setQueryData(['whoami'], 'data of anna');
    useAuthStore.getState().reset();
    useAuthStore.getState().applySession(token('anna'), user('anna'));
    stopListening = listenToOtherTabs();
    heard = [];
    otherTab = new BroadcastChannel('kf-session');
    otherTab.onmessage = (e) => heard.push(e.data);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    otherTab.close();
    stopListening();
  });

  it('on sign-out, and tells the other tabs', async () => {
    sessionStorage.setItem(MUTE_KEY, '["canvas.save"]');
    sessionStorage.setItem('kf_org_name:org-1', 'Acme');
    sessionStorage.setItem('kf_test_run_input:flow-1:hook', '{"customer":"Ada"}');
    inApp();
    await userEvent.click(screen.getByRole('button', { name: /user menu/i }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /log out/i }));
    await settle();
    expectSessionOver('/login');
    expect(sessionStorage.getItem(MUTE_KEY)).toBeNull();
    expect(sessionStorage.getItem('kf_org_name:org-1')).toBeNull();
    expect(sessionStorage.getItem('kf_test_run_input:flow-1:hook')).toBeNull();
    expect(heard).toEqual([{ type: 'signed-out' }]);
  });

  it.each([401, 403])('when a request finds the session expired (%i)', async (status) => {
    server.use(
      http.get('/thing', () => new HttpResponse(null, { status: 401 })),
      http.post('/auth/refresh_token', () => new HttpResponse(null, { status })),
    );
    window.history.replaceState(null, '', '/flows?tab=1');
    inApp();
    await expect(act(() => client.get('/thing'))).rejects.toBeDefined();
    expectSessionOver('/login?redirect=%2Fflows%3Ftab%3D1');
    window.history.replaceState(null, '', '/');
  });

  it('when the refresh before expiry finds it expired', async () => {
    server.use(http.post('/auth/refresh_token', () => new HttpResponse(null, { status: 401 })));
    window.history.replaceState(null, '', '/flows?tab=1');
    inApp();
    act(() => useAuthStore.setState({ accessToken: token('anna', 30) })); // within the minute before expiry
    await waitFor(() => expect(loadPage).toHaveBeenCalled());
    expectSessionOver('/login?redirect=%2Fflows%3Ftab%3D1');
    window.history.replaceState(null, '', '/');
  });

  it('when somebody else signs in without signing out first, and tells the other tabs', async () => {
    server.use(http.post('/auth/login', () => session('ben')));
    render(
      <Providers>
        <MemoryRouter initialEntries={['/login?redirect=%2Flogs']}>
          <Routes>
            <Route path="/login" element={<><Page /><LoginPage /></>} />
            <Route path="*" element={<Page />} />
          </Routes>
        </MemoryRouter>
      </Providers>,
    );
    await userEvent.type(screen.getByLabelText(/email or username/i), 'ben@acme.com');
    await userEvent.type(screen.getByLabelText(/^password/i), 'password');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await settle();
    expectSessionOver('/logs');
    expect(heard).toEqual([{ type: 'signed-in', userId: 'ben', startedAt: SIGNED_IN_AT.ben }]);
  });

  it('when a refresh answers for somebody else, whose session the waiting requests must not use', async () => {
    let calls = 0;
    server.use(
      http.post('/thing', () => (calls++, new HttpResponse(null, { status: 401 }))),
      http.post('/auth/refresh_token', () => session('ben')),
    );
    inApp();
    const done = vi.fn();
    void client.post('/thing').then(done, done);
    await waitFor(() => expect(loadPage).toHaveBeenCalled());
    await settle();
    expectSessionOver('/home');
    expect(calls).toBe(1);
    expect(done).not.toHaveBeenCalled();
  });

  it('when the token that another tab hands over is of somebody else', () => {
    inApp();
    act(() => useAuthStore.getState().applyBroadcastAccessToken(token('ben')));
    expectSessionOver('/home');
  });

  it.each([
    [{ type: 'signed-out' }, '/login'],
    [{ type: 'signed-in', userId: 'ben' }, '/home'],
    [{ type: 'impersonation-changed' }, '/home'],
  ])('when another tab says %o', async (message, to) => {
    inApp();
    otherTab.postMessage(message);
    await waitFor(() => expect(loadPage).toHaveBeenCalled());
    await settle();
    expectSessionOver(to);
    expect(heard).toEqual([]); // no echo, which would go round between the tabs
  });

  it.each([
    ['starts', useStartImpersonation, '/platform/impersonate'],
    ['ends', useEndImpersonation, '/platform/impersonate/end'],
  ] as const)('when impersonation %s, and tells the other tabs', async (_when, useAction, path) => {
    server.use(http.post(path, () => HttpResponse.json({})));
    function Act() {
      const action = useAction() as { mutate: (v?: unknown) => void };
      return <button onClick={() => action.mutate({})}>go</button>;
    }
    inApp(<Act />);
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    await waitFor(() => expect(loadPage).toHaveBeenCalled());
    await settle();
    expectSessionOver('/home');
    expect(heard).toEqual([{ type: 'impersonation-changed' }]);
  });

  it.each([
    ['ran out, or ended on another device', { session: { id: 'i-1' } }, null],
    ['started on another device', null, { session: { id: 'i-1' } }],
    ['is now of another person', { session: { id: 'i-1' } }, { session: { id: 'i-2' } }],
  ])('when impersonation %s, which only the next poll tells', async (_what, before, after) => {
    let current = before;
    // As svc sends it: for "none" an empty body, not the JSON null.
    server.use(http.get('/platform/impersonate/current', () => (current ? HttpResponse.json(current) : new HttpResponse(null))));
    function Shell() {
      useImpersonationCurrent();
      return null;
    }
    inApp(<Shell />);
    await waitFor(() => expect(queryClient.getQueryData(IMPERSONATION_CURRENT_KEY)).toEqual(before));
    await act(() => queryClient.refetchQueries({ queryKey: IMPERSONATION_CURRENT_KEY }));
    expect(queryClient.getQueryState(IMPERSONATION_CURRENT_KEY)).toMatchObject({ data: before, error: null });
    expect(loadPage).not.toHaveBeenCalled();
    current = after;
    void queryClient.refetchQueries({ queryKey: IMPERSONATION_CURRENT_KEY });
    await waitFor(() => expect(loadPage).toHaveBeenCalled());
    expectSessionOver('/home');
  });

  it('for good: a refresh that was on its way does not sign the person in again', async () => {
    let answer!: () => void;
    server.use(http.post('/auth/refresh_token', () => new Promise((r) => (answer = () => r(session('anna'))))));
    inApp();
    void useAuthStore.getState().refreshAccessToken();
    await waitFor(() => expect(answer).toBeDefined());
    await act(() => useAuthStore.getState().logout());
    answer();
    await settle();
    expectSessionOver('/login');
    const again = vi.fn(() => session('anna'));
    server.use(http.post('/auth/refresh_token', again));
    void useAuthStore.getState().refreshAccessToken();
    await settle();
    expect(again).not.toHaveBeenCalled();
  });

  it('for good: nothing on the left page starts another refresh, which would use up the cookie of the next one', async () => {
    const refresh = vi.fn(() => session('anna'));
    server.use(http.post('/auth/refresh_token', refresh));
    inApp();
    await act(() => useAuthStore.getState().logout());
    void useAuthStore.getState().refreshAccessToken();
    await settle();
    expect(refresh).not.toHaveBeenCalled();
  });

  describe('on a page that starts, before it knows who is signed in', () => {
    const start = async (answer: () => Response, ...messages: object[]) => {
      stopListening();
      useAuthStore.getState().reset();
      server.use(http.post('/auth/refresh_token', async () => {
        messages.forEach((m) => otherTab.postMessage(m));
        await new Promise((r) => setTimeout(r, 50));
        return answer();
      }));
      stopListening = listenToOtherTabs();
      await useAuthStore.getState().rehydrate();
      await settle();
    };

    it.each([
      ['signs out', '/login', [{ type: 'signed-out' }]],
      ['changes the impersonation', '/home', [{ type: 'impersonation-changed' }]],
    ])('it does not keep a session that is out of date when another tab %s', async (_, to, messages) => {
      await start(() => session('anna'), ...messages);
      expect(loadPage).toHaveBeenCalledExactlyOnceWith(to);
      expect(useAuthStore.getState().user).toBeNull();
    });

    it('it does not take the answer for the person before when another tab signs somebody else in', async () => {
      await start(() => session('anna'), { type: 'signed-out' }, { type: 'signed-in', userId: 'ben', startedAt: SIGNED_IN_AT.ben });
      expect(useAuthStore.getState()).toMatchObject({ user: null, isAuthenticated: false });
    });

    it('it keeps the session that another tab has just begun', async () => {
      await start(() => session('ben'), { type: 'signed-out' }, { type: 'signed-in', userId: 'ben', startedAt: SIGNED_IN_AT.ben });
      expect(loadPage).not.toHaveBeenCalled();
      expect(useAuthStore.getState().user).toEqual(user('ben'));
    });

    it('what it heard on the sign-in page does not end the session that begins there later', async () => {
      await start(() => new HttpResponse(null, { status: 401 }), { type: 'signed-out' });
      otherTab.postMessage({ type: 'signed-out' });
      await settle();
      useAuthStore.getState().applySession(token('anna'), user('anna'));
      await settle();
      expect(loadPage).not.toHaveBeenCalled();
    });
  });

  // The answer to a refresh of the person before may come after the sign-in, and bring her cookie back (web-905-03).
  describe('after somebody else signed in', () => {
    const logout = vi.fn(() => new HttpResponse(null, { status: 204 }));
    /** svc answers the refreshes for these people, one after the other. */
    const refreshesFor = (...people: string[]) => {
      const refresh = vi.fn(() => session(people.length > 1 ? people.shift()! : people[0]!));
      server.use(http.post('/auth/login', () => session('ben')), http.post('/auth/refresh_token', refresh), http.post('/auth/logout', logout));
      return refresh;
    };
    const signInAndLoadAnew = async () => {
      await useAuthStore.getState().login({ emailOrUserName: 'ben', password: 'x' });
      useAuthStore.getState().reset(); // F5
      await useAuthStore.getState().rehydrate();
    };
    beforeEach(() => {
      logout.mockClear();
      useAuthStore.getState().reset();
    });
    afterEach(() => vi.useRealTimers());

    it('an answer for the person before is not taken, and svc is asked again', async () => {
      const refresh = refreshesFor('anna', 'ben');
      await signInAndLoadAnew();
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(useAuthStore.getState().user).toEqual(user('ben'));
      expect(logout).not.toHaveBeenCalled();
    });

    it('nobody is signed in when svc says it again, and that session is ended', async () => {
      const refresh = refreshesFor('anna');
      await signInAndLoadAnew();
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(logout).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState()).toMatchObject({ user: null, accessToken: null, isAuthenticated: false, dbUnavailable: false });
    });

    // A site that opens this one can choose the name of the window (web-913-01).
    describe('or a name of the window says so', () => {
      beforeEach(() => {
        sessionStorage.clear();
        window.name = 'kf-last-sign-in:{"userId":"mallory","startedAt":9999999999}';
      });
      afterEach(() => {
        window.name = '';
        vi.restoreAllMocks();
      });

      it('it is ignored', async () => {
        const refresh = refreshesFor('anna');
        await useAuthStore.getState().rehydrate();
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(useAuthStore.getState().user).toEqual(user('anna'));
        expect(logout).not.toHaveBeenCalled();
      });

      it('and ends no session where the browser stores nothing', async () => {
        refreshesFor('anna');
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
          throw new DOMException('off', 'SecurityError');
        });
        await useAuthStore.getState().rehydrate();
        await settle();
        expect(useAuthStore.getState()).toMatchObject({ user: null, isAuthenticated: false, dbUnavailable: false });
        expect(logout).not.toHaveBeenCalled();
      });
    });

    it('the person before is not seen where the browser stores nothing (web-910-12)', async () => {
      refreshesFor('anna');
      const off = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('off', 'SecurityError');
      });
      await signInAndLoadAnew();
      expect(useAuthStore.getState()).toMatchObject({ user: null, isAuthenticated: false });
      off.mockRestore();
      window.name = '';
    });

    it('the other tabs know it too', async () => {
      const refresh = refreshesFor('anna', 'ben');
      otherTab.postMessage({ type: 'signed-in', userId: 'ben', startedAt: SIGNED_IN_AT.ben });
      await settle();
      await useAuthStore.getState().rehydrate();
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(useAuthStore.getState().user).toEqual(user('ben'));
    });

    it('the next person stays signed in, however soon after: this tab may have missed the message (web-906-01)', async () => {
      const refresh = refreshesFor('carl');
      await signInAndLoadAnew();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(logout).not.toHaveBeenCalled();
      expect(useAuthStore.getState().user).toEqual(user('carl'));
    });

    it('and is then the last one that this tab knows (web-907-03)', async () => {
      refreshesFor('carl', 'ben', 'carl');
      await signInAndLoadAnew();
      useAuthStore.getState().reset(); // F5 again, and now the answer for ben is late
      await useAuthStore.getState().rehydrate();
      expect(useAuthStore.getState().user).toEqual(user('carl'));
    });

    it('so is one that another tab hands over', async () => {
      refreshesFor('ben', 'carl');
      await useAuthStore.getState().login({ emailOrUserName: 'ben', password: 'x' });
      useAuthStore.getState().applyBroadcastAccessToken(token('carl')); // loads the page anew
      useAuthStore.getState().reset();
      await useAuthStore.getState().rehydrate();
      expect(useAuthStore.getState().user).toEqual(user('carl'));
    });

    it('a session that began at the same moment is of the person before: the sign-in is what this tab knows (web-907-05)', async () => {
      const refresh = refreshesFor('ben');
      const same = vi.fn(() => HttpResponse.json(same.mock.calls.length === 1 ? { accessToken: token('anna', 3600, { auth_time: SIGNED_IN_AT.ben }), user: user('anna') } : { accessToken: token('ben'), user: user('ben') }));
      server.use(http.post('/auth/refresh_token', same));
      await signInAndLoadAnew();
      expect(refresh).not.toHaveBeenCalled();
      expect(same).toHaveBeenCalledTimes(2);
      expect(useAuthStore.getState().user).toEqual(user('ben'));
    });

    it('an answer for the person before is known as one also much later', async () => {
      const refresh = refreshesFor('anna', 'ben');
      await useAuthStore.getState().login({ emailOrUserName: 'ben', password: 'x' });
      useAuthStore.getState().reset();
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 600_000 });
      await useAuthStore.getState().rehydrate();
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(useAuthStore.getState().user).toEqual(user('ben'));
    });

    // A server of the version before, while a new one is rolled out: the token is not older than its session.
    it.each([
      ['issued before the sign-in is of the person before', { iat: 1000 }, 2],
      ['issued after it is taken', { iat: 1001 }, 1],
      ['without any time is taken: svc knows who is signed in', { iat: undefined }, 1],
    ])('a token that does not say when its session began and was %s', async (_, claims, calls) => {
      const refresh = vi.fn(() => HttpResponse.json(
        refresh.mock.calls.length === 1 ? { accessToken: token('anna', 3600, claims), user: user('anna') } : { accessToken: token('ben'), user: user('ben') },
      ));
      refreshesFor('ben');
      server.use(http.post('/auth/refresh_token', refresh));
      await signInAndLoadAnew();
      expect(refresh).toHaveBeenCalledTimes(calls);
      expect(logout).not.toHaveBeenCalled();
      expect(useAuthStore.getState().user?.name).toBe(calls === 1 ? 'anna' : 'ben');
    });
  });

  describe('while another tab refreshes', () => {
    const refresh = vi.fn(() => session('anna'));
    let release: () => void;
    let otherRefresh: BroadcastChannel;
    beforeEach(() => {
      refresh.mockClear();
      server.use(http.post('/auth/refresh_token', refresh));
      Object.defineProperty(navigator, 'locks', { configurable: true, value: fakeLocks() });
      void navigator.locks.request('kf-refresh', () => new Promise<void>((r) => (release = r)));
      otherRefresh = new BroadcastChannel('kf-refresh');
    });
    afterEach(() => {
      otherRefresh.close();
      Reflect.deleteProperty(navigator, 'locks');
    });

    it('a tab that starts takes the session from it', async () => {
      useAuthStore.getState().reset();
      const started = useAuthStore.getState().rehydrate();
      await settle();
      otherRefresh.postMessage({ answer: { accessToken: token('ben'), user: user('ben') } });
      release();
      await started;
      expect(useAuthStore.getState()).toMatchObject({ user: user('ben'), accessToken: token('ben'), isAuthenticated: true });
      expect(refresh).not.toHaveBeenCalled();
    });

    it('a sign-in waits for it, so that its own cookie is the last', async () => {
      const login = vi.fn(() => session('ben'));
      server.use(http.post('/auth/login', login));
      useAuthStore.getState().reset();
      const done = useAuthStore.getState().login({ emailOrUserName: 'ben', password: 'x' });
      await settle();
      expect(login).not.toHaveBeenCalled();
      release();
      await done;
      expect(login).toHaveBeenCalledTimes(1);
    });

    it('a tab of somebody else than the one it got ends its session', async () => {
      inApp();
      void useAuthStore.getState().refreshAccessToken();
      await settle();
      otherRefresh.postMessage({ answer: { accessToken: token('ben'), user: user('ben') } });
      release();
      await waitFor(() => expect(loadPage).toHaveBeenCalled());
      expectSessionOver('/home');
    });

    it('a tab that is left while it waits does not refresh any more', async () => {
      inApp();
      void useAuthStore.getState().refreshAccessToken();
      await settle();
      await act(() => useAuthStore.getState().logout());
      release();
      await act(() => new Promise<void>((r) => setTimeout(r, 400))); // longer than it waits for the message
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  describe('a tab that shows that svc was away takes the session that another one gets (web-906-04)', () => {
    const refresh = vi.fn(() => session('ben'));
    let otherRefresh: BroadcastChannel;
    beforeEach(() => {
      refresh.mockClear();
      server.use(http.post('/auth/refresh_token', refresh));
      useAuthStore.getState().reset();
      useAuthStore.setState({ dbUnavailable: true });
      sessionStorage.setItem('kf-last-sign-in', JSON.stringify({ userId: 'ben', startedAt: SIGNED_IN_AT.ben }));
      inApp();
      otherRefresh = new BroadcastChannel('kf-refresh');
    });
    afterEach(() => otherRefresh.close());

    it('at once, and without a request of its own', async () => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      otherRefresh.postMessage({ failed: { message: 'away', status: 503 } });
      await settle();
      expect(screen.getByRole('alert')).toBeInTheDocument();
      otherRefresh.postMessage({ answer: { accessToken: token('ben'), user: user('ben') } });
      expect(await screen.findByText(/^ben sees/)).toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
    });

    it('but not one of the person before', async () => {
      otherRefresh.postMessage({ answer: { accessToken: token('anna'), user: user('anna') } });
      await settle();
      expect(useAuthStore.getState()).toMatchObject({ user: null, isAuthenticated: false });
    });
  });

  it('but not when the same person goes on', async () => {
    server.use(http.post('/auth/refresh_token', () => session('anna')));
    inApp();
    await act(() => useAuthStore.getState().refreshAccessToken());
    act(() => useAuthStore.getState().applyBroadcastAccessToken(token('anna')));
    otherTab.postMessage({ type: 'signed-in', userId: 'anna' });
    await settle();
    expect(loadPage).not.toHaveBeenCalled();
    expect(screen.getByText('anna sees data of anna')).toBeInTheDocument();
    expect(packagePagesQueryClient.getQueryData(['whoami'])).toBe('data of anna');
  });
});
