import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { ConnectWithZendeskButton } from '../ConnectWithZendeskButton';

const mockGetStatus = vi.fn();
const mockStart = vi.fn();
vi.mock('@/api/connectors', async () => ({
  getZendeskOauthStatus: (...args: unknown[]) => mockGetStatus(...args),
  startZendeskOauth: (...args: unknown[]) => mockStart(...args),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { ...result, client };
}

const ORG = 'org-1';
const SVC_ORIGIN = 'http://localhost:3000';

describe('ConnectWithZendeskButton', () => {
  let originalApiBase: string | undefined;
  beforeEach(() => {
    mockGetStatus.mockReset();
    mockStart.mockReset();
    originalApiBase = import.meta.env.VITE_API_BASE_URL;
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = SVC_ORIGIN;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    (import.meta.env as Record<string, string | undefined>).VITE_API_BASE_URL = originalApiBase;
  });

  it('renders nothing when the deployment has Zendesk OAuth disabled', async () => {
    mockGetStatus.mockResolvedValue({ configured: false });
    const onConnected = vi.fn();
    const { container } = renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(mockGetStatus).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });

  it('renders the subdomain input and button when configured', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());
    expect(screen.queryByTestId('zendesk-subdomain-input')).toBeInTheDocument();
  });

  it('button is disabled when subdomain is empty', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());
    expect(screen.getByTestId('connect-with-zendesk-button')).toBeDisabled();
  });

  it('button enables when a valid subdomain is entered', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });

    expect(screen.getByTestId('connect-with-zendesk-button')).not.toBeDisabled();
    expect(screen.queryByTestId('zendesk-subdomain-error')).not.toBeInTheDocument();
  });

  it.each([
    'acme.zendesk.com',
    'acme-',
    '-acme',
    'acme!corp',
    '',
  ])('shows inline error for invalid subdomain: "%s"', async (bad) => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    if (bad.length > 0) {
      fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: bad } });
      await waitFor(() => expect(screen.queryByTestId('zendesk-subdomain-error')).toBeInTheDocument());
    }
    expect(screen.getByTestId('connect-with-zendesk-button')).toBeDisabled();
  });

  it('on click, calls /oauth/start with the subdomain and opens a popup with the returned authorizeUrl', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'https://acmedev.zendesk.com/oauth/authorizations/new?stub' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);

    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });
    fireEvent.click(screen.getByTestId('connect-with-zendesk-button'));

    await waitFor(() => expect(mockStart).toHaveBeenCalledWith(ORG, 'acmedev', undefined));
    expect(openSpy).toHaveBeenCalledWith(
      'https://acmedev.zendesk.com/oauth/authorizations/new?stub',
      'kf-zendesk-oauth',
      expect.stringContaining('width='),
    );
  });

  it('shows popupBlocked error when window.open returns null', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'https://acmedev.zendesk.com/x' });
    vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });
    fireEvent.click(screen.getByTestId('connect-with-zendesk-button'));

    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-error')).toBeInTheDocument());
    expect(screen.getByTestId('connect-with-zendesk-error').textContent).toMatch(/popup.*blocked|blocked.*popup/i);
  });

  it('fires onConnected and clears subdomain when a success postMessage arrives from the popup', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    // Set a subdomain first to verify it gets cleared on success.
    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });

    fireEvent(window, new MessageEvent('message', {
      origin: SVC_ORIGIN,
      data: { type: 'zendesk-oauth', ok: true, instanceId: 'ci-new', subdomain: 'acmedev' },
    }));

    expect(onConnected).toHaveBeenCalledWith('ci-new', 'acmedev');
    // Subdomain field is cleared after successful connection.
    await waitFor(() => expect((screen.getByTestId('zendesk-subdomain-input') as HTMLInputElement).value).toBe(''));
  });

  // WEB-BUG-005: this used to invalidate the literal ['connector-instances', orgId]
  // key, a no-op — the real list query key is connectorInstancesQueryKey(orgId)
  // (['connectors', 'instances', orgId]), the same helper create/update/delete use.
  it('invalidates the shared connector-instances query key on a successful connect (WEB-BUG-005)', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const { client } = renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    fireEvent(window, new MessageEvent('message', {
      origin: SVC_ORIGIN,
      data: { type: 'zendesk-oauth', ok: true, instanceId: 'ci-new', subdomain: 'acmedev' },
    }));

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: connectorInstancesQueryKey(ORG) });
  });

  it('shows the error message when a failure postMessage arrives and does NOT call onConnected', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', {
      origin: SVC_ORIGIN,
      data: { type: 'zendesk-oauth', ok: false, message: 'User denied access' },
    }));

    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-error')).toBeInTheDocument());
    expect(screen.getByTestId('connect-with-zendesk-error').textContent).toContain('User denied access');
    expect(onConnected).not.toHaveBeenCalled();
  });

  it('ignores postMessage payloads whose type is not zendesk-oauth (cross-vendor confusion guard)', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    // Slack message — same origin, but wrong type.
    fireEvent(window, new MessageEvent('message', {
      origin: SVC_ORIGIN,
      data: { type: 'slack-oauth', ok: true, instanceId: 'ci-fake', workspaceName: 'Acme' },
    }));
    fireEvent(window, new MessageEvent('message', {
      origin: SVC_ORIGIN,
      data: { type: 'unrelated', payload: 'stuff' },
    }));

    expect(onConnected).not.toHaveBeenCalled();
    expect(screen.queryByTestId('connect-with-zendesk-error')).not.toBeInTheDocument();
  });

  it('ignores a well-formed zendesk-oauth payload coming from an unexpected origin', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', {
      origin: 'https://evil.example.com',
      data: { type: 'zendesk-oauth', ok: true, instanceId: 'ci-fake', subdomain: 'acmedev' },
    }));

    expect(onConnected).not.toHaveBeenCalled();
    expect(screen.queryByTestId('connect-with-zendesk-error')).not.toBeInTheDocument();
  });

  // ---- Audit ref: web-findings.md HIGH-1 (G17) — https-only guard ----

  it('does NOT call window.open when authorizeUrl is a javascript: scheme', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'javascript:alert(1)' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });
    fireEvent.click(screen.getByTestId('connect-with-zendesk-button'));

    await waitFor(() =>
      expect(screen.queryByTestId('connect-with-zendesk-error')).toBeInTheDocument(),
    );
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('does NOT call window.open when authorizeUrl is http (cleartext downgrade)', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'http://acmedev.zendesk.com/x' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });
    fireEvent.click(screen.getByTestId('connect-with-zendesk-button'));

    await waitFor(() =>
      expect(screen.queryByTestId('connect-with-zendesk-error')).toBeInTheDocument(),
    );
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('still opens the popup for a valid https authorizeUrl', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'https://acmedev.zendesk.com/oauth/authorizations/new?stub' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);

    renderWithClient(<ConnectWithZendeskButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('connect-with-zendesk-button')).toBeInTheDocument());
    fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acmedev' } });
    fireEvent.click(screen.getByTestId('connect-with-zendesk-button'));

    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(
      'https://acmedev.zendesk.com/oauth/authorizations/new?stub',
      'kf-zendesk-oauth',
      expect.stringContaining('width='),
    ));
    expect(screen.queryByTestId('connect-with-zendesk-error')).not.toBeInTheDocument();
  });
});
