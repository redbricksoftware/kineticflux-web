/**
 * Tests for the empty-orgId guard on SecretsPage.
 *
 * Audit ref: web-pages-app.md HIGH (SecretsPage empty-orgId silent-fail)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { makeAxiosError } from '@/test/makeAxiosError';
import { SecretsPage } from '../SecretsPage';

// ---- Stub useActiveOrgId so we can control it per test ----
const mockUseActiveOrgId = vi.fn();
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => mockUseActiveOrgId() as string | null,
}));

// ---- Stub the secret-refs data-access layer ----
const mockListSecretRefs = vi.fn();
const mockCreateSecretRef = vi.fn();
const mockAllow = vi.fn();
vi.mock('@/api/secret-refs', () => ({
  listSecretRefs: (...args: unknown[]) => mockListSecretRefs(...args),
  createSecretRef: (...args: unknown[]) => mockCreateSecretRef(...args),
  setSecretRefAllowedOnAgents: (...args: unknown[]) => mockAllow(...args),
  deleteSecretRef: vi.fn().mockResolvedValue(undefined),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/**
 * web-01-F6: Secret-masking invariant.
 *
 * The e2e live test at e2e/live/04-secrets.spec.ts is VAULT-BLOCKED
 * (the Acme org vault is sealed in the test env).  This component-level
 * test asserts the invariant without a real backend: when a secret row
 * is returned by the API the plaintext value MUST NOT appear in the DOM,
 * and the masked placeholder (••••••••) MUST be shown.
 */
describe('SecretsPage — secret value masking (web-01-F6)', () => {
  const PLAINTEXT = 'super-secret-api-key-12345';

  beforeEach(() => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    mockListSecretRefs.mockResolvedValue([
      {
        secretRefId: 'sr-1',
        organizationId: 'org-abc',
        name: 'MY_SECRET',
        kind: 'API_KEY',
        createdAt: '2026-01-01T00:00:00Z',
        // Some API implementations may erroneously include the value in the
        // list response.  The UI must never render it regardless.
        value: PLAINTEXT,
      },
    ]);
  });

  it('never renders the plaintext secret value in the table', async () => {
    renderWithClient(<SecretsPage />);
    // Wait for the data to load (the secret name must appear).
    await waitFor(() => expect(screen.getByText('MY_SECRET')).toBeInTheDocument());
    // The plaintext must NOT appear anywhere in the rendered output.
    expect(screen.queryByText(PLAINTEXT)).not.toBeInTheDocument();
    // No substring of the value should appear verbatim (even in hidden elements).
    expect(document.body.textContent).not.toContain(PLAINTEXT);
  });

  it('renders the masked placeholder (••••••••) for the value column', async () => {
    renderWithClient(<SecretsPage />);
    await waitFor(() => expect(screen.getByText('MY_SECRET')).toBeInTheDocument());
    // The •-placeholder must be visible for every secret row.
    expect(screen.getByText('••••••••')).toBeInTheDocument();
  });

  it('shows a visible Actions column header', async () => {
    renderWithClient(<SecretsPage />);
    await waitFor(() => expect(screen.getByText('MY_SECRET')).toBeInTheDocument());
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toHaveTextContent('Actions');
  });
});

describe('SecretsPage — empty-orgId guard', () => {
  beforeEach(() => {
    mockListSecretRefs.mockReset();
    mockCreateSecretRef.mockReset();
    mockListSecretRefs.mockResolvedValue([]);
  });

  it('disables the "New secret" button when orgId is empty (no active org)', async () => {
    mockUseActiveOrgId.mockReturnValue(null);
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /new secret/i })).toBeDisabled();
  });

  it('shows a no-org hint tooltip/title when the button is disabled due to missing org', async () => {
    mockUseActiveOrgId.mockReturnValue(null);
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    const btn = screen.getByRole('button', { name: /new secret/i });
    expect(btn).toBeDisabled();
    // title attribute carries the i18n hint for keyboard/hover users
    expect(btn.getAttribute('title')).toBeTruthy();
  });

  it('does NOT call createSecretRef when orgId is empty (belt-and-suspenders)', async () => {
    mockUseActiveOrgId.mockReturnValue(null);
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    // The button is disabled, so clicking it should be a no-op.
    // Use fireEvent instead of userEvent so we exercise the raw DOM event
    // even on a disabled button (browsers do fire click on disabled btns via JS).
    fireEvent.click(screen.getByRole('button', { name: /new secret/i }));

    expect(mockCreateSecretRef).not.toHaveBeenCalled();
  });

  it('enables the "New secret" button when orgId is set', async () => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /new secret/i })).not.toBeDisabled();
  });

  it('opens the Add Secret modal when orgId is set and button is clicked', async () => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /new secret/i }));

    // The modal dialog should appear
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled();
  });
});

