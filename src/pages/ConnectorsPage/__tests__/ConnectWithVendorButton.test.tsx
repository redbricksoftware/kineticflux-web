import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ConnectorInstanceFormDialog } from '../ConnectorInstanceFormDialog';

const SVC = 'http://localhost:3000';
const SIGN_IN = 'https://account-d.docusign.com/oauth/auth?state=s';
const connector = (vendor: string, displayName: string) => ({ connectorId: vendor, vendor, displayName, category: 'FINANCE', icon: 'plug', authType: 'API_KEY', allowedAuthTypes: ['API_KEY', 'DOCUSIGN_OAUTH2'], status: 'GA' });

describe.each([
  ['docusign', 'DocuSign'],
  ['outreach', 'Outreach'],
  ['adroll', 'AdRoll'],
  ['airtable', 'Airtable'],
  ['gusto', 'Gusto'],
  ['intercom', 'Intercom'],
  ['jira', 'Jira'],
  ['linear', 'Linear'],
  ['linkedin', 'LinkedIn'],
  ['m365', 'Microsoft 365'],
  ['monday', 'Monday.com'],
  ['notion', 'Notion'],
  ['pinterest', 'Pinterest'],
  ['power-bi', 'Power BI'],
  ['quickbooks', 'QuickBooks'],
  ['square', 'Square'],
  ['xero', 'Xero'],
  ['zoom', 'Zoom'],
])('the sign-in of %s (runner-060-03, runner-104-03)', (signInVendor, signInName) => {
  const statusAsked = vi.fn();
  const start = vi.fn(() => HttpResponse.json({ authorizeUrl: SIGN_IN }));
  const onClose = vi.fn();
  let open: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_API_BASE_URL', SVC);
    open = vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function pick({ configured = true, vendor = signInVendor, name = signInName } = {}) {
    server.use(
      http.get(`*/organizations/o-1/connectors/${signInVendor}/oauth/status`, () => { statusAsked(); return HttpResponse.json({ configured }); }),
      http.post(`*/organizations/o-1/connectors/${signInVendor}/oauth/start`, start),
      http.get('*/credential-schema*', () => HttpResponse.json({ vendor, fields: [] })),
    );
    const view = renderWithProviders(<ConnectorInstanceFormDialog open orgId="o-1" editing={null} catalog={[connector(vendor, name)] as never} onClose={onClose} onSaved={vi.fn()} />);
    await userEvent.click(await screen.findByText(name));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    return view;
  }
  const button = () => screen.findByRole('button', { name: `Connect with ${signInName}` });
  const answer = (data: object, origin = SVC) => fireEvent(window, new MessageEvent('message', { origin, data: { type: `${signInVendor}-oauth`, ...data } }));

  it('opens in a popup, and the new connection closes the dialog', async () => {
    const { queryClient } = await pick();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await userEvent.click(await button());
    await waitFor(() => expect(open).toHaveBeenCalledWith(SIGN_IN, `kf-${signInVendor}-oauth`, expect.stringContaining('width=')));

    answer({ ok: true, instanceId: 'ci-fake' }, 'https://evil.example.com');
    expect(onClose).not.toHaveBeenCalled();
    answer({ ok: true, instanceId: 'ci-new' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: connectorInstancesQueryKey('o-1') });
  });

  it('says why it failed', async () => {
    await pick();
    await button();
    answer({ ok: false, message: 'No account of DocuSign' });
    expect(await screen.findByRole('alert')).toHaveTextContent('No account of DocuSign');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens no address but https', async () => {
    start.mockReturnValueOnce(HttpResponse.json({ authorizeUrl: 'javascript:alert(1)' }));
    await pick();
    await userEvent.click(await button());
    expect(await screen.findByRole('alert')).toHaveTextContent(/not a valid HTTPS URL/);
    expect(open).not.toHaveBeenCalled();
  });

  it.each([[{ configured: false }, 1], [{ vendor: 'stripe', name: 'Stripe' }, 0]])('is not offered for %j', async (which, asked) => {
    await pick(which);
    await waitFor(() => expect(statusAsked).toHaveBeenCalledTimes(asked));
    expect(screen.queryByRole('button', { name: `Connect with ${signInName}` })).toBeNull();
  });
});
