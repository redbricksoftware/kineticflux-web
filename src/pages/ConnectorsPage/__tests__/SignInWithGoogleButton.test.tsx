import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { SignInWithGoogleButton } from '../SignInWithGoogleButton';

const mockGetStatus = vi.fn();
const mockStart = vi.fn();
vi.mock('@/api/connectors', async () => ({
  getGoogleOauthStatus: (...args: unknown[]) => mockGetStatus(...args),
  startGoogleOauth: (...args: unknown[]) => mockStart(...args),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { ...result, client };
}

const ORG = 'org-1';
const SVC_ORIGIN = 'http://localhost:3000';

describe('SignInWithGoogleButton', () => {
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

  it('renders nothing when the deployment has Google OAuth disabled', async () => {
    mockGetStatus.mockResolvedValue({ configured: false });
    const { container } = renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(mockGetStatus).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
  });

  it('renders the button when configured', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
  });

  it('on click, calls /oauth/start and opens a popup with the returned authorizeUrl', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth?stub' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);

    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('sign-in-with-google-button'));

    await waitFor(() => expect(mockStart).toHaveBeenCalledWith(ORG, undefined));
    expect(openSpy).toHaveBeenCalledWith(
      'https://accounts.google.com/o/oauth2/v2/auth?stub',
      'kf-google-oauth',
      expect.stringContaining('width='),
    );
  });

  it('shows popupBlocked error when window.open returns null', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'https://accounts.google.com/x' });
    vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('sign-in-with-google-button'));

    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-error')).toBeInTheDocument());
    expect(screen.getByTestId('sign-in-with-google-error').textContent).toMatch(/popup.*blocked|blocked.*popup/i);
  });

  it('fires onConnected when a success postMessage arrives from the popup', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', { origin: SVC_ORIGIN, data: { type: 'google-oauth', ok: true, instanceId: 'ci-new', accountEmail: 'user@example.com' } }));

    expect(onConnected).toHaveBeenCalledWith('ci-new', 'user@example.com');
  });

  // WEB-BUG-005: this used to invalidate the literal ['connector-instances', orgId]
  // key, a no-op — the real list query key is connectorInstancesQueryKey(orgId)
  // (['connectors', 'instances', orgId]), the same helper create/update/delete use.
  it('invalidates the shared connector-instances query key on a successful connect (WEB-BUG-005)', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const { client } = renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

    fireEvent(window, new MessageEvent('message', { origin: SVC_ORIGIN, data: { type: 'google-oauth', ok: true, instanceId: 'ci-new', accountEmail: 'user@example.com' } }));

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: connectorInstancesQueryKey(ORG) });
  });

  it('shows the error message when a failure postMessage arrives', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', { origin: SVC_ORIGIN, data: { type: 'google-oauth', ok: false, message: 'Permission denied at Google consent screen.' } }));

    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-error')).toBeInTheDocument());
    expect(screen.getByTestId('sign-in-with-google-error').textContent).toContain('Permission denied');
  });

  it('ignores postMessage payloads that are not type=google-oauth', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', { origin: SVC_ORIGIN, data: { type: 'slack-oauth', ok: true, instanceId: 'x', workspaceName: 'X' } }));
    fireEvent(window, new MessageEvent('message', { origin: SVC_ORIGIN, data: 'plain string' }));

    expect(onConnected).not.toHaveBeenCalled();
  });

  it('ignores a well-formed payload coming from an unexpected origin', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', {
      origin: 'https://evil.example.com',
      data: { type: 'google-oauth', ok: true, instanceId: 'ci-fake', accountEmail: 'attacker@evil.com' },
    }));

    expect(onConnected).not.toHaveBeenCalled();
    expect(screen.queryByTestId('sign-in-with-google-error')).not.toBeInTheDocument();
  });

  // ---- Audit ref: web-findings.md HIGH-1 (G17) — https-only guard ----

  it('does NOT call window.open when authorizeUrl is a javascript: scheme', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'javascript:alert(1)' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('sign-in-with-google-button'));

    await waitFor(() =>
      expect(screen.queryByTestId('sign-in-with-google-error')).toBeInTheDocument(),
    );
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('does NOT call window.open when authorizeUrl is http (cleartext downgrade)', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'http://accounts.google.com/x' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);

    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('sign-in-with-google-button'));

    await waitFor(() =>
      expect(screen.queryByTestId('sign-in-with-google-error')).toBeInTheDocument(),
    );
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('still opens the popup for a valid https authorizeUrl', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    mockStart.mockResolvedValue({ authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth?stub' });
    const openSpy = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);

    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('sign-in-with-google-button'));

    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(
      'https://accounts.google.com/o/oauth2/v2/auth?stub',
      'kf-google-oauth',
      expect.stringContaining('width='),
    ));
    expect(screen.queryByTestId('sign-in-with-google-error')).not.toBeInTheDocument();
  });
});
