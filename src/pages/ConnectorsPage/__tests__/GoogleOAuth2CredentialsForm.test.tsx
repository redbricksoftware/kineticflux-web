import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GoogleOAuth2CredentialsForm } from '../GoogleOAuth2CredentialsForm';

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

describe('GoogleOAuth2CredentialsForm', () => {
  beforeEach(() => {
    mockGetStatus.mockReset();
    mockStart.mockReset();
    mockGetStatus.mockResolvedValue({ configured: false });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the 3 BYO inputs (clientId, clientSecret, refreshToken)', async () => {
    renderWithClient(<GoogleOAuth2CredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/google oauth client id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/client secret/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/refresh token/i)).toBeInTheDocument();
  });

  it('emits clientId via onChange when the user types', async () => {
    const onChange = vi.fn();
    renderWithClient(<GoogleOAuth2CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/google oauth client id/i), {
      target: { value: '123456789012-abc.apps.googleusercontent.com' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ clientId: '123456789012-abc.apps.googleusercontent.com' }),
    );
  });

  it('emits refreshToken via onChange when the user types', async () => {
    const onChange = vi.fn();
    renderWithClient(<GoogleOAuth2CredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/refresh token/i), {
      target: { value: '1//abcRefreshTokenValue' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ refreshToken: '1//abcRefreshTokenValue' }),
    );
  });

  it('shows an inline error when clientId does not end with .apps.googleusercontent.com', () => {
    renderWithClient(
      <GoogleOAuth2CredentialsForm value={{ clientId: 'malformed-id' }} onChange={vi.fn()} />,
    );
    expect(screen.getByText(/\.apps\.googleusercontent\.com/i)).toBeInTheDocument();
  });

  it('does not show error when clientId is well-formed', () => {
    renderWithClient(
      <GoogleOAuth2CredentialsForm
        value={{ clientId: '123-x.apps.googleusercontent.com' }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Client ID must end/i)).not.toBeInTheDocument();
  });

  it('renders a hint linking to the OAuth Playground / deployment guide', () => {
    renderWithClient(<GoogleOAuth2CredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByText(/oauthplayground|google-oauth-setup/i)).toBeInTheDocument();
  });

  it('renders the Sign-in-with-Google button when orgId + onOauthConnected are provided AND status returns configured=true', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(
      <GoogleOAuth2CredentialsForm value={{}} onChange={vi.fn()} orgId="org-1" onOauthConnected={vi.fn()} />,
    );
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
  });

  it('does NOT render the Sign-in-with-Google button when status returns configured=false', async () => {
    mockGetStatus.mockResolvedValue({ configured: false });
    renderWithClient(
      <GoogleOAuth2CredentialsForm value={{}} onChange={vi.fn()} orgId="org-1" onOauthConnected={vi.fn()} />,
    );
    await waitFor(() => expect(mockGetStatus).toHaveBeenCalled());
    expect(screen.queryByTestId('sign-in-with-google-button')).not.toBeInTheDocument();
  });

  it('does NOT render the Sign-in-with-Google button when orgId is omitted (edit mode)', () => {
    renderWithClient(<GoogleOAuth2CredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.queryByTestId('sign-in-with-google-button')).not.toBeInTheDocument();
  });

  it('shows "Or paste" label when the OAuth button is also visible', async () => {
    mockGetStatus.mockResolvedValue({ configured: true });
    renderWithClient(
      <GoogleOAuth2CredentialsForm value={{}} onChange={vi.fn()} orgId="org-1" onOauthConnected={vi.fn()} />,
    );
    await waitFor(() => expect(screen.queryByTestId('sign-in-with-google-button')).toBeInTheDocument());
    expect(screen.getByText(/or paste a google oauth client id/i)).toBeInTheDocument();
  });
});
