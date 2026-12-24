import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { server } from '@/mocks/server';
import { CredentialModal } from '../CredentialModal';
import { changedAddressFields } from '../newAddress';

const FIELDS = [
  { key: 'host', displayName: 'Host', type: 'text', required: true },
  { key: 'username', displayName: 'User', type: 'text', required: true },
  { key: 'password', displayName: 'Password', type: 'password', required: true },
  { key: 'clientKey', displayName: 'Client key', type: 'pem', required: false },
];
const refusal = (over: object = {}) =>
  HttpResponse.json(
    {
      code: 'SECRET_REENTRY_REQUIRED',
      message: 'text of svc',
      changedFields: ['host'],
      requiredFields: ['password'],
      reconnect: false,
      errors: [{ property: 'password', constraints: { reentry: 'text of svc' } }],
      ...over,
    },
    { status: 400 },
  );

describe('another address for a connection that has secrets (D70)', () => {
  let sent: { method: string; body: Record<string, unknown> }[];
  beforeEach(() => {
    sent = [];
  });

  async function edit({ answer = () => HttpResponse.json({}), vendor = 'postgres', fields = FIELDS, metadata = { host: 'db.example', username: 'kim' }, signInKnown = false }: { answer?: () => Response; vendor?: string; fields?: object[]; metadata?: object; signInKnown?: boolean } = {}) {
    const onSaved = vi.fn();
    const take = async ({ request }: { request: Request }) => {
      sent.push({ method: request.method, body: (await request.json()) as Record<string, unknown> });
      return answer();
    };
    server.use(
      http.get('*/connectors', () => HttpResponse.json([])),
      http.get(`*/connectors/${vendor}/credential-schema`, () => HttpResponse.json({ vendor, testable: true, fields })),
      http.get('*/connectors/zendesk/oauth/status', () => HttpResponse.json({ configured: true })),
      http.patch(`*/organizations/o1/connectors/${vendor}/instances/i1`, take),
      http.post(`*/organizations/o1/connectors/${vendor}/instances/i1/credential-test`, take),
    );
    const row = { connectorInstanceId: 'i1', connectorId: 'c1', name: 'DB', environment: 'PRODUCTION', secretRefId: 's1', authType: null, lastTestStatus: null, metadata } as unknown as ConnectorInstanceRowDTO;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Known already, so that a sign-in button that should not be there is there at once.
    if (signInKnown) queryClient.setQueryData(['connectors', 'oauth-status', vendor, 'o1'], { configured: true });
    render(
      <QueryClientProvider client={queryClient}>
        <CredentialModal vendor={vendor} orgId="o1" mode="edit" existingInstance={row} onClose={() => {}} onSaved={onSaved} />
      </QueryClientProvider>,
    );
    await screen.findByLabelText(/^(Host|Subdomain)/);
    return { onSaved };
  }
  const field = (name: RegExp) => screen.getByLabelText(name, { selector: 'input' });
  const newHost = async (host = 'db.other') => {
    await userEvent.clear(field(/^Host/));
    await userEvent.type(field(/^Host/), host);
  };
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

  it('says at the field why the secret is needed again, and marks the secret', async () => {
    await edit();
    expect(field(/^Password/)).toHaveAttribute('placeholder', 'Leave blank to keep existing');

    await newHost();
    expect(field(/^Host/)).toHaveAccessibleDescription(/The address has changed\. Please enter Password again, so that nothing secret goes to a new address unnoticed\./);
    expect(field(/^Password/)).toHaveAccessibleDescription(/Needed again, because the address has changed/);
    expect(field(/^Password/)).not.toHaveAttribute('placeholder');

    expect(screen.getByText(/If there is a stored one/)).toBeInTheDocument();

    await userEvent.type(field(/^Password/), 'pw');
    expect(field(/^Password/)).not.toHaveAccessibleDescription(/Needed again/);
  });

  it('says nothing for a field that is no address, or for the same address written differently', async () => {
    await edit();
    await userEvent.type(field(/^User/), '2');
    await newHost('DB.example/');
    expect(screen.queryByText(/address has changed/)).toBeNull();
  });

  it('shows what svc asks for, keeps everything that was typed, and saves both together', async () => {
    const answers = [refusal(), HttpResponse.json({ connectorInstanceId: 'i1' })];
    const { onSaved } = await edit({ answer: () => answers.shift()! });
    await userEvent.type(screen.getByLabelText(/^Name/), ' 2');
    await newHost();
    await press('Save');

    expect(await screen.findByRole('alert')).toHaveTextContent('The address has changed. Enter again: Password.');
    expect(screen.queryByText(/text of svc/)).toBeNull();
    expect(field(/^Password/)).toBeInvalid();
    expect(field(/^Password/)).toHaveFocus();
    expect(field(/^Host/)).toHaveValue('db.other');
    expect(screen.getByLabelText(/^Name/)).toHaveValue('DB 2');
    expect(sent[0]?.body).toMatchObject({ credsJsonPatch: { host: 'db.other' } });
    expect(sent[0]?.body).not.toHaveProperty('metadata');

    await userEvent.type(field(/^Password/), 'pw');
    expect(field(/^Password/)).not.toBeInvalid();
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Save');
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent[1]?.body).toMatchObject({ name: 'DB 2', credsJson: { host: 'db.other', username: 'kim', password: 'pw' } });
  });

  it('lets an optional secret go, which svc takes as an answer', async () => {
    const answers = [refusal({ requiredFields: ['password', 'clientKey'] }), HttpResponse.json({})];
    await edit({ answer: () => answers.shift()! });
    await newHost();
    await press('Save');
    await userEvent.type(field(/^Password/), 'pw');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Go on without “Client key”. The stored one is removed.' }));
    await press('Save');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.body.credsJsonPatch).toEqual({ host: 'db.other', username: 'kim', password: 'pw', clientKey: '' });
  });

  it('forgets that choice when the address changes again, so that no secret is lost by it', async () => {
    await edit({ answer: () => refusal({ requiredFields: ['clientKey'] }) });
    await newHost();
    await press('Save');
    await userEvent.click(await screen.findByRole('checkbox'));
    await newHost('db.example');
    await press('Save');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.body).not.toHaveProperty('credsJsonPatch');
  });

  it('a test that svc refuses for this reason is no failed test', async () => {
    const answers = [refusal(), HttpResponse.json({})];
    await edit({ answer: () => answers.shift()! });
    await newHost();
    await press('Test connection');
    expect(await screen.findByRole('alert')).toHaveTextContent('The address has changed. Enter again: Password.');
    expect(screen.queryByText(/✗/)).toBeNull();
    await userEvent.type(field(/^Password/), 'pw');
    await press('Save');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.body).not.toHaveProperty('lastTestStatus');
  });

  it('names a secret that the form does not show', async () => {
    await edit({ answer: () => refusal({ requiredFields: ['privateKey'] }) });
    await newHost();
    await press('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter again: privateKey.');
  });

  const ZENDESK = { vendor: 'zendesk', fields: [{ key: 'subdomain', displayName: 'Subdomain', type: 'text', required: true }, { key: 'apiToken', displayName: 'API Token', type: 'password', required: true }] };

  it('offers to connect again where a sign-in made the secret, and asks for none', async () => {
    await edit({ ...ZENDESK, metadata: { subdomain: 'acme', oauthAccountId: '7' } });
    await userEvent.type(field(/^Subdomain/), '2');
    expect(field(/^Subdomain/)).toHaveAccessibleDescription(/made by signing in/);
    expect(field(/^API Token/)).not.toHaveAccessibleDescription(/Needed again/);
    expect(await screen.findByRole('button', { name: 'Connect with Zendesk' })).toBeInTheDocument();
  });

  it.each([
    ['is over', { signInRefusedAt: '2026-01-01T00:00:00Z' }, /sign-in of this connection is over/],
    ['ends soon', { signInEndsAt: new Date(Date.now() + 86_400_000).toISOString() }, /sign-in of this connection ends on/],
  ])('says that a sign-in %s, and offers it again (svc-1030-02)', async (_what, metadata, words) => {
    await edit({ ...ZENDESK, metadata: { subdomain: 'acme', oauthAccountId: '7', ...metadata } });
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(await screen.findByTestId('connect-with-zendesk-button')).toBeInTheDocument();
  });

  it('offers the sign-in of LinkedIn, which ends in any case (svc-1030-02)', async () => {
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    await edit({ ...ZENDESK, vendor: 'linkedin', metadata: { subdomain: 'acme', oauthAccountId: '7', signInEndsAt: soon }, signInKnown: true });
    expect(screen.getByText(/sign-in of this connection ends on/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect with LinkedIn' })).toBeInTheDocument();
  });

  it('offers no sign-in for pasted credentials that are over: that would make another connection', async () => {
    await edit({ ...ZENDESK, metadata: { subdomain: 'acme', signInRefusedAt: '2026-01-01T00:00:00Z' }, signInKnown: true });
    expect(screen.getByText(/enter new credentials/)).toBeInTheDocument();
    expect(screen.queryByTestId('connect-with-zendesk-button')).not.toBeInTheDocument();
  });

  it('shows an address that svc does not allow at its field', async () => {
    await edit({ answer: () => HttpResponse.json({ code: 'CONNECTOR_HOST_NOT_ALLOWED', message: 'text of svc', errors: [{ property: 'host', constraints: { ssrf: 'x' } }] }, { status: 400 }) });
    await userEvent.type(field(/^User/), 'x');
    await press('Save');
    expect(await screen.findByRole('alert')).toHaveTextContent('must be valid and public');
    expect(field(/^Host/)).toBeInvalid();
    expect(field(/^Host/)).toHaveFocus();
  });

  it('does so too when only svc knows it', async () => {
    await edit({ ...ZENDESK, metadata: { subdomain: 'acme' }, answer: () => refusal({ changedFields: ['subdomain'], requiredFields: ['accessToken'], reconnect: true }) });
    await userEvent.type(field(/^Subdomain/), '2');
    expect(screen.queryByRole('button', { name: 'Connect with Zendesk' })).toBeNull();
    await press('Save');
    expect(await screen.findByRole('button', { name: 'Connect with Zendesk' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/made by signing in/);
    expect(screen.queryByText(/accessToken/)).toBeNull();
  });
});

describe('an address that svc does not take (runner-149-03)', () => {
  it('is refused at its field, until it is changed', async () => {
    server.use(
      http.get('*/connectors', () => HttpResponse.json([{ connectorId: 'c1', vendor: 'zuora', authType: 'API_KEY' }])),
      http.get('*/connectors/zuora/credential-schema', () =>
        HttpResponse.json({ vendor: 'zuora', testable: false, fields: [{ key: 'baseUrl', displayName: 'Base URL', type: 'url', required: true }, { key: 'clientSecret', displayName: 'Client Secret', type: 'password', required: true }] }),
      ),
      http.post('*/organizations/o1/connectors', () => HttpResponse.json({ code: 'ZUORA_BASE_URL_INVALID', message: 'text of svc' }, { status: 400 })),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CredentialModal vendor="zuora" orgId="o1" mode="create" onClose={() => {}} onSaved={() => {}} />
      </QueryClientProvider>,
    );
    const address = await screen.findByLabelText(/^Base URL/, { selector: 'input' });
    await userEvent.type(screen.getByLabelText(/^Name/), 'Z');
    await userEvent.type(address, 'http://rest.zuora.com');
    await userEvent.type(screen.getByLabelText(/^Client Secret/, { selector: 'input' }), 's');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('must begin with https://');
    expect(address).toHaveAccessibleDescription(/must begin with https:\/\//);
    expect(address).toBeInvalid();
    expect(address).toHaveFocus();
    expect(screen.queryByText(/text of svc/)).toBeNull();

    await userEvent.type(address, '/');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(address).not.toBeInvalid();
  });
});

describe('changedAddressFields', () => {
  const f = (key: string, type = 'text') => ({ key, displayName: key, type, required: false }) as never;
  it.each([
    [f('region'), 'eu', 'us', true],
    [f('httpPath'), '/a', '/b', false],
    [f('siteContentUrl', 'url'), 'https://a.example', 'https://b.example', true],
    [f('password', 'password'), '', 'x', false],
    [f('port', 'number'), 22, '2222', true],
    [f('port', 'number'), 22, '22', false],
    [f('baseUrl', 'url'), undefined, 'https://b.example', true],
    [f('baseUrl', 'url'), 'https://a.example', '', true],
    [f('baseUrl', 'url'), undefined, undefined, false],
  ])('%j from %j to %j: %s', (field, before, after, changed) => {
    const { key } = field as { key: string };
    expect(changedAddressFields([field], before === undefined ? {} : { [key]: before }, after === undefined ? {} : { [key]: after as string })).toEqual(changed ? [key] : []);
  });
});
