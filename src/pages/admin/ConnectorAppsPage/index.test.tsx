import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { UpsertConnectorOauthAppDTO } from '@kineticflux/shared-dto/connectors/connectorOauthApp.dto';
import type { ConnectorAppRow } from '@/api/connectorApps';
import { ConnectorAppsPage } from './index';

vi.mock('@/api/connectorApps', () => ({
  useConnectorApps: vi.fn(),
  useUpsertConnectorApp: vi.fn(),
  useDeleteConnectorApp: vi.fn(),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: vi.fn(() => vi.fn()),
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mocks = vi.mocked(await import('@/api/connectorApps')) as any;

function row(vendor: string, over: Partial<ConnectorAppRow> = {}): ConnectorAppRow {
  return {
    vendor,
    clientId: null,
    redirectUri: null,
    config: null,
    enabled: true,
    hasClientSecret: false,
    hasSigningSecret: false,
    updatedAt: null,
    updatedByUserId: null,
    ...over,
  };
}

const ZENDESK = row('zendesk', {
  clientId: 'zd-client-1',
  redirectUri: 'https://app.example.com/connectors/zendesk/oauth/callback',
  enabled: true,
  hasClientSecret: true,
  hasSigningSecret: true,
  updatedAt: '2026-08-20T10:00:00.000Z',
});
const MONDAY = row('monday', { clientId: 'mon-client-1', enabled: false });

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

/** The body of the Nth upsert call — what actually goes over the wire. */
function bodyOf(mutate: ReturnType<typeof vi.fn>, call = 0): UpsertConnectorOauthAppDTO {
  return (mutate.mock.calls[call] as [{ vendor: string; body: UpsertConnectorOauthAppDTO }])[0].body;
}

let upsertMutate: ReturnType<typeof vi.fn>;
let deleteMutate: ReturnType<typeof vi.fn>;

beforeEach(() => {
  upsertMutate = vi.fn().mockResolvedValue(ZENDESK);
  deleteMutate = vi.fn().mockResolvedValue(undefined);
  mocks.useConnectorApps.mockReturnValue({
    data: [ZENDESK, MONDAY],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
  mocks.useUpsertConnectorApp.mockReturnValue({ mutateAsync: upsertMutate, isPending: false });
  mocks.useDeleteConnectorApp.mockReturnValue({ mutateAsync: deleteMutate, isPending: false });
});

describe('ConnectorAppsPage', () => {
  it('renders one card per vendor returned by the list endpoint', () => {
    render(wrap(<ConnectorAppsPage />));
    expect(screen.getByTestId('connector-app-zendesk')).toBeInTheDocument();
    expect(screen.getByTestId('connector-app-monday')).toBeInTheDocument();
  });

  it('renders the non-secret fields from the fetched row', () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-zendesk');
    expect(within(card).getByTestId('client-id-zendesk')).toHaveValue('zd-client-1');
    expect(within(card).getByTestId('redirect-uri-zendesk')).toHaveValue(
      'https://app.example.com/connectors/zendesk/oauth/callback',
    );
  });

  it('badges which secrets are configured without revealing them', () => {
    render(wrap(<ConnectorAppsPage />));
    const zendesk = screen.getByTestId('connector-app-zendesk');
    expect(within(zendesk).getByText('Client secret set')).toBeInTheDocument();
    expect(within(zendesk).getByText('Signing secret set')).toBeInTheDocument();

    const monday = screen.getByTestId('connector-app-monday');
    expect(within(monday).queryByText('Client secret set')).not.toBeInTheDocument();
    expect(within(monday).queryByText('Signing secret set')).not.toBeInTheDocument();
  });

  it('leaves the secret inputs blank and typed as password even when configured', () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-zendesk');
    for (const testId of ['client-secret-zendesk', 'signing-secret-zendesk']) {
      const input = within(card).getByTestId(testId);
      expect(input).toHaveValue('');
      expect(input).toHaveAttribute('type', 'password');
      expect(input).toHaveAttribute('placeholder', 'Configured — enter a value to rotate');
    }
  });

  it('placeholders an unconfigured secret differently from a configured one', () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-monday');
    expect(within(card).getByTestId('client-secret-monday')).toHaveAttribute(
      'placeholder',
      'Not configured — enter a value to set',
    );
  });

  it('keeps Save disabled until a field changes', async () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-zendesk');
    const save = within(card).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await userEvent.type(within(card).getByTestId('client-id-zendesk'), '2');
    expect(save).toBeEnabled();
  });

  it('omits blank secret fields from the PUT payload', async () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-zendesk');
    await userEvent.type(within(card).getByTestId('client-id-zendesk'), '2');
    await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
    const body = bodyOf(upsertMutate);
    expect(Object.keys(body)).not.toContain('clientSecret');
    expect(Object.keys(body)).not.toContain('signingSecret');
    expect(body.clientId).toBe('zd-client-12');
  });

  // svc builds the platform-audit `changedFields` from the keys PRESENT in the
  // body, not from a diff against the stored row, so anything echoed back
  // unchanged files a compliance record claiming it was rotated. These assert
  // the EXACT key set — a payload that re-sends untouched fields fails here.
  describe('sends only the fields that changed', () => {
    it('rotating a client secret sends nothing but that secret', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.type(within(card).getByTestId('client-secret-zendesk'), 'rotated-secret');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
      expect(upsertMutate).toHaveBeenCalledWith({
        vendor: 'zendesk',
        body: { clientSecret: 'rotated-secret' },
      });
      expect(Object.keys(bodyOf(upsertMutate)).sort()).toEqual(['clientSecret']);
    });

    it('rotating the signing secret sends nothing but that secret', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.type(within(card).getByTestId('signing-secret-zendesk'), 'new-signing');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
      expect(Object.keys(bodyOf(upsertMutate)).sort()).toEqual(['signingSecret']);
    });

    it('editing only the clientId sends nothing but the clientId', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.type(within(card).getByTestId('client-id-zendesk'), '2');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
      expect(Object.keys(bodyOf(upsertMutate)).sort()).toEqual(['clientId']);
    });

    it('editing only the redirect URI sends nothing but the redirect URI', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      const input = within(card).getByTestId('redirect-uri-zendesk');
      await userEvent.clear(input);
      await userEvent.type(input, 'https://app.example.com/cb');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
      expect(Object.keys(bodyOf(upsertMutate)).sort()).toEqual(['redirectUri']);
    });

    it('rotating both secrets at once sends both and nothing else', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.type(within(card).getByTestId('client-secret-zendesk'), 'a-secret');
      await userEvent.type(within(card).getByTestId('signing-secret-zendesk'), 'b-secret');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
      expect(Object.keys(bodyOf(upsertMutate)).sort()).toEqual(['clientSecret', 'signingSecret']);
    });

    it('treats a whitespace-only edit as no change at all', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.type(within(card).getByTestId('client-id-zendesk'), '   ');
      expect(within(card).getByRole('button', { name: 'Save' })).toBeDisabled();
    });
  });

  // The PUT response — not a refetch — is what the row must render afterwards.
  // `useUpsertConnectorApp` writes it into the list cache, so from the page's
  // point of view the list hook simply starts returning the new row; the card
  // has to pick that up instead of staying frozen on its first render.
  it('re-renders a row from the response the upsert applied to the list', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={qc}>
        <ConnectorAppsPage />
      </QueryClientProvider>,
    );
    const monday = screen.getByTestId('connector-app-monday');
    expect(within(monday).queryByText('Client secret set')).not.toBeInTheDocument();

    const applied = row('monday', {
      clientId: 'mon-client-2',
      enabled: true,
      hasClientSecret: true,
    });
    mocks.useConnectorApps.mockReturnValue({
      data: [ZENDESK, applied],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    view.rerender(
      <QueryClientProvider client={qc}>
        <ConnectorAppsPage />
      </QueryClientProvider>,
    );

    const updated = screen.getByTestId('connector-app-monday');
    expect(within(updated).getByText('Client secret set')).toBeInTheDocument();
    expect(within(updated).queryByText('Disabled')).not.toBeInTheDocument();
    expect(within(updated).getByRole('switch', { name: 'Enable monday' })).toBeChecked();
    expect(within(updated).getByTestId('client-id-monday')).toHaveValue('mon-client-2');
    // The rotated secret is still never echoed into the input.
    expect(within(updated).getByTestId('client-secret-monday')).toHaveValue('');
  });

  it('drops the unsaved badge once a draft has been created', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(
      <QueryClientProvider client={qc}>
        <ConnectorAppsPage />
      </QueryClientProvider>,
    );
    await userEvent.type(screen.getByTestId('new-vendor-input'), 'slack');
    await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));
    await userEvent.type(
      within(screen.getByTestId('connector-app-slack')).getByTestId('client-id-slack'),
      'slack-client',
    );
    await userEvent.click(
      within(screen.getByTestId('connector-app-slack')).getByRole('button', { name: 'Save' }),
    );
    await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));

    // Stand in for the cache write the upsert hook performs on success.
    mocks.useConnectorApps.mockReturnValue({
      data: [ZENDESK, MONDAY, row('slack', { clientId: 'slack-client' })],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    view.rerender(
      <QueryClientProvider client={qc}>
        <ConnectorAppsPage />
      </QueryClientProvider>,
    );

    const card = screen.getByTestId('connector-app-slack');
    expect(within(card).queryByText('Unsaved')).not.toBeInTheDocument();
    // A saved row offers Delete, not Discard.
    expect(within(card).getByRole('button', { name: 'Delete' })).toBeInTheDocument();

    // …and once the row is deleted it must stay gone. The saved vendor is
    // dropped from the local draft list on success precisely so that removing
    // it later cannot resurrect a phantom "Unsaved" card for the same slug.
    mocks.useConnectorApps.mockReturnValue({
      data: [ZENDESK, MONDAY],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    view.rerender(
      <QueryClientProvider client={qc}>
        <ConnectorAppsPage />
      </QueryClientProvider>,
    );
    expect(screen.queryByTestId('connector-app-slack')).not.toBeInTheDocument();
  });

  it('clears the secret inputs after a successful save', async () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-zendesk');
    const secret = within(card).getByTestId('client-secret-zendesk');
    await userEvent.type(secret, 'rotated-secret');
    await userEvent.click(within(card).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(secret).toHaveValue(''));
  });

  it('sends enabled:false when the toggle is switched off', async () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-zendesk');
    await userEvent.click(within(card).getByRole('switch', { name: 'Enable zendesk' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
    expect(bodyOf(upsertMutate).enabled).toBe(false);
    // Toggling enabled must not drag the untouched clientId/redirectUri along.
    expect(Object.keys(bodyOf(upsertMutate)).sort()).toEqual(['enabled']);
  });

  it('omits an empty clientId rather than sending a blank string the API rejects', async () => {
    render(wrap(<ConnectorAppsPage />));
    const card = screen.getByTestId('connector-app-monday');
    await userEvent.clear(within(card).getByTestId('client-id-monday'));
    await userEvent.click(within(card).getByRole('switch', { name: 'Enable monday' }));
    await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
    const body = bodyOf(upsertMutate);
    expect(Object.keys(body)).not.toContain('clientId');
    expect(Object.keys(body)).not.toContain('redirectUri');
    expect(body.enabled).toBe(true);
  });

  describe('add vendor', () => {
    it('rejects a slug that does not match the vendor pattern', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'Zendesk!');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));
      expect(screen.getByTestId('new-vendor-error')).toBeInTheDocument();
      expect(screen.queryByTestId('connector-app-Zendesk!')).not.toBeInTheDocument();
    });

    it('rejects a vendor that already has a row', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'zendesk');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));
      expect(screen.getByTestId('new-vendor-error')).toHaveTextContent(
        'That vendor already has a row.',
      );
    });

    it('adds an unsaved draft card for a valid slug', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'slack');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));

      const card = screen.getByTestId('connector-app-slack');
      expect(within(card).getByText('Unsaved')).toBeInTheDocument();
      expect(within(card).getByTestId('client-id-slack')).toHaveValue('');
      // Nothing is written until Save — the draft is local only.
      expect(upsertMutate).not.toHaveBeenCalled();
    });

    it('does not PUT an empty draft', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'slack');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));
      const card = screen.getByTestId('connector-app-slack');
      expect(within(card).getByRole('button', { name: 'Save' })).toBeDisabled();
    });

    it('creates the vendor when the draft is filled in and saved', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'slack');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));

      const card = screen.getByTestId('connector-app-slack');
      await userEvent.type(within(card).getByTestId('client-id-slack'), 'slack-client');
      await userEvent.type(within(card).getByTestId('client-secret-slack'), 'slack-secret');
      await userEvent.click(within(card).getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(upsertMutate).toHaveBeenCalledTimes(1));
      expect(upsertMutate).toHaveBeenCalledWith({
        vendor: 'slack',
        body: { clientId: 'slack-client', clientSecret: 'slack-secret', enabled: true },
      });
    });

    // A draft row is synthesized by the page rather than coming from the query
    // cache, so it must keep a stable identity across re-renders: the card
    // re-syncs its inputs whenever its `app` prop is a new object, and a row
    // rebuilt every render silently discards whatever was typed the next time
    // anything else on the page changes state.
    it('keeps what was typed into a draft when the page re-renders', async () => {
      render(wrap(<ConnectorAppsPage />));
      const addInput = screen.getByTestId('new-vendor-input');
      await userEvent.type(addInput, 'slack');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));

      const card = screen.getByTestId('connector-app-slack');
      await userEvent.type(within(card).getByTestId('client-id-slack'), 'slack-client');
      await userEvent.type(within(card).getByTestId('client-secret-slack'), 'slack-secret');

      // Re-render the page from the top by touching unrelated page state.
      await userEvent.type(addInput, 'x');

      expect(within(card).getByTestId('client-id-slack')).toHaveValue('slack-client');
      expect(within(card).getByTestId('client-secret-slack')).toHaveValue('slack-secret');
    });

    it('discards a draft without calling the API', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'slack');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));

      const card = screen.getByTestId('connector-app-slack');
      await userEvent.click(within(card).getByRole('button', { name: 'Discard' }));
      expect(screen.queryByTestId('connector-app-slack')).not.toBeInTheDocument();
      expect(deleteMutate).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('asks for confirmation before deleting', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.click(within(card).getByRole('button', { name: 'Delete' }));
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(deleteMutate).not.toHaveBeenCalled();
    });

    it('deletes the vendor once confirmed', async () => {
      render(wrap(<ConnectorAppsPage />));
      const card = screen.getByTestId('connector-app-zendesk');
      await userEvent.click(within(card).getByRole('button', { name: 'Delete' }));
      await userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }),
      );
      await waitFor(() => expect(deleteMutate).toHaveBeenCalledWith('zendesk'));
    });

    it('does not offer Delete on an unsaved draft', async () => {
      render(wrap(<ConnectorAppsPage />));
      await userEvent.type(screen.getByTestId('new-vendor-input'), 'slack');
      await userEvent.click(screen.getByRole('button', { name: 'Add vendor' }));
      const card = screen.getByTestId('connector-app-slack');
      expect(within(card).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    });
  });

  describe('load states', () => {
    it('renders a loading state while the list is in flight', () => {
      mocks.useConnectorApps.mockReturnValue({
        data: undefined,
        isLoading: true,
        isError: false,
        refetch: vi.fn(),
      });
      render(wrap(<ConnectorAppsPage />));
      expect(screen.getByText('Loading connector apps…')).toBeInTheDocument();
    });

    it('renders an error state when the list fails', () => {
      mocks.useConnectorApps.mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        refetch: vi.fn(),
      });
      render(wrap(<ConnectorAppsPage />));
      expect(screen.getByText('Could not load connector apps.')).toBeInTheDocument();
    });

    it('renders an empty state when no vendor is configured', () => {
      mocks.useConnectorApps.mockReturnValue({
        data: [],
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
      });
      render(wrap(<ConnectorAppsPage />));
      expect(screen.getByText('No connector apps configured yet.')).toBeInTheDocument();
    });
  });
});
