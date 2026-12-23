import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { FormPromptBlock } from '../FormPromptBlock';
import * as api from '../../../../api/assist';
import type * as connectorsApi from '@/api/connectors';
import { makeAxiosError } from '@/test/makeAxiosError';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

vi.mock('../../../../api/assist', async () => {
  const real =
    await vi.importActual<typeof api>('../../../../api/assist');
  return { ...real, postSecretFromForm: vi.fn() };
});

const submitFormMock = vi.fn();
vi.mock('../../hooks/useAssistStream', () => ({
  useAssistStream: () => ({ submitForm: submitFormMock, sendUserText: vi.fn() }),
}));

vi.mock('@/api/connectors', async () => {
  const real = await vi.importActual<typeof connectorsApi>('@/api/connectors');
  return {
    ...real,
    fetchCredentialSchema: vi.fn().mockResolvedValue({
      vendor: 'adp',
      testable: true,
      helpUrl: '/manual/credentials/adp.html',
      fields: [],
    }),
  };
});

vi.mock('@/api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({
    data: [
      {
        connectorInstanceId: 'ci-prod',
        organizationId: 'org-1',
        connectorId: 'conn-s3',
        connectorVendor: 's3',
        connectorDisplayName: 'AWS S3',
        connectorIcon: null,
        connectorStatus: 'GA',
        name: 'Production S3',
        secretRefId: null,
        enabled: true,
        lastUsedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        createdBy: null,
      },
      {
        connectorInstanceId: 'ci-staging',
        organizationId: 'org-1',
        connectorId: 'conn-s3',
        connectorVendor: 's3',
        connectorDisplayName: 'AWS S3',
        connectorIcon: null,
        connectorStatus: 'GA',
        name: 'Staging S3',
        secretRefId: null,
        enabled: true,
        lastUsedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        createdBy: null,
      },
      {
        connectorInstanceId: 'ci-slack',
        organizationId: 'org-1',
        connectorId: 'conn-slack',
        connectorVendor: 'slack',
        connectorDisplayName: 'Slack',
        connectorIcon: null,
        connectorStatus: 'GA',
        name: 'Prod Slack',
        secretRefId: null,
        enabled: true,
        lastUsedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        createdBy: null,
      },
    ],
    isLoading: false,
  }),
}));