describe('SecretsPage — WEB-BUG-023 secret VALUE byte-exactness', () => {
  beforeEach(() => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    mockListSecretRefs.mockReset();
    mockCreateSecretRef.mockReset();
    mockListSecretRefs.mockResolvedValue([]);
    mockCreateSecretRef.mockResolvedValue({
      secretRefId: 'sr-new',
      organizationId: 'org-abc',
      name: 'DB_PASSWORD',
      kind: 'DB_PASSWORD',
      createdAt: '2026-01-01T00:00:00Z',
    });
  });

  // A secret value with significant leading/trailing whitespace must reach
  // the API byte-for-byte. Trimming it silently corrupts the stored
  // credential — it stops matching what the user actually pasted, and the
  // failure only shows up later as a confusing auth error. Only the NAME
  // field is safe to trim (it's a display label, not a credential).
  it('submits the secret value verbatim, without trimming leading/trailing whitespace', async () => {
    const VALUE_WITH_WHITESPACE = '  s3cr3t-p@ss with spaces  ';

    mockUseActiveOrgId.mockReturnValue('org-abc');
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /new secret/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: '  DB_PASSWORD  ' } });
    fireEvent.change(screen.getByLabelText(/value/i), { target: { value: VALUE_WITH_WHITESPACE } });

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(mockCreateSecretRef).toHaveBeenCalled());
    // orgId is the first positional arg to createSecretRef (see useSecretRefs.ts).
    const [, body] = mockCreateSecretRef.mock.calls[0] as [string, { name: string; value: string }];
    expect(body.value).toBe(VALUE_WITH_WHITESPACE);
    // The name label IS trimmed — it's not a credential.
    expect(body.name).toBe('DB_PASSWORD');
  });

  const openDialog = async () => {
    renderWithClient(<SecretsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /new secret/i }));
    fireEvent.change(await screen.findByLabelText(/name/i), { target: { value: 'KEY' } });
    return screen.getByLabelText<HTMLInputElement>(/value/i);
  };
  const paste = (field: HTMLElement, text: string) => fireEvent.paste(field, { clipboardData: { getData: () => text } });
  const saved = async () => {
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(mockCreateSecretRef).toHaveBeenCalled());
    return (mockCreateSecretRef.mock.calls[0] as [string, { value: string }])[1].value;
  };

  it('keeps the line breaks of a pasted key, and shows none of it (web-056-02)', async () => {
    const PEM = '-----BEGIN PRIVATE KEY-----\r\nMIIE\n-----END PRIVATE KEY-----\n';
    paste(await openDialog(), PEM);

    const field = screen.getByLabelText(/value/i);
    expect(field.tagName).toBe('TEXTAREA');
    expect(field).toHaveFocus();
    expect(field.parentElement!.className).toContain('[-webkit-text-security:disc]');
    expect(await saved()).toBe(PEM);
  });

  it('puts the pasted lines where the cursor is', async () => {
    const field = await openDialog();
    fireEvent.change(field, { target: { value: 'ab' } });
    field.setSelectionRange(1, 2);
    paste(field, '1\n2');

    expect(await saved()).toBe('a1\n2');
  });

  it('leaves a single line to the browser, also with a line break at its end', async () => {
    const field = await openDialog();

    expect(paste(field, 'token\n')).toBe(true);
    expect(screen.getByLabelText(/value/i)).toBe(field);
  });
});

describe('SecretsPage — the list could not be loaded (web-056-03)', () => {
  it('says so with a retry, and not that there are no secrets', async () => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    mockListSecretRefs.mockReset();
    mockListSecretRefs.mockRejectedValueOnce(new Error('500')).mockResolvedValueOnce([]);
    renderWithClient(<SecretsPage />);

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByText(/create a secret to use it/i)).not.toBeInTheDocument();
    fireEvent.click(retry);
    expect(await screen.findByText(/create a secret to use it/i)).toBeInTheDocument();
  });
});

