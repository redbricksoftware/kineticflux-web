import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  ConnectorEnvironmentENUM,
  ConnectorStatusENUM,
  CredentialTestStatusENUM,
} from '@kineticflux/shared-dto/dist/shared/enums';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { CredentialModal } from '../CredentialModal';

// Mock the API client module — the hooks call into these functions directly.
vi.mock('@/api/connectors', async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return {
    ...actual,
    fetchCredentialSchema: vi.fn(),
    testCredentials: vi.fn(),
    createConnectorInstance: vi.fn(),
    updateConnectorInstanceForVendor: vi.fn(),
    listCatalog: vi.fn(),
  };
});

import {
  fetchCredentialSchema,
  testCredentials,
  createConnectorInstance,
  updateConnectorInstanceForVendor,
  listCatalog,
} from '@/api/connectors';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function makeSchema(
  overrides: Partial<{
    testable: boolean;
    fields: Array<{
      key: string;
      displayName: string;
      type: 'text' | 'password' | 'url' | 'pem' | 'file';
      required: boolean;
    }>;
  }> = {},
) {
  return {
    vendor: 'adp',
    testable: overrides.testable ?? true,
    fields: overrides.fields ?? [
      { key: 'clientId', displayName: 'Client ID', type: 'text' as const, required: true },
      { key: 'clientSecret', displayName: 'Client Secret', type: 'password' as const, required: true },
    ],
  };
}

function makeInstance(overrides: Partial<ConnectorInstanceRowDTO> = {}): ConnectorInstanceRowDTO {
  return {
    connectorInstanceId: 'inst-1',
    organizationId: 'org-1',
    connectorId: 'conn-adp',
    connectorVendor: 'adp',
    connectorDisplayName: 'ADP',
    connectorIcon: null,
    connectorStatus: ConnectorStatusENUM.GA,
    connectorAllowedAuthTypes: [],
    name: 'Existing ADP',
    secretRefId: 'secret-1',
    authType: null,
    enabled: true,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: null,
    environment: ConnectorEnvironmentENUM.PRODUCTION,
    lastTestStatus: null,
    lastTestedAt: null,
    ...overrides,
  } as ConnectorInstanceRowDTO;
}

beforeEach(() => {
  vi.clearAllMocks();
  (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
    {
      connectorId: 'conn-adp',
      vendor: 'adp',
      displayName: 'ADP',
      icon: null,
      category: 'HRIS',
      authType: 'API_KEY',
      allowedAuthTypes: ['API_KEY'],
      status: ConnectorStatusENUM.GA,
    },
  ]);
});

