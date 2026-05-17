import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SignInWithGoogleButton } from '../SignInWithGoogleButton';

const mockGetStatus = vi.fn();
const mockStart = vi.fn();
vi.mock('@/api/connectors', async () => ({
  getGoogleOauthStatus: (...args: unknown[]) => mockGetStatus(...args),
  startGoogleOauth: (...args: unknown[]) => mockStart(...args),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const ORG = 'org-1';

describe('SignInWithGoogleButton', () => {
  beforeEach(() => {
    mockGetStatus.mockReset();
    mockStart.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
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

    await waitFor(() => expect(mockStart).toHaveBeenCalledWith(ORG));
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

    fireEvent(window, new MessageEvent('message', { data: { type: 'google-oauth', ok: true, instanceId: 'ci-new', accountEmail: 'user@example.com' } }));

    expect(onConnected).toHaveBeenCalledWith('ci-new', 'user@example.com');
  });

  it('shows the error message when a failure postMessage arrives', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={vi.fn()} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', { data: { type: 'google-oauth', ok: false, message: 'Permission denied at Google consent screen.' } }));

    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-error')).toBeInTheDocument());
    expect(screen.getByTestId('sign-in-with-google-error').textContent).toContain('Permission denied');
  });

  it('ignores postMessage payloads that are not type=google-oauth', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    const onConnected = vi.fn();
    renderWithClient(<SignInWithGoogleButton orgId={ORG} onConnected={onConnected} />);
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());

    fireEvent(window, new MessageEvent('message', { data: { type: 'slack-oauth', ok: true, instanceId: 'x', workspaceName: 'X' } }));
    fireEvent(window, new MessageEvent('message', { data: 'plain string' }));

    expect(onConnected).not.toHaveBeenCalled();
  });
});
