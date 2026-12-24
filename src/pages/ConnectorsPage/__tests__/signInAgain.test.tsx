import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { CredentialModal } from '@/pages/FlowsCanvasPage/connectorInstance/CredentialModal';

const SVC = 'http://localhost:3000';
const PAGE = 'https://signin.example.com/authorize?state=s';
const OVER = { oauthAccountId: 'a', signInRefusedAt: '2026-01-01T00:00:00Z' };

/** svc-1037-01: the dialog of a connection, which the list and the canvas both open. */
describe('signing in again for one connection', () => {
  const sent = vi.fn();
  const closed = vi.fn();
  let start: () => Response;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_API_BASE_URL', SVC);
    vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);
    start = () => HttpResponse.json({ authorizeUrl: PAGE });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  function open(vendor: string, metadata: object, fields: object[] = []) {
    server.use(
      http.get('*/connectors', () => HttpResponse.json([])),
      http.get('*/credential-schema*', () => HttpResponse.json({ vendor, fields })),
      http.get(`*/organizations/o-1/connectors/${vendor}/oauth/status`, () => HttpResponse.json({ configured: true })),
      http.post(`*/organizations/o-1/connectors/${vendor}/oauth/start`, async ({ request }) => { sent(await request.json()); return start(); }),
    );
    const instance = { connectorInstanceId: 'ci-A', connectorId: 'c-1', name: 'Site A', environment: 'PRODUCTION', secretRefId: 's-1', authType: null, lastTestStatus: null, metadata };
    renderWithProviders(<CredentialModal vendor={vendor} orgId="o-1" mode="edit" existingInstance={instance as never} onClose={closed} onSaved={vi.fn()} />);
  }
  const answer = (type: string, data: object) => act(() => { fireEvent(window, new MessageEvent('message', { origin: SVC, data: { type, ...data } })); });
  const opened = () => waitFor(() => expect(window.open).toHaveBeenCalled());

  it.each([
    ['jira', 'Connect with Jira', {}],
    ['m365', 'Connect with Microsoft 365', {}],
    ['slack', 'Connect with Slack', { workspaceName: 'W' }],
    ['google', 'Sign in with Google', { accountEmail: 'a@example.com' }],
    ['zendesk', 'Connect with Zendesk', { subdomain: 'acme' }],
  ])('%s: names the connection, says why it was refused, and closes only when that one was renewed', async (vendor, button, extras) => {
    open(vendor, OVER);
    await screen.findByRole('button', { name: button });
    if (vendor === 'zendesk') fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acme' } });
    await userEvent.click(screen.getByRole('button', { name: button }));
    await opened();
    expect(sent.mock.calls).toEqual([[{ ...(vendor === 'zendesk' && { subdomain: 'acme' }), connectorInstanceId: 'ci-A' }]]);

    answer(`${vendor}-oauth`, { ok: false, message: 'English', code: 'SIGN_IN_OTHER_ACCOUNT', connection: 'Site A', account: 'acme & co' });
    expect(await screen.findByRole('alert')).toHaveTextContent('"Site A" belongs to the account "acme & co"');
    expect(closed).not.toHaveBeenCalled();

    // An svc that does not know the field yet saves it wherever it likes.
    answer(`${vendor}-oauth`, { ok: true, instanceId: 'ci-B', ...extras });
    expect(await screen.findByText(/saved as another connection/)).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(closed).not.toHaveBeenCalled();

    // Only the newer message shows.
    answer(`${vendor}-oauth`, { ok: false, message: 'English', code: 'SIGN_IN_CONNECTION_GONE' });
    expect(await screen.findByText(/was deleted in the meantime/)).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);

    answer(`${vendor}-oauth`, { ok: true, instanceId: 'ci-A', ...extras });
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['SIGN_IN_ACCOUNT_UNKNOWN', 'It is not known which account'],
    ['SIGN_IN_CONNECTION_GONE', 'was deleted in the meantime'],
    ['constructor', 'What svc says'],
    [undefined, 'What svc says'],
  ])('a refusal with the code %s', async (code, text) => {
    open('jira', OVER);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect with Jira' }));
    await opened();
    answer('jira-oauth', { ok: false, message: 'What svc says', code });
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it.each([
    [409, { code: 'SIGN_IN_ACCOUNT_UNKNOWN', message: 'English' }, 'It is not known which account'],
    [503, { code: 'CONNECTOR_DNS_UNAVAILABLE', message: 'The address could not be looked up just now. Try again in a moment.' }, 'could not be looked up just now'],
    [503, { code: 'JIRA_OAUTH_NOT_CONFIGURED', message: 'This deployment has not configured Jira OAuth.' }, 'has not configured Jira'],
  ])('says why svc did not start it (%s)', async (status, body, text) => {
    start = () => HttpResponse.json({ statusCode: status, ...body }, { status });
    open('jira', OVER);
    await userEvent.click(await screen.findByRole('button', { name: 'Connect with Jira' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(window.open).not.toHaveBeenCalled();
  });

  it.each([
    ['slack', 'Connect with Slack'],
    ['google', 'Sign in with Google'],
    ['zendesk', 'Connect with Zendesk'],
  ])('%s: says that svc cannot start it just now', async (vendor, button) => {
    start = () => HttpResponse.json({ statusCode: 503, code: 'CONNECTOR_DNS_UNAVAILABLE', message: 'The address could not be looked up just now. Try again in a moment.' }, { status: 503 });
    open(vendor, OVER);
    await screen.findByRole('button', { name: button });
    if (vendor === 'zendesk') fireEvent.change(screen.getByTestId('zendesk-subdomain-input'), { target: { value: 'acme' } });
    await userEvent.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be looked up just now');
    expect(window.open).not.toHaveBeenCalled();
  });

  describe.each([
    ['dynamics365', 'Dynamics 365', 'dataverseUrl', 'Dataverse address', 'https://acme.crm4.dynamics.com', 'https://other.crm.dynamics.com'],
    ['ringcentral', 'RingCentral', 'environment', 'RingCentral environment', 'sandbox', 'production'],
    ['shopify', 'Shopify', 'shop', 'Shop domain', 'shop-a.myshopify.com', 'shop-b.myshopify.com'],
  ])('%s, after an entry', (vendor, name, key, label, own, other) => {
    const FIELD = { key, displayName: 'In the form', type: 'text', required: true };
    const again = () => screen.findByRole('button', { name: `Connect with ${name}` });

    it('the entry is that of the connection', async () => {
      open(vendor, { ...OVER, [key]: own }, [FIELD]);
      await userEvent.click(await again());
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ [key]: own, connectorInstanceId: 'ci-A' }]]));
    });

    it('with another entry svc still hears which connection is meant, and its refusal is shown', async () => {
      open(vendor, { ...OVER, [key]: own }, [FIELD]);
      await again();
      fireEvent.change(screen.getByLabelText(label), { target: { value: other } });
      await userEvent.click(await again());
      await opened();
      expect(sent.mock.calls).toEqual([[{ [key]: other, connectorInstanceId: 'ci-A' }]]);
      answer(`${vendor}-oauth`, { ok: false, message: 'x', code: 'SIGN_IN_OTHER_ACCOUNT', connection: 'Site A', account: own });
      expect(await screen.findByRole('alert')).toHaveTextContent(own);
      expect(closed).not.toHaveBeenCalled();
    });

    it('for a new address in the form it makes the second connection that the dialog announces', async () => {
      open(vendor, { ...OVER, [key]: own }, [FIELD]);
      await again();
      fireEvent.change(screen.getByLabelText(/In the form/), { target: { value: other } });
      expect(await screen.findByText(/makes a second connection/)).toBeInTheDocument();
      await userEvent.click(await again());
      await opened();
      expect(sent.mock.calls).toEqual([[{ [key]: other }]]);
      answer(`${vendor}-oauth`, { ok: true, instanceId: 'ci-B' });
      expect(closed).toHaveBeenCalledTimes(1);
    });
  });
});