describe('SecretsPage: which secrets may go to on-prem agents (D16)', () => {
  const secret = (name: string, more: object = {}) => ({ secretRefId: `id-${name}`, name, kind: 'API_KEY', createdAt: null, allowedOnAgents: false, bindable: true, ...more });
  const mayManage = (may: boolean) => useAuthStore.setState({ hasPermission: () => may });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseActiveOrgId.mockReturnValue('org-abc');
    mayManage(true);
  });

  it('is switched for one secret, and the list shows what svc says then', async () => {
    let allowedOnAgents = false;
    mockListSecretRefs.mockImplementation(async () => [secret('A', { allowedOnAgents }), secret('B')]);
    mockAllow.mockImplementation(async () => { allowedOnAgents = true; });
    renderWithClient(<SecretsPage />);
    const a = await screen.findByRole('switch', { name: 'Allow A on on-prem agents' });
    expect(a).not.toBeChecked();
    fireEvent.click(a);
    await waitFor(() => expect(a).toBeChecked());
    expect(mockAllow).toHaveBeenCalledWith('org-abc', 'id-A', true);
    expect(screen.getByRole('switch', { name: 'Allow B on on-prem agents' })).not.toBeChecked();
  });

  it('says why svc refused it', async () => {
    mockListSecretRefs.mockResolvedValue([secret('A')]);
    mockAllow.mockRejectedValue(makeAxiosError(403, { code: 'SECRET_RESERVED', message: 'raw' }));
    renderWithClient(<SecretsPage />);
    fireEvent.click(await screen.findByRole('switch'));
    await waitFor(() => expect(useAlertStore.getState().alerts.at(-1)).toMatchObject({ variant: 'error' }));
    expect(useAlertStore.getState().alerts.at(-1)!.title).not.toBe('raw');
    expect(screen.getByRole('switch')).not.toBeChecked();
  });

  it('is not offered for the secret of a connection, or without the permission', async () => {
    mayManage(false);
    mockListSecretRefs.mockResolvedValue([secret('A'), secret('OF_A_CONNECTION', { bindable: false })]);
    renderWithClient(<SecretsPage />);
    expect(await screen.findByRole('switch', { name: 'Allow A on on-prem agents' })).toBeDisabled();
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(screen.getByText('Not for steps')).toBeInTheDocument();
  });

  it.each([[true, { allowedOnAgents: true }], [false, {}]])('is sent with a new secret only when it is ticked (%s)', async (ticked, more) => {
    mockListSecretRefs.mockResolvedValue([]);
    mockCreateSecretRef.mockResolvedValue({});
    renderWithClient(<SecretsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'New secret' }));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'N' } });
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: 'v' } });
    const box = screen.getByRole('checkbox', { name: 'Allow on on-prem agents' });
    expect(box).not.toBeChecked();
    if (ticked) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockCreateSecretRef).toHaveBeenCalledWith('org-abc', { name: 'N', value: 'v', kind: 'API_KEY', ...more }));
  });

  it('is not there with an older svc', async () => {
    mockListSecretRefs.mockResolvedValue([secret('A', { allowedOnAgents: undefined })]);
    renderWithClient(<SecretsPage />);
    await screen.findByText('A');
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New secret' }));
    await screen.findByLabelText('Value');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('marks platform-managed secrets with a badge and plain-language purpose', async () => {
    const uuid = '01a2cd18-02e4-7fca-827f-74928dd4d48f';
    mockListSecretRefs.mockResolvedValue([
      secret('STRIPE_API_KEY', { bindable: true }),
      secret(`token-svc/billing-webhook-secret/${uuid}`, { kind: 'WEBHOOK_SECRET', bindable: false }),
      secret(`webhook-signing-${uuid}-${uuid}-1234`, { kind: 'WEBHOOK_SECRET', bindable: true }),
      secret('connector-instance:Stripe', { kind: 'GENERIC', bindable: false }),
    ]);
    renderWithClient(<SecretsPage />);
    await screen.findByText('STRIPE_API_KEY');
    expect(screen.getAllByText('Platform')).toHaveLength(3);
    expect(screen.getByText('Billing event webhooks (billing service)')).toBeInTheDocument();
    expect(screen.getByText('Signing key for a flow webhook trigger')).toBeInTheDocument();
    expect(screen.getByText('Credentials for a connector connection')).toBeInTheDocument();
  });
});