describe('FormPromptBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a text input + secret input + submit button', () => {
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          title: 'Slack',
          fields: [
            { name: 'channel', label: 'Channel', kind: 'text', required: true },
            { name: 'apiKey', label: 'API Key', kind: 'secret', required: true },
          ],
        }}
      />,
      { wrapper },
    );
    expect(screen.getByLabelText(/channel/i)).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText(/api key/i)).toHaveAttribute('type', 'password');
  });

  it('on submit, POSTs secret to /secrets/from-form, replaces with variableName, calls submitForm', async () => {
    (
      api.postSecretFromForm as unknown as {
        mockResolvedValueOnce: (v: unknown) => void;
      }
    ).mockResolvedValueOnce({ variableName: 'KF_VAR_apiKey_xyz' });
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          fields: [
            { name: 'channel', label: 'Channel', kind: 'text', required: true },
            { name: 'apiKey', label: 'API Key', kind: 'secret', required: true },
          ],
        }}
      />,
      { wrapper },
    );
    await userEvent.type(screen.getByLabelText(/channel/i), '#general');
    await userEvent.type(
      screen.getByLabelText(/api key/i),
      'plaintext-secret-xyz',
    );
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() =>
      expect(api.postSecretFromForm).toHaveBeenCalledWith(
        'org-1',
        'flow-1',
        expect.objectContaining({ secretValue: 'plaintext-secret-xyz' }),
      ),
    );
    await waitFor(() =>
      expect(submitFormMock).toHaveBeenCalledWith('c-1', {
        channel: '#general',
        apiKey: { variableName: 'KF_VAR_apiKey_xyz' },
      }),
    );
  });

  it('reads a secret from an uploaded file (preserving newlines) and POSTs the file content', async () => {
    (
      api.postSecretFromForm as unknown as { mockResolvedValueOnce: (v: unknown) => void }
    ).mockResolvedValueOnce({ variableName: 'KF_VAR_certificate_pem_xyz' });
    const { container } = render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          fields: [{ name: 'certificatePem', label: 'Client Certificate', kind: 'secret', required: true }],
        }}
      />,
      { wrapper },
    );
    // The upload affordance is offered for secret fields (paste mangles PEM newlines).
    expect(screen.getByRole('button', { name: /upload a file/i })).toBeInTheDocument();

    const pem = '-----BEGIN CERTIFICATE-----\nLINE1\nLINE2\n-----END CERTIFICATE-----';
    const file = new File([pem], 'apic-cert.pem', { type: 'application/x-pem-file' });
    // jsdom's File.text() is not always implemented — stub it deterministically.
    Object.defineProperty(file, 'text', { value: () => Promise.resolve(pem) });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    // Filename chip confirms the file was loaded (input is hidden behind it now).
    expect(await screen.findByText('apic-cert.pem')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() =>
      expect(api.postSecretFromForm).toHaveBeenCalledWith(
        'org-1',
        'flow-1',
        expect.objectContaining({ fieldName: 'certificatePem', secretValue: pem }),
      ),
    );
  });

  it('attempts every secret field; a failed field shows the server message inline, and submitForm is withheld', async () => {
    const post = api.postSecretFromForm as unknown as {
      mockRejectedValueOnce: (v: unknown) => void;
      mockResolvedValueOnce: (v: unknown) => void;
    };
    post.mockRejectedValueOnce(makeAxiosError(400, { message: 'Secret exceeds 64,000 characters' }));
    post.mockResolvedValueOnce({ variableName: 'KF_VAR_two' });
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          fields: [
            { name: 'clientId', label: 'Client ID', kind: 'secret', required: true },
            { name: 'clientSecret', label: 'Client Secret', kind: 'secret', required: true },
          ],
        }}
      />,
      { wrapper },
    );
    await userEvent.type(screen.getByLabelText(/client id/i), 'aaa');
    await userEvent.type(screen.getByLabelText(/client secret/i), 'bbb');
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));

    // Try-all: both fields were attempted, not stop-on-first.
    await waitFor(() => expect(api.postSecretFromForm).toHaveBeenCalledTimes(2));
    // The failed field surfaces the server's message, not the axios generic.
    expect(screen.getByText(/secret exceeds 64,000 characters/i)).toBeInTheDocument();
    // submitForm is withheld while any field errored.
    expect(submitFormMock).not.toHaveBeenCalled();
  });

  it('on retry, reuses already-saved fields and calls submitForm once all are saved', async () => {
    const post = api.postSecretFromForm as unknown as {
      mockRejectedValueOnce: (v: unknown) => void;
      mockResolvedValueOnce: (v: unknown) => void;
    };
    // First submit: clientId fails, clientSecret saves.
    post.mockRejectedValueOnce(makeAxiosError(500));
    post.mockResolvedValueOnce({ variableName: 'KF_VAR_secret' });
    // Retry: clientId now saves; clientSecret must NOT be POSTed again.
    post.mockResolvedValueOnce({ variableName: 'KF_VAR_id' });
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{
          fields: [
            { name: 'clientId', label: 'Client ID', kind: 'secret', required: true },
            { name: 'clientSecret', label: 'Client Secret', kind: 'secret', required: true },
          ],
        }}
      />,
      { wrapper },
    );
    await userEvent.type(screen.getByLabelText(/client id/i), 'aaa');
    await userEvent.type(screen.getByLabelText(/client secret/i), 'bbb');
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(api.postSecretFromForm).toHaveBeenCalledTimes(2));
    expect(submitFormMock).not.toHaveBeenCalled();

    // svc would keep the first value, so the saved field takes no other (web-025-05).
    expect(screen.getByLabelText(/client secret/i)).toBeDisabled();
    expect(screen.getByLabelText(/client id/i)).toBeEnabled();
    expect(screen.getAllByRole('button', { name: /upload|file/i })).toHaveLength(1);
    expect(screen.getByText(/can no longer be changed/)).toBeInTheDocument();

    // Retry: clientId re-POSTed (3rd call), clientSecret skipped (still 3).
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(api.postSecretFromForm).toHaveBeenCalledTimes(3));
    await waitFor(() =>
      expect(submitFormMock).toHaveBeenCalledWith('c-1', {
        clientId: { variableName: 'KF_VAR_id' },
        clientSecret: { variableName: 'KF_VAR_secret' },
      }),
    );
  });

  it('surfaces an error when submitForm itself rejects (does not fail silently)', async () => {
    (api.postSecretFromForm as unknown as { mockResolvedValueOnce: (v: unknown) => void }).mockResolvedValueOnce({ variableName: 'KF_VAR_ok' });
    submitFormMock.mockRejectedValueOnce(makeAxiosError(500));
    render(
      <FormPromptBlock
        messageId="00000000-0000-0000-0000-000000000001"
        callId="c-1"
        orgId="org-1"
        flowId="flow-1"
        form={{ fields: [{ name: 'apiKey', label: 'API Key', kind: 'secret', required: true }] }}
      />,
      { wrapper },
    );
    await userEvent.type(screen.getByLabelText(/api key/i), 'bbb');
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    // The secret saved, then submitForm rejected — the user must see an error, not a silent reset.
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    // Button returns to an enabled "Submit" (not stuck disabled / on "Submitting").
    expect(screen.getByRole('button', { name: /submit/i })).toBeEnabled();
  });

  describe('connectorInstance field-kind', () => {
    it('renders a select listing only the vendor-matching instances', () => {
      render(
        <FormPromptBlock
          messageId="00000000-0000-0000-0000-000000000001"
          callId="c-1"
          orgId="org-1"
          flowId="flow-1"
          form={{
            fields: [
              {
                name: 'connection',
                label: 'S3 connection',
                kind: 'connectorInstance',
                vendor: 's3',
                required: true,
              },
            ],
          }}
        />,
        { wrapper },
      );
      // Two S3 instances; the Slack one must NOT appear.
      expect(screen.getByRole('option', { name: /production s3/i })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /staging s3/i })).toBeInTheDocument();
      expect(screen.queryByRole('option', { name: /prod slack/i })).not.toBeInTheDocument();
    });

    it('on submit, sends the chosen connectorInstanceId as a plain-string value', async () => {
      render(
        <FormPromptBlock
          messageId="00000000-0000-0000-0000-000000000001"
          callId="c-1"
          orgId="org-1"
          flowId="flow-1"
          form={{
            fields: [
              {
                name: 'connection',
                label: 'S3 connection',
                kind: 'connectorInstance',
                vendor: 's3',
                required: true,
              },
            ],
          }}
        />,
        { wrapper },
      );
      await userEvent.selectOptions(
        screen.getByLabelText(/s3 connection/i),
        'ci-staging',
      );
      await userEvent.click(screen.getByRole('button', { name: /submit/i }));
      await waitFor(() =>
        expect(submitFormMock).toHaveBeenCalledWith('c-1', { connection: 'ci-staging' }),
      );
    });

    it('always offers a "Create new connection" option, even for a vendor with no existing instances', () => {
      render(
        <FormPromptBlock
          messageId="00000000-0000-0000-0000-000000000001"
          callId="c-1"
          orgId="org-1"
          flowId="flow-1"
          form={{
            fields: [
              { name: 'connection', label: 'ADP connection', kind: 'connectorInstance', vendor: 'adp', required: true },
            ],
          }}
        />,
        { wrapper },
      );
      // No ADP instances exist, but the create-new affordance is still present.
      expect(screen.queryByRole('option', { name: /production s3/i })).not.toBeInTheDocument();
      expect(screen.getByRole('option', { name: /create new connection/i })).toBeInTheDocument();
    });

    it('submits the create-new sentinel when the user picks "Create new connection"', async () => {
      render(
        <FormPromptBlock
          messageId="00000000-0000-0000-0000-000000000001"
          callId="c-1"
          orgId="org-1"
          flowId="flow-1"
          form={{
            fields: [
              { name: 'connection', label: 'S3 connection', kind: 'connectorInstance', vendor: 's3', required: true },
            ],
          }}
        />,
        { wrapper },
      );
      await userEvent.selectOptions(
        screen.getByLabelText(/s3 connection/i),
        '__assist_create_new_connection__',
      );
      await userEvent.click(screen.getByRole('button', { name: /submit/i }));
      await waitFor(() =>
        expect(submitFormMock).toHaveBeenCalledWith('c-1', { connection: '__assist_create_new_connection__' }),
      );
    });
  });

  describe('credential setup-guide link', () => {
    it('renders the credential setup-guide link when form.vendor resolves a safe helpUrl', async () => {
      render(
        <FormPromptBlock
          messageId="00000000-0000-0000-0000-000000000001"
          callId="c-1"
          orgId="org-1"
          flowId="flow-1"
          form={{
            vendor: 'adp',
            fields: [{ name: 'clientId', label: 'Client ID', kind: 'secret', required: true }],
          }}
        />,
        { wrapper },
      );
      const link = await screen.findByRole('link', { name: /how do i get these credentials\?/i });
      expect(link).toHaveAttribute('href', '/manual/credentials/adp.html');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel') ?? '').toMatch(/(?=.*\bnoopener\b)(?=.*\bnoreferrer\b)/);
    });

    it('renders no guide link when form.vendor is absent', () => {
      render(
        <FormPromptBlock
          messageId="00000000-0000-0000-0000-000000000002"
          callId="c-2"
          orgId="org-1"
          flowId="flow-1"
          form={{ fields: [{ name: 'apiKey', label: 'API Key', kind: 'secret', required: true }] }}
        />,
        { wrapper },
      );
      expect(screen.queryByRole('link', { name: /how do i get these credentials\?/i })).toBeNull();
    });
  });
});