describe('CredentialModal', () => {
  it('renders all fields from the resolved schema', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    expect(await screen.findByLabelText(/Client ID/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Client Secret/)).toBeInTheDocument();
    // Always-present fields
    expect(screen.getByLabelText(/Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Environment/)).toBeInTheDocument();
  });

  it('shows a success chip when Test returns VERIFIED', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
    (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: CredentialTestStatusENUM.VERIFIED,
      durationMs: 100,
    });

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    const clientId = await screen.findByLabelText(/Client ID/);
    fireEvent.change(clientId, { target: { value: 'cid' } });
    fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'csec' } });

    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    await waitFor(() => {
      expect(testCredentials).toHaveBeenCalledWith('org-1', 'adp', {
        clientId: 'cid',
        clientSecret: 'csec',
      });
    });
    await screen.findByText(/Authenticated/);
  });

  it('shows a failure chip with the reason when Test fails', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
    (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: CredentialTestStatusENUM.FAILED,
      durationMs: 100,
      reason: 'Bad creds',
    });

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    const clientId = await screen.findByLabelText(/Client ID/);
    fireEvent.change(clientId, { target: { value: 'cid' } });
    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    await screen.findByText(/Bad creds/);
  });

  it('CREATE mode: Save calls createConnectorInstance with the assembled body and fires onSaved', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
    const created = makeInstance({ connectorInstanceId: 'new-inst', name: 'My ADP' });
    (createConnectorInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce(created);
    const onSaved = vi.fn();

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={onSaved}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'My ADP' } });
    fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });
    fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'csec' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(createConnectorInstance).toHaveBeenCalledTimes(1));
    const [orgArg, bodyArg] = (createConnectorInstance as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(orgArg).toBe('org-1');
    expect(bodyArg).toMatchObject({
      connectorId: 'conn-adp',
      name: 'My ADP',
      environment: ConnectorEnvironmentENUM.PRODUCTION,
      credsJson: { clientId: 'cid', clientSecret: 'csec' },
    });
    expect(onSaved).toHaveBeenCalledWith(created);
  });

  it('EDIT mode with all secret fields blank and a non-secret changed: patch includes credsJsonPatch (not credsJson)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
    const updated = makeInstance({ name: 'Existing ADP (renamed)' });
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(updated);

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="edit"
        existingInstance={makeInstance()}
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    // Touch a non-secret field (clientId is required text type — not a secret).
    fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'new-client-id' } });
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Existing ADP (renamed)' } });
    // Leave Client Secret (password field) blank — no secret rotation.

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0];
    // No full rotation — credsJson must NOT be present
    expect(patchArg).not.toHaveProperty('credsJson');
    // Non-secret field is sent as a partial patch
    expect(patchArg).toHaveProperty('credsJsonPatch');
    expect(patchArg.credsJsonPatch).toEqual({ clientId: 'new-client-id' });
    expect(patchArg).toMatchObject({ name: 'Existing ADP (renamed)' });
  });

  it('EDIT mode with at least one secret field filled: patch includes a full credsJson', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
    const updated = makeInstance();
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(updated);

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="edit"
        existingInstance={makeInstance()}
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'newcid' } });
    fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'newsec' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(patchArg).toHaveProperty('credsJson');
    expect(patchArg.credsJson).toEqual({ clientId: 'newcid', clientSecret: 'newsec' });
  });

  it('noDialogShell=true: does not render its own Dialog wrapper, still renders body + footer', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
        noDialogShell
      />,
      { wrapper },
    );

    // Body fields are still rendered.
    await screen.findByLabelText(/Client ID/);
    expect(screen.getByLabelText(/Name/)).toBeInTheDocument();
    // Footer actions are still rendered.
    expect(screen.getByRole('button', { name: /^Save$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Cancel$/i })).toBeInTheDocument();
    // The modal must NOT render its own Radix dialog (caller hosts it).
    // Radix Dialog mounts an element with role="dialog" on DialogContent.
    // Filter out any unrelated dialogs by scoping to this rendered tree —
    // there should be ZERO dialog roles here because the test renders only
    // the CredentialModal output.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('noDialogShell=true: renders an in-body title by default', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
        noDialogShell
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    expect(screen.getByRole('heading', { name: /New adp connection/i })).toBeInTheDocument();
  });

  it('noDialogShell=true with hideHeader=true: suppresses the in-body title', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
        noDialogShell
        hideHeader
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    expect(screen.queryByRole('heading', { name: /New adp connection/i })).not.toBeInTheDocument();
  });

  it('EDIT mode — user changes nothing in field grid: neither credsJson nor credsJsonPatch sent', async () => {
    // Use a schema where the ONLY required field is a secret (so Save is not blocked
    // by an empty required non-secret field when the user touches nothing).
    const secretOnlySchema = makeSchema({
      fields: [
        { key: 'apiKey', displayName: 'API Key', type: 'password' as const, required: true },
      ],
    });
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(secretOnlySchema);
    const updated = makeInstance({ name: 'Existing ADP (renamed)' });
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(updated);

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="edit"
        existingInstance={makeInstance()}
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/API Key/);
    // Only rename — do not touch any credential field.
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Existing ADP (renamed)' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0];
    // Neither field sent when user typed nothing in the credential grid
    expect(patchArg).not.toHaveProperty('credsJson');
    expect(patchArg).not.toHaveProperty('credsJsonPatch');
    expect(patchArg).toMatchObject({ name: 'Existing ADP (renamed)' });
  });

  it('EDIT mode — non-secret field pre-populated from existingInstance.metadata when schema loads', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

    const instanceWithMeta = makeInstance({
      metadata: { clientId: 'pre-existing-client-id' } as Record<string, unknown>,
    });

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="edit"
        existingInstance={instanceWithMeta}
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    // Wait for schema to load and pre-fill to apply
    const clientIdInput = await screen.findByLabelText(/Client ID/);
    await waitFor(() => {
      expect((clientIdInput as HTMLInputElement).value).toBe('pre-existing-client-id');
    });

    // Secret field (password type) must remain blank — never prefilled
    const clientSecretInput = screen.getByLabelText(/Client Secret/);
    expect((clientSecretInput as HTMLInputElement).value).toBe('');
  });

  it('renders a file input + Upload button for pem/file field types (not a text input)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      makeSchema({
        fields: [
          { key: 'pemKey', displayName: 'Private Key', type: 'pem' as const, required: true },
        ],
      }),
    );

    render(
      <CredentialModal
        vendor="adp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByText(/Private Key/);
    // The bound input for this field should be a file input, NOT a text/url/password input.
    const boundInput = screen.getByLabelText(/Private Key/);
    expect(boundInput).toBeInstanceOf(HTMLInputElement);
    expect((boundInput as HTMLInputElement).type).toBe('file');
    // Upload affordance exists.
    expect(screen.getByRole('button', { name: /Upload file/i })).toBeInTheDocument();
  });
});
