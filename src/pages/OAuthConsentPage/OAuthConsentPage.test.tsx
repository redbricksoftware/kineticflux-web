import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { setImpersonationActiveMirror } from '@/api/client';
import { router } from '@/app/routes';
import { useAuthStore } from '@/auth/authStore';
import { server } from '@/mocks/server';
import { OAuthConsentPage } from './OAuthConsentPage';

const TICKET = 'tk_abc123';

function renderPage(ticket: string = TICKET) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/oauth/consent?ticket=${ticket}`]}>
        <OAuthConsentPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const NORMAL_RESPONSE = {
  clientName: 'Acme MCP Client',
  organizationName: 'BD Test Org',
  serverName: 'Salesforce MCP',
  serverSlug: 'salesforce-mcp',
  scopes: ['flows:read', 'flows:run'],
  eligible: true,
  autoApprovable: false,
};

describe('OAuthConsentPage', () => {
  // jsdom's window.location.assign isn't configurable enough for vi.spyOn —
  // replace the whole location object for the test instead (matches
  // src/api/client.spec.ts's convention).
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    assignMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, assign: assignMock },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('renders the client, organization, and server names plus the requested scopes', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json(NORMAL_RESPONSE)),
    );
    renderPage();

    expect(await screen.findByText('Acme MCP Client')).toBeInTheDocument();
    expect(screen.getByText('BD Test Org')).toBeInTheDocument();
    expect(screen.getByText('Salesforce MCP')).toBeInTheDocument();
    expect(screen.getByText('salesforce-mcp')).toBeInTheDocument();
    expect(screen.getByText('flows:read')).toBeInTheDocument();
    expect(screen.getByText('flows:run')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /approve/i })).toBeInTheDocument();
  });

  // Anybody can register an application, under any name: what a person can check is where the access goes.
  describe('says where the access goes (web-917-01)', () => {
    const show = (more: object) => {
      server.use(http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json({ ...NORMAL_RESPONSE, ...more })));
      renderPage();
      return screen.findByText('Acme MCP Client');
    };

    it.each(['evil.example:8443', 'localhost.evil.example', '127.0.0.1.evil.example', 'xn--clude-4ve.example'])('%s is a host on the internet', async (redirectHost) => {
      await show({ redirectHost, clientVerified: false });
      expect(screen.getByText('Access goes to')).toBeInTheDocument();
      expect(screen.getByText(redirectHost)).toBeInTheDocument();
      expect(screen.queryByText(/an app on this computer/i)).not.toBeInTheDocument();
      expect(screen.getByText('This application is not verified')).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`you trust ${redirectHost.replaceAll('.', '\\.')}`))).toBeInTheDocument();
    });

    it.each(['127.0.0.1:53999', 'localhost:3000', '[::1]:8080', 'myapp:', 'com.example.app:', 'feedly:', 'operator:', 'touchdesigner:'])('%s is an app on this computer', async (redirectHost) => {
      await show({ redirectHost, clientVerified: false });
      expect(screen.getByText(redirectHost)).toBeInTheDocument();
      expect(screen.getByText(/^An app on this computer/)).toBeInTheDocument();
      expect(screen.getByText(/just started this request in an app on this computer/)).toBeInTheDocument();
    });

    it.each(['myapp://claude.ai', 'cursor://anysphere.cursor-retrieval'])('%s may be any program, whatever host it names (web-919-01)', async (redirectHost) => {
      await show({ redirectHost, clientVerified: false });
      expect(screen.getByText(redirectHost)).toBeInTheDocument();
      expect(screen.queryByText(/on this computer/i)).not.toBeInTheDocument();
      expect(screen.getByText(new RegExp(`whichever program opens ${redirectHost}, and a name in that address proves nothing`))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    });

    it.each([
      'ftp://evil.example', 'wss://evil.example', 'view-source:', 'blob:', 'intent://evil.example', 'INTENT://evil.example', 'file:', 'web+app://evil.example', 'ms-msdt:', 'chrome-extension://abc',
      // They only wrap a web address (svc-980-01).
      'x-safari-https://evil.example', 'googlechrome://evil.example', 'googlechromes://evil.example', 'googlechrome-x-callback://x-callback-url', 'firefox://open-url', 'firefox-focus://open-url',
      'opera-https://evil.example', 'touch-https://evil.example', 'feed://evil.example', 'feed:', 'webcals://evil.example', 'cifs://evil.example',
      'onionhttps://evil.example', 'onionhttp://evil.example', 'onionbrowser://evil.example', 'onionbrowsers://evil.example', 'yandexbrowser-open-url://evil.example', 'ddgQuickLink://evil.example', 'vivaldi://evil.example', 'shortcuts://run-shortcut', 'workflow://run-workflow', // svc-988-02
    ])('%s is no app: the request cannot be approved, not even by itself (web-919-01)', async (redirectHost) => {
      let approved = false;
      server.use(
        http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json({ ...NORMAL_RESPONSE, redirectHost, clientVerified: false, autoApprovable: true })),
        http.post(`/oauth/consent-requests/${TICKET}/approve`, () => {
          approved = true;
          return HttpResponse.json({ redirectTo: 'https://x.example' });
        }),
      );
      renderPage();
      expect(await screen.findByText("This request can't be approved")).toBeInTheDocument();
      expect(screen.getByText((text) => text.includes(`would go to ${redirectHost}, which is not`))).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(approved).toBe(false);
      expect(assignMock).not.toHaveBeenCalled();
    });

    it('breaks a long host in the warning, so that its end can be read (web-919-02)', async () => {
      const redirectHost = `${'login-accounts-claude-ai-'.repeat(8)}.evil.example`;
      await show({ redirectHost, clientVerified: false });
      // jsdom has no layout; the class is inherited by all that the card holds.
      expect(screen.getByText(new RegExp(`you trust ${redirectHost}`)).closest('.wrap-anywhere')).not.toBeNull();
    });

    it('does not warn about a verified application', async () => {
      await show({ redirectHost: 'app.example.com', clientVerified: true });
      expect(screen.getByText('app.example.com')).toBeInTheDocument();
      expect(screen.queryByText('This application is not verified')).not.toBeInTheDocument();
    });

    it('claims nothing when svc does not say it', async () => {
      await show({});
      expect(screen.queryByText('Access goes to')).not.toBeInTheDocument();
      expect(screen.queryByText('This application is not verified')).not.toBeInTheDocument();
    });
  });

  it('approve calls the approve endpoint then redirects to redirectTo', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json(NORMAL_RESPONSE)),
      http.post(`/oauth/consent-requests/${TICKET}/approve`, () =>
        HttpResponse.json({ redirectTo: 'https://client.example.com/callback?code=xyz' }),
      ),
    );
    renderPage();

    const user = userEvent.setup();
    const approveButton = await screen.findByRole('button', { name: /approve/i });
    await user.click(approveButton);

    await waitFor(() => {
      expect(assignMock).toHaveBeenCalledWith('https://client.example.com/callback?code=xyz');
    });
  });

  it('deny calls the deny endpoint then redirects to redirectTo', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json(NORMAL_RESPONSE)),
      http.post(`/oauth/consent-requests/${TICKET}/deny`, () =>
        HttpResponse.json({ redirectTo: 'https://client.example.com/callback?error=access_denied' }),
      ),
    );
    renderPage();

    const user = userEvent.setup();
    const denyButton = await screen.findByRole('button', { name: /^deny$/i });
    await user.click(denyButton);

    await waitFor(() => {
      expect(assignMock).toHaveBeenCalledWith('https://client.example.com/callback?error=access_denied');
    });
  });

  it.each(['Approve', 'Deny'])('says why on the page when %s is refused, since there are no alerts here', async (button) => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json(NORMAL_RESPONSE)),
      http.post(`/oauth/consent-requests/${TICKET}/${button.toLowerCase()}`, () =>
        HttpResponse.json({ message: 'This request was used already' }, { status: 409 }),
      ),
    );
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: button }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This request was used already');
    expect(screen.getByRole('button', { name: button })).toBeEnabled();
  });

  it('hides the Approve button and shows admin-approval copy when the request is ineligible', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () =>
        HttpResponse.json({ ...NORMAL_RESPONSE, eligible: false }),
      ),
    );
    renderPage();

    expect(await screen.findByRole('button', { name: /^deny$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
    expect(screen.getByText(/admin approval required/i)).toBeInTheDocument();
  });

  it('shows the expired-link state and no action buttons when the ticket is invalid (404)', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () => new HttpResponse(null, { status: 404 })),
    );
    renderPage();

    expect(await screen.findByText(/this link has expired/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^deny$/i })).not.toBeInTheDocument();
  });

  it('auto-approves without a click when autoApprovable is true, then redirects', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () =>
        HttpResponse.json({ ...NORMAL_RESPONSE, autoApprovable: true }),
      ),
      http.post(`/oauth/consent-requests/${TICKET}/approve`, () =>
        HttpResponse.json({ redirectTo: 'https://client.example.com/callback?code=auto' }),
      ),
    );
    renderPage();

    expect(screen.queryByRole('button', { name: /approve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^deny$/i })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(assignMock).toHaveBeenCalledWith('https://client.example.com/callback?code=auto');
    });
  });

  // Review finding (program C Task 14): a failed auto-approve must not leave
  // the user stuck on the redirecting spinner forever — it has to break out
  // into a visible error plus a working recovery surface.
  it('breaks out of the redirecting spinner into a recovery state when the auto-approve mutation fails', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () =>
        HttpResponse.json({ ...NORMAL_RESPONSE, autoApprovable: true }),
      ),
      http.post(`/oauth/consent-requests/${TICKET}/approve`, () => new HttpResponse(null, { status: 500 })),
    );
    renderPage();

    expect(await screen.findByText(/automatic approval failed/i)).toBeInTheDocument();
    expect(assignMock).not.toHaveBeenCalled();
    // Recovery surface: the user can still act manually instead of being stranded.
    expect(screen.getByRole('button', { name: /approve/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^deny$/i })).toBeInTheDocument();
  });

  // The page is outside of the app shell, which brought the dialog that asks for the reason (web-008-03).
  describe('during an impersonation', () => {
    const start = (more: object) => {
      const sent: (string | null)[] = [];
      const enc = (o: unknown) => btoa(JSON.stringify(o));
      useAuthStore.setState({ accessToken: `${enc({ alg: 'HS256' })}.${enc({ sub: 'u-1', username: 'admin@example.com', iat: 1, exp: Math.floor(Date.now() / 1000) + 3600, userPermissions: [] })}.${enc('sig')}`, isAuthenticated: true, user: { userId: 'u-1', emailOrUserName: 'admin@example.com', name: 'Admin', preferredLanguage: 'en', preferredTheme: 'light', mustChangePassword: false }, userPermissions: [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }] });
      server.use(
        http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json({ ...NORMAL_RESPONSE, ...more })),
        http.get('/platform/impersonate/current', async () => {
          await new Promise((r) => setTimeout(r, 50));
          return HttpResponse.json({ session: { id: 's-1' }, targetUser: { name: 'Ada', emailOrUserName: 'ada@example.com' }, targetOrg: { name: 'Acme', externalOrgId: null } });
        }),
        http.post(`/oauth/consent-requests/${TICKET}/approve`, ({ request }) => {
          sent.push(request.headers.get('X-Impersonation-Elevate'));
          return HttpResponse.json({ redirectTo: 'https://x.example' });
        }),
      );
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
      const route = router.routes.flatMap(function all(r): typeof router.routes { return [r, ...(r.children ?? []).flatMap(all)]; }).find((r) => r.path === '/oauth/consent');
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter initialEntries={[`/oauth/consent?ticket=${TICKET}`]}>
            <Routes><Route path="/oauth/consent" element={(route as { element?: ReactElement }).element} /></Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      return sent;
    };
    const giveReason = async () => {
      await userEvent.type(await screen.findByRole('textbox'), 'Ticket 4711, asked by the customer');
      const dialog = screen.getByRole('dialog');
      await userEvent.click(within(dialog).getAllByRole('button').at(-1)!);
    };

    afterEach(() => {
      setImpersonationActiveMirror(false);
      useAuthStore.setState({ accessToken: null, isAuthenticated: false, user: null, userPermissions: [] });
    });

    it('asks for the reason before it approves', async () => {
      const sent = start({});
      const approve = await screen.findByRole('button', { name: /approve/i });
      expect(approve).toBeDisabled(); // svc has not said yet whether a reason is needed
      expect(screen.getByRole('status')).toHaveTextContent(/checking whether you are acting as another person/i);
      await waitFor(() => expect(approve).toBeEnabled());
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      await userEvent.click(approve);
      await giveReason();
      await waitFor(() => expect(assignMock).toHaveBeenCalledWith('https://x.example'));
      expect(sent).toEqual(['1']);
    });

    it('says that a reason is missing when svc knows of an impersonation and this page does not (web-924-06)', async () => {
      start({});
      server.use(
        http.get('/platform/impersonate/current', () => HttpResponse.json({}, { status: 500 })),
        http.post(`/oauth/consent-requests/${TICKET}/approve`, () => HttpResponse.json({ code: 'IMPERSONATION_READ_ONLY', message: 'raw' }, { status: 403 })),
      );
      const approve = await screen.findByRole('button', { name: /approve/i });
      await waitFor(() => expect(approve).toBeEnabled());
      await userEvent.click(approve);
      expect(await screen.findByRole('alert')).toHaveTextContent(/acting as another person.*reason/i);
    });

    it('does so also for a request that approves itself', async () => {
      const sent = start({ autoApprovable: true });
      await giveReason();
      await waitFor(() => expect(assignMock).toHaveBeenCalledWith('https://x.example'));
      expect(sent).toEqual(['1']);
    });
  });

  it('refuses a javascript: redirectTo returned by the server', async () => {
    server.use(
      http.get(`/oauth/consent-requests/${TICKET}`, () => HttpResponse.json(NORMAL_RESPONSE)),
      http.post(`/oauth/consent-requests/${TICKET}/approve`, () => HttpResponse.json({ redirectTo: 'javascript:alert(1)' })),
    );
    renderPage();
    const approve = await screen.findByRole('button', { name: /approve/i });
    await userEvent.click(approve);
    await waitFor(() => expect(approve).toBeEnabled());
    expect(assignMock).not.toHaveBeenCalled();
  });
});
