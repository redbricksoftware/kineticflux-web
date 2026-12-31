import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  ConnectorEnvironmentENUM,
  ConnectorStatusENUM,
  CredentialTestStatusENUM,
} from '@kineticflux/shared-dto/enums/index';
import type { CredentialFieldDTO } from '@kineticflux/shared-dto/connectors/credential-schema.dto';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { useAlertStore } from '@/stores/alertStore';
import { CredentialModal, MAX_CREDENTIAL_FILE_BYTES } from '../CredentialModal';

// Mock the API client module — the hooks call into these functions directly.
vi.mock('@/api/connectors', async (orig) => {
  const actual = (await orig()) as Record<string, unknown>;
  return {
    ...actual,
    fetchCredentialSchema: vi.fn(),
    testCredentials: vi.fn(),
    testCredentialsForInstance: vi.fn(),
    createConnectorInstance: vi.fn(),
    updateConnectorInstanceForVendor: vi.fn(),
    listCatalog: vi.fn(),
  };
});

import {
  fetchCredentialSchema,
  testCredentials,
  testCredentialsForInstance,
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

type TestField = {
  key: string;
  displayName: string;
  type: CredentialFieldDTO['type'];
  required: boolean;
  options?: Array<{ value: string; label: string }>;
  requiredWhen?: { fieldKey: string; equals: string | string[] };
};

function makeSchema(
  overrides: Partial<{
    testable: boolean;
    fields: TestField[];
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

/** SFTP-style schema with a select discriminator and conditional fields */
function makeSftpSchema() {
  return {
    vendor: 'sftp',
    testable: true,
    fields: [
      { key: 'host', displayName: 'Host', type: 'text' as const, required: true },
      { key: 'username', displayName: 'Username', type: 'text' as const, required: true },
      {
        key: 'authMode',
        displayName: 'Auth Mode',
        type: 'select' as const,
        required: true,
        options: [
          { value: 'password', label: 'Password' },
          { value: 'ssh_key', label: 'SSH Private Key' },
        ],
      },
      {
        key: 'password',
        displayName: 'Password',
        type: 'password' as const,
        required: false,
        requiredWhen: { fieldKey: 'authMode', equals: 'password' },
      },
      {
        key: 'privateKey',
        displayName: 'Private Key (PEM)',
        type: 'pem' as const,
        required: false,
        requiredWhen: { fieldKey: 'authMode', equals: ['ssh_key'] },
        accept: ['.pem', '.key'],
      },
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
    const [orgArg, bodyArg] = (createConnectorInstance as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(orgArg).toBe('org-1');
    expect(bodyArg).toMatchObject({
      connectorId: 'conn-adp',
      name: 'My ADP',
      environment: ConnectorEnvironmentENUM.PRODUCTION,
      credsJson: { clientId: 'cid', clientSecret: 'csec' },
      // #7b regression: the create body carries the connector's authType (from the
      // catalog when the schema has no explicit authType discriminator field). svc
      // rejects creates of multi-auth connectors (slack, zendesk, generic_http)
      // without it. adp's catalog authType is API_KEY — same shape as slack BOT_TOKEN.
      authType: 'API_KEY',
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
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0]!;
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
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(patchArg).toHaveProperty('credsJson');
    expect(patchArg.credsJson).toEqual({ clientId: 'newcid', clientSecret: 'newsec' });
  });

  // CONNSAVE-SSRF T6 seeded `lastTestStatus` from the existing instance to fix the
  // badge, but the SAME state variable is what the edit-mode PATCH sends — so
  // rotating a secret without re-testing re-asserted a stale VERIFIED (svc does
  // NOT clear the field on a credsJson change; it applies whatever we send).
  // W4.4 review #34: display state and save-payload state must be separate.
  describe('stale test-status on rotation (W4.4 review #34)', () => {
    const verifiedInstance = () =>
      makeInstance({
        lastTestStatus: CredentialTestStatusENUM.VERIFIED,
        lastTestedAt: '2026-01-01T00:00:00.000Z',
      });

    it('still seeds the badge from a previously-VERIFIED instance', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={verifiedInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client ID/);
      expect(screen.getByText(/Authenticated/)).toBeInTheDocument();
    });

    it('does NOT re-assert the stale status when a secret is rotated without re-testing', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={verifiedInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client Secret/);
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });
      // Paste a new (untested) API key, then Save without clicking Test.
      fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'rotated' } });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      // The rotation itself must still go through…
      expect(patchArg.credsJson).toEqual({ clientId: 'cid', clientSecret: 'rotated' });
      // …but the untested status must not ride along, so svc keeps ownership.
      expect(patchArg).not.toHaveProperty('lastTestStatus');
      expect(patchArg).not.toHaveProperty('lastTestedAt');
    });

    it('DOES send a status produced by a fresh in-modal Test', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        status: CredentialTestStatusENUM.FAILED,
        durationMs: 10,
        reason: 'Bad creds',
      });
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={verifiedInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client Secret/);
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });
      fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'rotated' } });
      fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));
      await screen.findByText(/Bad creds/);

      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      expect(patchArg.lastTestStatus).toBe(CredentialTestStatusENUM.FAILED);
      expect(patchArg).toHaveProperty('lastTestedAt');
    });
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
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0]!;
    // Neither field sent when user typed nothing in the credential grid
    expect(patchArg).not.toHaveProperty('credsJson');
    expect(patchArg).not.toHaveProperty('credsJsonPatch');
    expect(patchArg).toMatchObject({ name: 'Existing ADP (renamed)' });
  });

  // ── bug #23: dirty-field detection avoids spurious SecretRef rotation ────
  //
  // When opening Edit mode, non-secret fields are pre-filled from
  // existingInstance.metadata. Previously, handleSave would send ALL visible
  // non-secret fields in credsJsonPatch on every edit — even when the user
  // only changed the Name and left every credential field at its prefilled
  // value. For connectors with a `requiredWhen`-based discriminator (e.g.
  // SFTP's authMode), svc detects the discriminator key in the patch and
  // forces a full SecretRef rotation regardless of whether the value changed.
  //
  // Fix: compare coerced current values against the initial coerced snapshot
  // and only include fields that actually changed.

  it('EDIT mode: Name-only change sends NO credsJsonPatch when cred fields are prefilled but untouched', async () => {
    // Use SFTP schema (has authMode discriminator) to exercise the bug path.
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());
    (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        connectorId: 'conn-sftp',
        vendor: 'sftp',
        displayName: 'SFTP',
        icon: null,
        category: 'Storage',
        authType: 'API_KEY',
        allowedAuthTypes: ['API_KEY'],
        status: ConnectorStatusENUM.GA,
      },
    ]);
    const updated = makeInstance({ connectorInstanceId: 'inst-sftp', connectorVendor: 'sftp', name: 'SFTP Renamed' });
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(updated);

    const sftpInstance = makeInstance({
      connectorInstanceId: 'inst-sftp',
      connectorId: 'conn-sftp',
      connectorVendor: 'sftp',
      name: 'SFTP Original',
      // host, username, authMode are in metadata (non-secret, mirrored by svc)
      metadata: {
        host: 'sftp.example.com',
        username: 'sftpuser',
        authMode: 'password',
      } as Record<string, unknown>,
    });

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="edit"
        existingInstance={sftpInstance}
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    // Wait for schema + prefill to settle.
    await screen.findByDisplayValue('sftpuser');

    // Change ONLY the Name — leave every credential field at its prefilled value.
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'SFTP Renamed' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0]!;
    // No credential fields changed → neither credsJson nor credsJsonPatch should be present.
    expect(patchArg).not.toHaveProperty('credsJson');
    expect(patchArg).not.toHaveProperty('credsJsonPatch');
    expect(patchArg).toMatchObject({ name: 'SFTP Renamed' });
  });

  it('EDIT mode: typing a new secret still sends credsJson (full-rotation path unaffected)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());
    (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        connectorId: 'conn-sftp',
        vendor: 'sftp',
        displayName: 'SFTP',
        icon: null,
        category: 'Storage',
        authType: 'API_KEY',
        allowedAuthTypes: ['API_KEY'],
        status: ConnectorStatusENUM.GA,
      },
    ]);
    const updated = makeInstance({ connectorInstanceId: 'inst-sftp', connectorVendor: 'sftp' });
    (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(updated);

    const sftpInstance = makeInstance({
      connectorInstanceId: 'inst-sftp',
      connectorId: 'conn-sftp',
      connectorVendor: 'sftp',
      name: 'SFTP Original',
      metadata: {
        host: 'sftp.example.com',
        username: 'sftpuser',
        authMode: 'password',
      } as Record<string, unknown>,
    });

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="edit"
        existingInstance={sftpInstance}
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    // Wait for schema + prefill — authMode='password' makes the Password field appear.
    await screen.findByDisplayValue('sftpuser');
    await waitFor(() => expect(screen.getByLabelText(/^Password/)).toBeInTheDocument());

    // Type a new password (secret field) → should trigger the full-rotation path.
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'newpassword' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
    const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock.calls[0]!;
    // Secret was typed → full rotation: credsJson present (not credsJsonPatch).
    expect(patchArg).toHaveProperty('credsJson');
    expect(patchArg.credsJson).toMatchObject({
      host: 'sftp.example.com',
      username: 'sftpuser',
      authMode: 'password',
      password: 'newpassword',
    });
    expect(patchArg).not.toHaveProperty('credsJsonPatch');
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

  // ── select field + requiredWhen tests ─────────────────────────────────────

  it('select field: renders a <select> element with all defined options', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    // Wait for schema to load
    await screen.findByLabelText(/Auth Mode/);
    const select = screen.getByLabelText(/Auth Mode/);
    expect(select.tagName).toBe('SELECT');
    expect(screen.getByRole('option', { name: 'Password' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'SSH Private Key' })).toBeInTheDocument();
  });

  it('requiredWhen: conditional field is hidden when discriminator does not match', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Auth Mode/);
    // No auth mode selected yet — both conditional fields should be hidden
    expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Private Key/)).not.toBeInTheDocument();
  });

  it('requiredWhen: conditional field appears when discriminator matches', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    const authModeSelect = await screen.findByLabelText(/Auth Mode/);
    // Select 'password' → Password field should appear
    fireEvent.change(authModeSelect, { target: { value: 'password' } });
    expect(await screen.findByLabelText(/^Password/)).toBeInTheDocument();
    // Private Key should still be hidden (condition requires 'ssh_key')
    expect(screen.queryByLabelText(/Private Key/)).not.toBeInTheDocument();

    // Now switch to 'ssh_key' → Private Key appears, Password hidden
    fireEvent.change(authModeSelect, { target: { value: 'ssh_key' } });
    await waitFor(() => {
      expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
    });
    // Use label query to distinguish the "Private Key (PEM)" label from option text
    expect(screen.getByLabelText(/Private Key/)).toBeInTheDocument();
  });

  it('requiredWhen: Save button disabled until conditional required field is filled', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());
    // Catalog must carry the sftp entry, otherwise create-mode Save is held
    // disabled by the connectorId gate and this test would pass vacuously
    // regardless of the requiredWhen logic it is here to exercise.
    (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        connectorId: 'conn-sftp',
        vendor: 'sftp',
        displayName: 'SFTP',
        icon: null,
        category: 'Storage',
        authType: 'API_KEY',
        allowedAuthTypes: ['API_KEY'],
        status: ConnectorStatusENUM.GA,
      },
    ]);

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    const authModeSelect = await screen.findByLabelText(/Auth Mode/);
    const saveBtn = screen.getByRole('button', { name: /^Save$/i });

    // Fill required static fields
    fireEvent.change(screen.getByLabelText(/Host/), { target: { value: 'example.com' } });
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'admin' } });
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'My SFTP' } });

    // Select password mode — Save should remain disabled (Password field now required but empty)
    fireEvent.change(authModeSelect, { target: { value: 'password' } });
    await waitFor(() => expect(screen.getByLabelText(/^Password/)).toBeInTheDocument());
    expect(saveBtn).toBeDisabled();

    // Fill the conditional password field — Save should become enabled
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'secret123' } });
    await waitFor(() => expect(saveBtn).not.toBeDisabled());
  });

  it('requiredWhen: submit payload includes discriminator + active conditional fields, excludes hidden ones', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());
    const created = makeInstance({ connectorInstanceId: 'new-sftp', name: 'My SFTP', connectorVendor: 'sftp' });
    (createConnectorInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce(created);
    (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        connectorId: 'conn-sftp',
        vendor: 'sftp',
        displayName: 'SFTP',
        icon: null,
        category: 'Storage',
        authType: 'API_KEY',
        allowedAuthTypes: ['API_KEY'],
        status: ConnectorStatusENUM.GA,
      },
    ]);
    const onSaved = vi.fn();

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={onSaved}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Auth Mode/);
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'My SFTP' } });
    fireEvent.change(screen.getByLabelText(/Host/), { target: { value: 'sftp.example.com' } });
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'user' } });
    fireEvent.change(screen.getByLabelText(/Auth Mode/), { target: { value: 'password' } });
    await waitFor(() => expect(screen.getByLabelText(/^Password/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'secret' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(createConnectorInstance).toHaveBeenCalledTimes(1));
    const [, bodyArg] = (createConnectorInstance as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(bodyArg.credsJson).toMatchObject({
      host: 'sftp.example.com',
      username: 'user',
      authMode: 'password',
      password: 'secret',
    });
    // privateKey is hidden (ssh_key mode not selected) — must NOT be in payload
    expect(bodyArg.credsJson).not.toHaveProperty('privateKey');
  });

  // ── number field type (Task 8) ────────────────────────────────────────────
  //
  // SFTP's `port` field is `type: 'number'` (Task 2 landed this in runner).
  // The modal must:
  //   1. Render the field as `<input type="number">` so mobile keyboards are
  //      numeric and the browser blocks non-digit input.
  //   2. Coerce the submitted value to Number before calling the API — both
  //      for the Save path (credsJson) and the Test path (fields). svc rejects
  //      string-typed numbers in Task 4's validateMetadataPatch.

  /** SFTP-style schema with a numeric `port` field for Task 8 coverage. */
  function makeSftpSchemaWithPort() {
    return {
      vendor: 'sftp',
      testable: true,
      fields: [
        { key: 'host', displayName: 'Host', type: 'text' as const, required: true },
        { key: 'port', displayName: 'Port', type: 'number' as const, required: false },
        { key: 'username', displayName: 'Username', type: 'text' as const, required: true },
        { key: 'password', displayName: 'Password', type: 'password' as const, required: true },
      ],
    };
  }

  it('takes the text of a type:number field and coerces it to Number on Save', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      makeSftpSchemaWithPort(),
    );
    const created = makeInstance({ connectorInstanceId: 'new-sftp', name: 'My SFTP', connectorVendor: 'sftp' });
    (createConnectorInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce(created);
    (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        connectorId: 'conn-sftp',
        vendor: 'sftp',
        displayName: 'SFTP',
        icon: null,
        category: 'Storage',
        authType: 'API_KEY',
        allowedAuthTypes: ['API_KEY'],
        status: ConnectorStatusENUM.GA,
      },
    ]);

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    const portInput = (await screen.findByLabelText(/Port/i)) as HTMLInputElement;
    expect(portInput).toHaveAttribute('inputmode', 'decimal');

    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'My SFTP' } });
    fireEvent.change(screen.getByLabelText(/Host/), { target: { value: 'sftp.example.com' } });
    fireEvent.change(portInput, { target: { value: '2222' } });
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'user' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'secret' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(createConnectorInstance).toHaveBeenCalledTimes(1));
    const [, bodyArg] = (createConnectorInstance as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(bodyArg.credsJson.port).toBe(2222);
    expect(typeof bodyArg.credsJson.port).toBe('number');
    // Non-number fields stay as strings
    expect(bodyArg.credsJson.host).toBe('sftp.example.com');
  });

  it('Test button also coerces number fields to Number', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      makeSftpSchemaWithPort(),
    );
    (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: CredentialTestStatusENUM.VERIFIED,
      durationMs: 100,
    });

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    const portInput = (await screen.findByLabelText(/Port/i)) as HTMLInputElement;
    fireEvent.change(screen.getByLabelText(/Host/), { target: { value: 'sftp.example.com' } });
    fireEvent.change(portInput, { target: { value: '22' } });
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'user' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'secret' } });

    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

    await waitFor(() => expect(testCredentials).toHaveBeenCalledTimes(1));
    const [, , fieldsArg] = (testCredentials as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(fieldsArg.port).toBe(22);
    expect(typeof fieldsArg.port).toBe('number');
    expect(fieldsArg.host).toBe('sftp.example.com');
  });

  it('number field: empty input omits the field from the payload (not 0, not NaN)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      makeSftpSchemaWithPort(),
    );
    const created = makeInstance({ connectorInstanceId: 'new-sftp', name: 'My SFTP', connectorVendor: 'sftp' });
    (createConnectorInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce(created);
    (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        connectorId: 'conn-sftp',
        vendor: 'sftp',
        displayName: 'SFTP',
        icon: null,
        category: 'Storage',
        authType: 'API_KEY',
        allowedAuthTypes: ['API_KEY'],
        status: ConnectorStatusENUM.GA,
      },
    ]);

    render(
      <CredentialModal
        vendor="sftp"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Port/i);
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'My SFTP' } });
    fireEvent.change(screen.getByLabelText(/Host/), { target: { value: 'sftp.example.com' } });
    // Leave Port blank (it is optional in this schema)
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'user' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'secret' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => expect(createConnectorInstance).toHaveBeenCalledTimes(1));
    const [, bodyArg] = (createConnectorInstance as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(bodyArg.credsJson).not.toHaveProperty('port');
  });

  // ── schema-loading skeleton (Task 9) ──────────────────────────────────────
  //
  // Race the audit identified: when the modal mounts, it reads
  // existingInstance.metadata to prefill non-secret fields. But field rendering
  // depends on the schema. If a user can type into a field BEFORE the schema
  // resolves, that keystroke beats the prefill effect (which is guarded to run
  // only when fieldValues is empty), eating the prefill silently. Fix: render a
  // skeleton until the schema is loaded — no inputs, no Save/Test buttons.

  it('disables all form inputs while the schema query is loading', async () => {
    // Return a never-resolving promise so the query stays in flight.
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      new Promise(() => {}),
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

    // No schema-driven fields render yet.
    expect(screen.queryByLabelText(/Client ID/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Client Secret/)).not.toBeInTheDocument();
    // No Name / Environment inputs either — the whole form is gated on schema.
    expect(screen.queryByLabelText(/Name/)).not.toBeInTheDocument();
    // No action buttons — the user has nothing to act on yet.
    expect(screen.queryByRole('button', { name: /^Save$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Test connection/i })).not.toBeInTheDocument();
    // Loading affordance is present and marked busy for assistive tech.
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  });

  it('typing before schema loads does NOT block prefill — prefill runs when schema resolves', async () => {
    // Hold the schema promise until we explicitly resolve it, so we can observe
    // the loading→loaded transition deterministically.
    let resolveSchema: (s: ReturnType<typeof makeSchema>) => void = () => {};
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockReturnValueOnce(
      new Promise((res) => {
        resolveSchema = res;
      }),
    );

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

    // While schema is loading there are no inputs to type into — the skeleton
    // is the entire defense against the race. Verify no Client ID input yet.
    expect(screen.queryByLabelText(/Client ID/)).not.toBeInTheDocument();

    // Now let the schema resolve.
    resolveSchema(makeSchema());

    // Once the schema arrives, the form renders with prefill already applied.
    const clientIdInput = (await screen.findByLabelText(/Client ID/)) as HTMLInputElement;
    await waitFor(() => {
      expect(clientIdInput.value).toBe('pre-existing-client-id');
    });
  });

  // ── Task 11: regression tests for fields that used to live in vault ──────
  //
  // Before the credential-pattern-polish initiative, ADP's `clientId` (a non-
  // secret text field) was being routed to vault by svc's per-vendor
  // `splitCredsJson`. When the user opened the modal in edit mode, prefill
  // read `instance.metadata` — which lacked `clientId` — so the field showed
  // empty and users had to retype it each edit. Tasks 3+4 fixed the split via
  // a schema-driven materialiser; `clientId` now lives in metadata and the
  // modal prefills it. The SFTP case also pins discriminator-driven
  // `requiredWhen` evaluation against prefilled values.
  describe('edit mode — prefill of fields that used to live in vault', () => {
    it('prefills ADP clientId from instance.metadata in edit mode', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

      const instance = makeInstance({
        connectorInstanceId: 'inst-1',
        connectorVendor: 'adp',
        // password/cert fields NOT here — they're in vault and never sent down.
        metadata: { clientId: 'visible-cid' } as Record<string, unknown>,
      });

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={instance}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      // wait for schema query to resolve
      expect(await screen.findByDisplayValue('visible-cid')).toBeInTheDocument();
    });

    it('prefills SFTP username + authMode from instance.metadata in edit mode', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSftpSchema());
      (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([
        {
          connectorId: 'conn-sftp',
          vendor: 'sftp',
          displayName: 'SFTP',
          icon: null,
          category: 'Storage',
          authType: 'API_KEY',
          allowedAuthTypes: ['API_KEY'],
          status: ConnectorStatusENUM.GA,
        },
      ]);

      const instance = makeInstance({
        connectorInstanceId: 'inst-2',
        connectorId: 'conn-sftp',
        connectorVendor: 'sftp',
        metadata: {
          host: 'sftp.example.com',
          port: 2222,
          username: 'sftpuser',
          authMode: 'password',
        } as Record<string, unknown>,
      });

      render(
        <CredentialModal
          vendor="sftp"
          orgId="org-1"
          mode="edit"
          existingInstance={instance}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('sftpuser')).toBeInTheDocument();
      expect(((await screen.findByLabelText(/Mode/i)) as HTMLSelectElement).value).toBe('password');
      // and password-mode fields are visible (requiredWhen evaluation works on prefilled discriminator)
      expect(screen.getByLabelText(/^Password/)).toBeInTheDocument();
      expect(screen.queryByLabelText(/Private Key/i)).not.toBeInTheDocument();
    });
  });

  // ── footer layout regression: long Test error must not clip Save ──────────
  //
  // Bug surfaced by manual smoke testing: when a credential test returned a
  // long failure reason (e.g. backend stack trace), the inline result chip
  // grew unbounded and pushed Save off the dialog's right edge, making it
  // unreachable. Fix wraps the footer rows + caps the chip's horizontal size
  // with whitespace-normal + break-words so it grows vertically instead.
  //
  // JSDOM does not enforce real layout, so this is a structural guard: the
  // Save button must remain in the DOM, enabled, and clickable without
  // userEvent throwing. The real visual verification is manual.
  it('Save button remains accessible when a long Test error is displayed', async () => {
    const longError =
      'Connection refused: ' +
      'extremely long error message about the connection failing '.repeat(10);
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
    (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      status: CredentialTestStatusENUM.FAILED,
      durationMs: 100,
      reason: longError,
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

    // Fill required fields so Save becomes enabled (we need to assert it is
    // reachable AND functional, not merely present-but-disabled).
    const clientId = await screen.findByLabelText(/Client ID/);
    fireEvent.change(clientId, { target: { value: 'cid' } });
    fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'csec' } });
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'My ADP' } });

    // Trigger Test → produce the long-error chip.
    fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));
    await screen.findByText(/Connection refused/i);

    // Save button must still be present, enabled, and clickable. JSDOM cannot
    // assert "visually unclipped" but it can assert the click reaches the
    // handler without the element being detached or disabled.
    const saveButton = screen.getByRole('button', { name: /^Save$/i });
    expect(saveButton).toBeInTheDocument();
    expect(saveButton).not.toBeDisabled();
    // Click should not throw. We don't assert on what fires next — the value
    // of this test is purely regression-guarding the structural invariant
    // that Save stays reachable.
    expect(() => fireEvent.click(saveButton)).not.toThrow();

    // Stronger guard: the chip lives in its own flex group, separate from the
    // action-buttons group. Walk up the DOM and assert that Save's nearest
    // flex container does NOT also contain the failure chip — they sit in
    // sibling groups, which is what keeps Save from being pushed off-screen.
    const chip = screen.getByText(/Connection refused/i);
    // The chip and Save must NOT share the same direct flex group.
    expect(chip.parentElement).not.toBe(saveButton.parentElement);
  });

  // ── helpUrl info-icon (vendor-level credential help link) ────────────────
  //
  // CredentialSchemaDTO.helpUrl is an optional URL the modal surfaces as a
  // small info icon next to the title. The link opens in a new tab and lands
  // users on a kineticflux manual section (e.g. /manual.html#credentials-s3).
  // When unset, no icon renders. Inside the noDialogShell path, the icon must
  // also appear in the in-body title.

  it('renders a help-link info icon when schema.helpUrl is set', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: '/manual.html#credentials-s3',
    });

    render(
      <CredentialModal
        vendor="s3"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    // Wait for schema-driven UI.
    await screen.findByLabelText(/Client ID/);

    const link = screen.getByRole('link', {
      name: /Help with s3 credentials \(opens in new tab\)/i,
    });
    expect(link).toHaveAttribute('href', '/manual.html#credentials-s3');
    expect(link).toHaveAttribute('target', '_blank');
    // rel must include BOTH noopener and noreferrer for target=_blank safety.
    // Single lookahead-based assertion: order-agnostic, requires both tokens
    // as whole words, fails if either is missing.
    expect(link.getAttribute('rel') ?? '').toMatch(
      /(?=.*\bnoopener\b)(?=.*\bnoreferrer\b)/,
    );

    // The lucide <Info> SVG inside the link must be aria-hidden so screen
    // readers announce only the link's aria-label (not the icon's implicit
    // role). Locks in the source-side aria-hidden="true" against regressions.
    const icon = link.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('does NOT render a help-link when schema.helpUrl is absent', async () => {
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

    await screen.findByLabelText(/Client ID/);
    expect(
      screen.queryByRole('link', { name: /Help with .* credentials/i }),
    ).not.toBeInTheDocument();
  });

  it('renders the help-link inside the dialog header (next to the title)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: '/manual.html#credentials-s3',
    });

    render(
      <CredentialModal
        vendor="s3"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);

    // The dialog title is a heading; the help link must be a descendant
    // of the same DialogTitle element so the icon sits beside the title.
    const heading = screen.getByRole('heading', { name: /New s3 connection/i });
    const link = screen.getByRole('link', { name: /Help with s3 credentials/i });
    expect(heading.contains(link)).toBe(true);
  });

  it('noDialogShell=true: help-link renders inside the in-body title heading', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: '/manual.html#credentials-s3',
    });

    render(
      <CredentialModal
        vendor="s3"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
        noDialogShell
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    const heading = screen.getByRole('heading', { name: /New s3 connection/i });
    const link = screen.getByRole('link', { name: /Help with s3 credentials/i });
    expect(heading.contains(link)).toBe(true);
    expect(link).toHaveAttribute('href', '/manual.html#credentials-s3');
  });

  // ── audit web-Vuln-3: helpUrl scheme allowlist ───────────────────────────
  //
  // schema.helpUrl is typed string|undefined in shared-dto with no scheme
  // constraint. A connector author who supplies `javascript:alert(1)` (typo,
  // mistake, or insider) would render an immediate XSS link. The modal MUST
  // skip the help icon for any URL that isn't https:, http:, or a same-origin
  // relative path starting with `/`.

  it('does NOT render help-link when helpUrl is a javascript: URL (audit web-Vuln-3)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: 'javascript:alert(1)',
    });

    render(
      <CredentialModal
        vendor="s3"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    expect(
      screen.queryByRole('link', { name: /Help with .* credentials/i }),
    ).not.toBeInTheDocument();
  });

  it('does NOT render help-link when helpUrl is a data: URL (audit web-Vuln-3)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: 'data:text/html,<script>alert(1)</script>',
    });

    render(
      <CredentialModal
        vendor="s3"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    expect(
      screen.queryByRole('link', { name: /Help with .* credentials/i }),
    ).not.toBeInTheDocument();
  });

  it('renders help-link for an https:// URL (audit web-Vuln-3)', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: 'https://docs.example.com/connectors/s3',
    });

    render(
      <CredentialModal
        vendor="s3"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
      { wrapper },
    );

    await screen.findByLabelText(/Client ID/);
    const link = screen.getByRole('link', { name: /Help with s3 credentials/i });
    expect(link).toHaveAttribute('href', 'https://docs.example.com/connectors/s3');
  });

  it('renders the visible help-link text next to the icon', async () => {
    (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ...makeSchema(),
      helpUrl: '/manual/credentials/s3.html',
    });
    render(
      <CredentialModal vendor="s3" orgId="org-1" mode="create" onClose={() => {}} onSaved={() => {}} />,
      { wrapper },
    );
    await screen.findByLabelText(/Client ID/);
    const link = screen.getByRole('link', { name: /Help with s3 credentials/i });
    expect(link).toHaveTextContent('How do I get these credentials?');
    expect(link).toHaveAttribute('href', '/manual/credentials/s3.html');
  });

  // ── bug #21: Test connection in edit mode uses vault-merge path ───────────
  //
  // Previously handleTest in edit mode posted the raw visible-form fields —
  // secret fields were blank (sentinel state), so svc returned 400 "required".
  // Fix: in edit mode, route to the instance-scoped test endpoint which loads
  // the vault and merges the caller patch on top. Users no longer need to
  // re-type every secret just to click Test.

  describe('bug #21: Test connection in edit mode', () => {
    it('EDIT mode with untouched form: Test posts empty patch to the instance-scoped endpoint', async () => {
      // Secret-only schema: the only required field is a password (never prefilled).
      // In edit mode the Test button should be enabled even with no user input.
      const secretOnlySchema = makeSchema({
        fields: [
          { key: 'apiKey', displayName: 'API Key', type: 'password' as const, required: true },
        ],
      });
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(secretOnlySchema);
      (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        status: CredentialTestStatusENUM.VERIFIED,
        durationMs: 20,
      });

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
      // Test button should be enabled even with blank secret (vault covers it)
      const testBtn = screen.getByRole('button', { name: /Test connection/i });
      expect(testBtn).not.toBeDisabled();

      fireEvent.click(testBtn);

      await waitFor(() => {
        expect(testCredentialsForInstance).toHaveBeenCalledTimes(1);
      });
      const [orgArg, vendorArg, instanceIdArg, fieldsArg] =
        (testCredentialsForInstance as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(orgArg).toBe('org-1');
      expect(vendorArg).toBe('adp');
      expect(instanceIdArg).toBe('inst-1');
      // No fields typed → empty patch
      expect(fieldsArg).toEqual({});
      // The existing create-mode endpoint must NOT have been called
      expect(testCredentials).not.toHaveBeenCalled();

      await screen.findByText(/Authenticated/);
    });

    it('EDIT mode with a new secret typed: Test posts the typed value in the patch', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        status: CredentialTestStatusENUM.VERIFIED,
        durationMs: 15,
      });

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({ metadata: { clientId: 'existing-cid' } as Record<string, unknown> })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client ID/);
      // Type a new secret
      fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'new-secret' } });

      fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

      await waitFor(() => expect(testCredentialsForInstance).toHaveBeenCalledTimes(1));
      const [, , , fieldsArg] =
        (testCredentialsForInstance as ReturnType<typeof vi.fn>).mock.calls[0]!;
      // Typed secret is in the patch; stored clientId comes from vault (not in patch)
      expect(fieldsArg).toHaveProperty('clientSecret', 'new-secret');
      // clientId is prefilled from metadata → it shows in the form but if unchanged
      // it is still sent (coerceFieldValuesForApi includes any non-empty field)
      expect(testCredentials).not.toHaveBeenCalled();
    });

    it('CREATE mode: Test still uses the existing full-credsJson endpoint (not instance-scoped)', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (testCredentials as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        status: CredentialTestStatusENUM.VERIFIED,
        durationMs: 8,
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

      await waitFor(() => expect(testCredentials).toHaveBeenCalledTimes(1));
      expect(testCredentials).toHaveBeenCalledWith('org-1', 'adp', {
        clientId: 'cid',
        clientSecret: 'csec',
      });
      // Instance-scoped endpoint must NOT be called in create mode
      expect(testCredentialsForInstance).not.toHaveBeenCalled();
    });
  });

  describe('T6b: seeds test-status badge from existingInstance on open', () => {
    it('EDIT mode: shows the FAILED badge on initial mount when existingInstance.lastTestStatus is FAILED (no Test click)', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({
            lastTestStatus: CredentialTestStatusENUM.FAILED,
            lastTestedAt: '2026-01-01T00:00:00.000Z',
          })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client ID/);
      // The badge must come from the persisted instance, not a fresh Test call.
      expect(testCredentialsForInstance).not.toHaveBeenCalled();
      expect(testCredentials).not.toHaveBeenCalled();
      await screen.findByText(/✗/);
    });

    it('EDIT mode: shows no badge on initial mount when existingInstance.lastTestStatus is null', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({ lastTestStatus: null, lastTestedAt: null })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client ID/);
      expect(screen.queryByText(/✗/)).toBeNull();
      expect(screen.queryByText(/Authenticated/)).toBeNull();
    });
  });

  // ── roulette 2026-08-12-credentialmo-1-1 ─────────────────────────────────
  // A test result only describes the exact field values that were tested.
  // W4.4 #34 stopped the PERSISTED status from riding along on a rotation; the
  // same hole remained for a status produced in-session: Test → edit → Save
  // stamped VERIFIED onto a patch carrying credentials that were never tested.
  describe('test-then-edit invalidates the session test result', () => {
    it('EDIT mode: rotating a secret AFTER a green Test does not stamp VERIFIED on the save', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        status: CredentialTestStatusENUM.VERIFIED,
        durationMs: 12,
        reason: null,
      });
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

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

      await screen.findByLabelText(/Client Secret/);
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });
      fireEvent.change(screen.getByLabelText(/Client Secret/), {
        target: { value: 'tested-secret' },
      });
      fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));
      await screen.findByText(/Authenticated/);

      // The user pastes a DIFFERENT secret and saves without re-testing.
      fireEvent.change(screen.getByLabelText(/Client Secret/), {
        target: { value: 'rotated-untested' },
      });
      // The green badge must not outlive the values it described.
      await waitFor(() => expect(screen.queryByText(/Authenticated/)).toBeNull());

      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      // The rotation itself still goes through…
      expect(patchArg.credsJson).toEqual({ clientId: 'cid', clientSecret: 'rotated-untested' });
      // …but the status of the PREVIOUS secret must not ride along with it.
      expect(patchArg).not.toHaveProperty('lastTestStatus');
      expect(patchArg).not.toHaveProperty('lastTestedAt');
    });

    it('EDIT mode: an edit after a FAILED Test does not flip the badge back to the persisted VERIFIED', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (testCredentialsForInstance as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        status: CredentialTestStatusENUM.FAILED,
        durationMs: 8,
        reason: 'Bad creds',
      });

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({
            lastTestStatus: CredentialTestStatusENUM.VERIFIED,
            lastTestedAt: '2026-01-01T00:00:00.000Z',
          })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client ID/);
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });
      fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));
      await screen.findByText(/Bad creds/);

      // Editing clears the fresh FAILED result — it must NOT uncover the stale
      // persisted VERIFIED underneath it, which would read as "this passed".
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid2' } });
      await waitFor(() => expect(screen.queryByText(/Bad creds/)).toBeNull());
      expect(screen.queryByText(/Authenticated/)).toBeNull();
    });
  });

  // ── roulette 2026-08-12-credentialmo-1-2 ─────────────────────────────────
  // The dirty-diff only walked the CURRENT inputs, and coerceFieldValuesForApi
  // drops empty strings — so a cleared prefilled field vanished from the patch
  // and svc's spread-merge kept the old value. The deletion was silently lost.
  describe('clearing a prefilled non-secret field', () => {
    const schemaWithOptionalMetadata = () =>
      makeSchema({
        fields: [
          { key: 'clientId', displayName: 'Client ID', type: 'text' as const, required: true },
          { key: 'region', displayName: 'Region', type: 'text' as const, required: false },
          { key: 'port', displayName: 'Port', type: 'number' as const, required: false },
          {
            key: 'clientSecret',
            displayName: 'Client Secret',
            type: 'password' as const,
            required: true,
          },
        ],
      });

    const prefilledInstance = () =>
      makeInstance({
        metadata: { clientId: 'cid', region: 'us-east-1', port: 8443 } as Record<string, unknown>,
      });

    // One optional field of every type the modal renders, so the clear path can
    // be asserted per TYPE rather than per field. Secret types (password/pem)
    // are here to prove they stay OUT of the removal loop — they are never
    // prefilled, so they have no stored value the modal could clear.
    const schemaWithEveryRenderedType = () =>
      makeSchema({
        fields: [
          { key: 'clientId', displayName: 'Client ID', type: 'text' as const, required: true },
          { key: 'region', displayName: 'Region', type: 'text' as const, required: false },
          { key: 'baseUrl', displayName: 'Base URL', type: 'url' as const, required: false },
          { key: 'port', displayName: 'Port', type: 'number' as const, required: false },
          {
            key: 'tier',
            displayName: 'Tier',
            type: 'select' as const,
            required: false,
            options: [
              { value: 'standard', label: 'Standard' },
              { value: 'premium', label: 'Premium' },
            ],
          },
          {
            key: 'clientSecret',
            displayName: 'Client Secret',
            type: 'password' as const,
            required: true,
          },
          { key: 'signingKey', displayName: 'Signing Key', type: 'pem' as const, required: false },
        ],
      });

    const everyTypePrefilledInstance = () =>
      makeInstance({
        metadata: {
          clientId: 'cid',
          region: 'us-east-1',
          baseUrl: 'https://api.example.com',
          port: 8443,
          tier: 'premium',
        } as Record<string, unknown>,
      });

    it('sends an explicit empty string so the stored value is actually overwritten', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithOptionalMetadata(),
      );
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={prefilledInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('us-east-1')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Region/), { target: { value: '' } });

      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      // No secret was typed, so this stays a partial patch…
      expect(patchArg).not.toHaveProperty('credsJson');
      // …and the removal is EXPRESSED. An absent key would be a no-op merge.
      expect(patchArg.credsJsonPatch).toEqual({ region: '' });
    });

    describe('together with other things', () => {
      const open = async () => {
        vi.mocked(fetchCredentialSchema).mockResolvedValueOnce(schemaWithOptionalMetadata());
        render(<CredentialModal vendor="adp" orgId="org-1" mode="edit" existingInstance={prefilledInstance()} onClose={() => {}} onSaved={() => {}} />, { wrapper });
        fireEvent.change(await screen.findByLabelText(/Region/), { target: { value: '' } });
      };

      it('is removed although a new secret was typed (web-037-07, web-038-01)', async () => {
        vi.mocked(updateConnectorInstanceForVendor).mockResolvedValueOnce(makeInstance());
        await open();
        fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'new' } });
        fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
        await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
        const patch = vi.mocked(updateConnectorInstanceForVendor).mock.calls[0]![3];
        // svc takes one of the two only.
        expect(patch).not.toHaveProperty('credsJson');
        expect(patch.credsJsonPatch).toEqual({ clientId: 'cid', port: 8443, clientSecret: 'new', region: '' });
      });

      it('is tested without the field, as it will be saved (web-037-08, web-038-02)', async () => {
        vi.mocked(testCredentialsForInstance).mockResolvedValueOnce({ status: CredentialTestStatusENUM.VERIFIED, durationMs: 1 });
        await open();
        fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));
        await waitFor(() => expect(testCredentialsForInstance).toHaveBeenCalledTimes(1));
        expect(vi.mocked(testCredentialsForInstance).mock.calls[0]![3]).toEqual({ clientId: 'cid', port: 8443, region: '' });
      });
    });

    it('leaves untouched prefilled fields out of the patch when another one is cleared', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithOptionalMetadata(),
      );
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={prefilledInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('us-east-1')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Region/), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      // clientId/port were never touched — re-sending them would look like a
      // discriminator touch to svc and force a full SecretRef rotation (bug #23).
      expect(Object.keys(patchArg.credsJsonPatch as Record<string, unknown>)).toEqual(['region']);
    });

    it('expresses a cleared NUMBER field, and the reopened modal shows it gone', async () => {
      // svc 080b8522 made '' (and null) the removal sentinel for EVERY schema
      // field type, and the merge DELETES the key rather than storing an empty
      // value. Deletion is what makes a numeric clear safe: a stored `port: ''`
      // would brick the credential at RESOLVE time, not just at save (redis's
      // materialiser parseInt's the value and throws on NaN for every run of
      // every flow using the instance). With the key gone the resolver takes
      // its documented default. Before that contract landed the modal had to
      // skip numbers entirely (roulette 2026-08-12-numfieldremov-1-1).
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithOptionalMetadata(),
      );
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance({ metadata: { clientId: 'cid', region: 'us-east-1' } as Record<string, unknown> }),
      );

      const view = render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={prefilledInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('8443')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Port/), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      // No secret was typed, so this stays a partial patch carrying only the removal.
      expect(patchArg).not.toHaveProperty('credsJson');
      expect(patchArg.credsJsonPatch).toEqual({ port: '' });

      // Round-trip: svc dropped the key, so reopening must show the field empty
      // rather than resurrecting the old value.
      view.unmount();
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithOptionalMetadata(),
      );
      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({
            metadata: { clientId: 'cid', region: 'us-east-1' } as Record<string, unknown>,
          })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );
      expect(await screen.findByDisplayValue('us-east-1')).toBeInTheDocument();
      expect((screen.getByLabelText(/Port/) as HTMLInputElement).value).toBe('');
    });

    it('keeps a number that cannot be used on the screen, and neither saves nor removes anything until it can be', async () => {
      vi.mocked(fetchCredentialSchema).mockResolvedValueOnce(schemaWithOptionalMetadata());
      vi.mocked(updateConnectorInstanceForVendor).mockResolvedValueOnce(makeInstance());
      render(<CredentialModal vendor="adp" orgId="org-1" mode="edit" existingInstance={prefilledInstance()} onClose={() => {}} onSaved={() => {}} />, { wrapper });
      expect(await screen.findByDisplayValue('8443')).toBeInTheDocument();
      const port = screen.getByLabelText(/Port/);
      const save = screen.getByRole('button', { name: /^Save$/i });

      await userEvent.type(port, '-');
      expect(port).toHaveValue('8443-');
      expect(save).toBeDisabled();
      expect(screen.getByRole('button', { name: /Test connection/i })).toBeDisabled();
      await userEvent.tab();
      expect(screen.getByRole('alert')).toHaveTextContent('This is not a number.');

      await userEvent.clear(port);
      await userEvent.type(port, '1e3');
      await userEvent.click(save);
      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      expect(vi.mocked(updateConnectorInstanceForVendor).mock.calls[0]![3].credsJsonPatch).toEqual({ port: 1000 });
    });

    it('leaves a REQUIRED number field unclearable — Save stays disabled', async () => {
      // Negative control for the removal loop. svc now 400s a required-field
      // clear by name; the modal must never produce one. allRequiredFieldsSatisfied
      // is what keeps that true, and it must keep covering numbers.
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeSchema({
          fields: [
            { key: 'clientId', displayName: 'Client ID', type: 'text' as const, required: true },
            { key: 'port', displayName: 'Port', type: 'number' as const, required: true },
            {
              key: 'clientSecret',
              displayName: 'Client Secret',
              type: 'password' as const,
              required: true,
            },
          ],
        }),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({
            metadata: { clientId: 'cid', port: 8443 } as Record<string, unknown>,
          })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('8443')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^Save$/i })).toBeEnabled();

      fireEvent.change(screen.getByLabelText(/Port/), { target: { value: '' } });

      expect(screen.getByRole('button', { name: /^Save$/i })).toBeDisabled();
      expect(updateConnectorInstanceForVendor).not.toHaveBeenCalled();
    });

    it('expresses cleared URL and SELECT fields the same way', async () => {
      // The removal loop is type-agnostic by design — one contract for every
      // field type svc accepts a sentinel for. A `select` needs no new UI to be
      // clearable: its rendered option list is prefixed with a selectable empty
      // prompt option, so choosing that IS the clear.
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithEveryRenderedType(),
      );
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={everyTypePrefilledInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('https://api.example.com')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Base URL/), { target: { value: '' } });
      fireEvent.change(screen.getByLabelText(/Tier/), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      expect(patchArg.credsJsonPatch).toEqual({ baseUrl: '', tier: '' });
    });

    it('never emits a removal sentinel for a SECRET field, even one left in metadata', async () => {
      // Secret fields render EMPTY in edit mode — blank means "keep the stored
      // value", which at the DOM level is indistinguishable from cleared. Two
      // independent guards keep them out of the removal loop: the prefill skips
      // them (so they never enter the diff baseline) and the loop walks only
      // non-secret fields. This fixture supplies the case where the FIRST one
      // is load-bearing on its own — a `clientSecret` sitting in metadata,
      // which is what schema drift leaves behind when a field changes from
      // text to password after rows were written. Resurrecting it would print
      // a stored secret into the form; clearing it would wipe the credential.
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithEveryRenderedType(),
      );
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeInstance(),
      );

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({
            metadata: {
              clientId: 'cid',
              region: 'us-east-1',
              clientSecret: 'leftover-from-a-schema-change',
            } as Record<string, unknown>,
          })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('us-east-1')).toBeInTheDocument();
      expect((screen.getByLabelText(/Client Secret/) as HTMLInputElement).value).toBe('');
      expect(screen.queryByDisplayValue('leftover-from-a-schema-change')).toBeNull();

      fireEvent.change(screen.getByLabelText(/Region/), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const [, , , patchArg] = (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mock
        .calls[0]!;
      // Only the field the user actually emptied. A blank secret is not a clear.
      expect(patchArg.credsJsonPatch).toEqual({ region: '' });
    });

    it('surfaces svc’s required-field rejection verbatim instead of a generic error', async () => {
      // The modal gates required-field clears itself, so this 400 should be
      // unreachable — but it is the server's last word on the contract, and a
      // schema/UI drift that lets one through must say WHICH field rather than
      // "Bad request".
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        schemaWithOptionalMetadata(),
      );
      (updateConnectorInstanceForVendor as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status: 400,
          data: { message: "'port' is required and cannot be cleared" },
        },
      });

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={prefilledInstance()}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      expect(await screen.findByDisplayValue('8443')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Port/), { target: { value: '' } });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalledTimes(1));
      const chip = await screen.findByText(/'port' is required and cannot be cleared/);
      expect(chip).toBeInTheDocument();
      expect(chip).toHaveAttribute('role', 'alert');
    });
  });

  // ── roulette 2026-08-12-credentialmo-1-4 ─────────────────────────────────
  // connectorId comes from the catalog query in create mode. While that query
  // is unresolved it is '' — an enabled Save fired a guaranteed-invalid POST.
  describe('create-mode Save gating on the connector catalog', () => {
    const fillCreateForm = () => {
      fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'My ADP' } });
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });
      fireEvent.change(screen.getByLabelText(/Client Secret/), { target: { value: 'csec' } });
    };

    it('keeps Save disabled while the catalog query is still in flight', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      // Never resolves — the catalog is still loading when the user finishes typing.
      (listCatalog as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));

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

      await screen.findByLabelText(/Client ID/);
      fillCreateForm();

      expect(screen.getByRole('button', { name: /^Save$/i })).toBeDisabled();
      // …and the block is explained rather than silent.
      expect(screen.getByRole('status')).toHaveTextContent(/connector/i);
    });

    it('keeps Save disabled and explains when the catalog has no entry for the vendor', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (listCatalog as ReturnType<typeof vi.fn>).mockResolvedValue([]);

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

      await screen.findByLabelText(/Client ID/);
      fillCreateForm();

      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
      expect(screen.getByRole('button', { name: /^Save$/i })).toBeDisabled();
      expect(createConnectorInstance).not.toHaveBeenCalled();
    });

    it('EDIT mode: Save is not gated on the catalog — connectorId comes from the instance', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      (listCatalog as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));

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
      fireEvent.change(screen.getByLabelText(/Client ID/), { target: { value: 'cid' } });

      expect(screen.getByRole('button', { name: /^Save$/i })).toBeEnabled();
    });
  });

  // ── roulette 2026-08-12-credentialmo-1-7 ─────────────────────────────────
  // The Save-error chip announces itself; the Test-result chips did not.
  it.each([[true], [false]])('says that the form could not be loaded, and loads it again (web-037-09, web-038-06; without a dialog of its own: %s)', async (noDialogShell) => {
    vi.mocked(fetchCredentialSchema).mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(makeSchema());
    const onClose = vi.fn();
    render(<CredentialModal vendor="adp" orgId="org-1" mode="create" onClose={onClose} onSaved={() => {}} noDialogShell={noDialogShell} hideHeader={noDialogShell} />, { wrapper });
    expect(await screen.findByRole('alert')).toHaveTextContent('The form for this connection could not be loaded.');
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('button', { name: /^Save$/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  describe('test-result chip a11y roles', () => {
    it('announces a failed Test through role="alert"', async () => {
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

      fireEvent.change(await screen.findByLabelText(/Client ID/), { target: { value: 'cid' } });
      fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Bad creds');
    });

    it('announces a verified credential through role="status"', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());

      render(
        <CredentialModal
          vendor="adp"
          orgId="org-1"
          mode="edit"
          existingInstance={makeInstance({
            lastTestStatus: CredentialTestStatusENUM.VERIFIED,
            lastTestedAt: '2026-01-01T00:00:00.000Z',
          })}
          onClose={() => {}}
          onSaved={() => {}}
        />,
        { wrapper },
      );

      await screen.findByLabelText(/Client ID/);
      expect(screen.getByRole('status')).toHaveTextContent(/Authenticated/);
    });
  });

  // ── folded in from the removed sibling suite (roulette 2026-08-12-credentialmo-1-5)
  // These four cases used to live in a same-named hook-mocked file next to the
  // component; they are the only coverage for the Test-rejection path, the
  // autofill hardening, and both file-upload guards.
  describe('Test failure surfaced from a rejected request', () => {
    it('surfaces the server 422 detail in the failure chip instead of swallowing it', async () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(makeSchema());
      // svc rejects the test connection with a structured 422. The isAxiosError
      // flag is required so messageFor() can reach into the body.
      (testCredentials as ReturnType<typeof vi.fn>).mockRejectedValueOnce({
        isAxiosError: true,
        response: { status: 422, data: { message: 'Invalid API key for region us-east-1' } },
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

      fireEvent.change(await screen.findByLabelText(/Client ID/), { target: { value: 'bad' } });
      fireEvent.click(screen.getByRole('button', { name: /Test connection/i }));

      expect(await screen.findByText(/Invalid API key for region us-east-1/)).toBeInTheDocument();
    });
  });

  describe('credential field autofill hardening', () => {
    it('marks secret fields new-password and non-secret fields off', async () => {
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

      // A connector secret is not the user's account password — autofilling a
      // saved login here would leak the user's credential into a vendor field.
      const secret = await screen.findByLabelText(/Client Secret/);
      expect(secret).toHaveAttribute('autocomplete', 'new-password');
      expect(screen.getByLabelText(/Client ID/)).toHaveAttribute('autocomplete', 'off');
    });
  });

  describe('credential file upload guards', () => {
    beforeEach(() => {
      useAlertStore.setState({ alerts: [] });
    });

    const renderPemModal = () => {
      (fetchCredentialSchema as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        makeSchema({
          fields: [
            { key: 'cert', displayName: 'Certificate', type: 'pem' as const, required: true },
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
    };

    const fileInput = () => document.getElementById('cred-field-cert') as HTMLInputElement;

    it('rejects an oversized file with a toast naming the configured cap, and never reads it', async () => {
      renderPemModal();
      await waitFor(() => expect(fileInput()).toBeTruthy());

      const big = new File(['x'], 'big.pem', { type: 'application/x-pem-file' });
      // jsdom derives size from content length — stub it past the cap.
      Object.defineProperty(big, 'size', { value: MAX_CREDENTIAL_FILE_BYTES + 1 });
      const textSpy = vi.spyOn(big, 'text');

      fireEvent.change(fileInput(), { target: { files: [big] } });

      await waitFor(() => {
        const errors = useAlertStore.getState().alerts.filter((a) => a.variant === 'error');
        expect(errors).toHaveLength(1);
        // The cap in the copy must track the constant, not a hardcoded literal.
        expect(errors[0]!.title).toContain(`${MAX_CREDENTIAL_FILE_BYTES / 1024} KB`);
      });
      expect(textSpy).not.toHaveBeenCalled();
      expect(screen.queryByText('big.pem')).toBeNull();
    });

    it('catches a file.text() rejection with a localized toast and does not set the filename', async () => {
      renderPemModal();
      await waitFor(() => expect(fileInput()).toBeTruthy());

      const f = new File(['cert-bytes'], 'cert.pem', { type: 'application/x-pem-file' });
      Object.defineProperty(f, 'size', { value: 10 });
      vi.spyOn(f, 'text').mockRejectedValue(new Error('read error'));

      fireEvent.change(fileInput(), { target: { files: [f] } });

      await waitFor(() => {
        const alerts = useAlertStore.getState().alerts;
        expect(alerts.some((a) => a.variant === 'error' && /could not read/i.test(a.title))).toBe(
          true,
        );
      });
      expect(screen.queryByText('cert.pem')).toBeNull();
    });
  });

  describe('a connection whose auth type is a field of the form (web-037-01)', () => {
    const when = (equals: string) => ({ fieldKey: 'authType', equals });
    const schema = {
      vendor: 'generic_http',
      testable: false,
      fields: [
        { key: 'authType', displayName: 'Auth Type', type: 'select' as const, required: true, options: ['NONE', 'BEARER', 'API_KEY'].map((value) => ({ value, label: value })) },
        { key: 'token', displayName: 'Bearer Token', type: 'password' as const, required: false, requiredWhen: when('BEARER') },
        { key: 'headerName', displayName: 'Header Name', type: 'text' as const, required: false, requiredWhen: when('API_KEY') },
        { key: 'value', displayName: 'Key Value', type: 'password' as const, required: false, requiredWhen: when('API_KEY') },
      ],
    };
    const save = () => screen.getByRole('button', { name: /^save/i });
    async function open() {
      vi.mocked(fetchCredentialSchema).mockResolvedValueOnce(schema as never);
      const existing = makeInstance({ connectorVendor: 'generic_http', authType: 'BEARER' as never, metadata: null });
      vi.mocked(updateConnectorInstanceForVendor).mockResolvedValueOnce(existing);
      render(<CredentialModal vendor="generic_http" orgId="org-1" mode="edit" existingInstance={existing} onClose={() => {}} onSaved={() => {}} />, { wrapper });
      return (await screen.findByLabelText(/Auth Type/)) as HTMLSelectElement;
    }
    const sent = async () => {
      fireEvent.click(save());
      await waitFor(() => expect(updateConnectorInstanceForVendor).toHaveBeenCalled());
      return vi.mocked(updateConnectorInstanceForVendor).mock.calls[0]!.at(-1);
    };

    it('shows the type it has, so that it can be renamed without touching the credentials', async () => {
      expect((await open()).value).toBe('BEARER');
      fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Other' } });
      const body = await sent();
      expect(body).toMatchObject({ name: 'Other' });
      expect(body).not.toHaveProperty('credsJson');
      expect(body).not.toHaveProperty('credsJsonPatch');
    });

    it('can be changed to no authentication: svc takes a new type only with all credentials', async () => {
      fireEvent.change(await open(), { target: { value: 'NONE' } });
      expect(await sent()).toMatchObject({ credsJson: { authType: 'NONE' } });
    });

    it('asks for the secret of the new type, since there is none to keep', async () => {
      fireEvent.change(await open(), { target: { value: 'API_KEY' } });
      fireEvent.change(screen.getByLabelText(/Header Name/), { target: { value: 'X-Key' } });
      expect(save()).toBeDisabled();
      fireEvent.change(screen.getByLabelText(/Key Value/), { target: { value: 'v' } });
      expect(await sent()).toMatchObject({ credsJson: { authType: 'API_KEY', headerName: 'X-Key', value: 'v' } });
    });

    it('titles a new generic_http connection "New HTTP connection"', async () => {
      vi.mocked(fetchCredentialSchema).mockResolvedValueOnce(schema as never);
      render(<CredentialModal vendor="generic_http" orgId="org-1" mode="create" onClose={() => {}} onSaved={() => {}} />, { wrapper });
      expect(await screen.findByRole('heading', { name: 'New HTTP connection' })).toBeInTheDocument();
    });
  });
});
