import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ConnectAgain } from '@/pages/FlowsCanvasPage/connectorInstance/ConnectAgain';
import { ConnectorInstanceFormDialog } from '../ConnectorInstanceFormDialog';

const SVC = 'http://localhost:3000';
const PAGE = 'https://signin.example.com/authorize?state=s';

describe('vendors that svc has to be told something before the sign-in (D135)', () => {
  const sent = vi.fn();
  const closed = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_API_BASE_URL', SVC);
    vi.spyOn(window, 'open').mockReturnValue({ closed: false } as unknown as Window);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  function serve(vendor: string, configured = true) {
    server.use(
      http.get(`*/organizations/o-1/connectors/${vendor}/oauth/status`, () => HttpResponse.json({ configured })),
      http.post(`*/organizations/o-1/connectors/${vendor}/oauth/start`, async ({ request }) => { sent(await request.json()); return HttpResponse.json({ authorizeUrl: PAGE }); }),
      http.get('*/credential-schema*', () => HttpResponse.json({ vendor, fields: [] })),
    );
  }
  async function pick(vendor: string, name: string, configured = true) {
    serve(vendor, configured);
    const connector = { connectorId: vendor, vendor, displayName: name, category: 'FINANCE', icon: 'plug', authType: 'API_KEY', allowedAuthTypes: ['API_KEY'], status: 'GA' };
    renderWithProviders(<ConnectorInstanceFormDialog open orgId="o-1" editing={null} catalog={[connector] as never} onClose={closed} onSaved={vi.fn()} />);
    await userEvent.click(await screen.findByText(name));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  }
  const button = (name: string) => screen.findByRole('button', { name: `Connect with ${name}` });

  it.each([
    ['dynamics365', 'Dynamics 365', 'dataverseUrl', 'Dataverse address', 'https://acme.crm4.dynamics.com/', 'https://acme.crm4.dynamics.com'],
    ['dynamics365', 'Dynamics 365', 'dataverseUrl', 'Dataverse address', 'https://acme.crm.dynamics.com/api/data/v9.2', 'https://acme.crm.dynamics.com'],
    ['dynamics365', 'Dynamics 365', 'dataverseUrl', 'Dataverse address', `https://${'a'.repeat(63)}.api.crm.dynamics.com`, `https://${'a'.repeat(63)}.api.crm.dynamics.com`],
    ['shopify', 'Shopify', 'shop', 'Shop domain', ' https://My-Store.myshopify.com/ ', 'my-store.myshopify.com'],
  ])('%s (%s): sends %s from "%s", written as %s', async (vendor, name, key, label, written, expected) => {
    await pick(vendor, name);
    expect(await button(name)).toBeDisabled();
    fireEvent.change(screen.getByLabelText(label), { target: { value: written } });
    await userEvent.click(await button(name));
    await waitFor(() => expect(window.open).toHaveBeenCalledWith(PAGE, `kf-${vendor}-oauth`, expect.stringContaining('width=')));
    expect(sent.mock.calls).toEqual([[{ [key]: expected }]]);

    fireEvent(window, new MessageEvent('message', { origin: SVC, data: { type: `${vendor}-oauth`, ok: true, instanceId: 'ci-new' } }));
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('ringcentral: asks which environment, and chooses none for the person', async () => {
    await pick('ringcentral', 'RingCentral');
    expect(await button('RingCentral')).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('RingCentral environment'), 'Sandbox');
    await userEvent.click(await button('RingCentral'));
    await waitFor(() => expect(sent.mock.calls).toEqual([[{ environment: 'sandbox' }]]));
  });

  it.each([
    ['dynamics365', 'Dynamics 365', 'Dataverse address', ['http://acme.crm.dynamics.com', 'https://acme.cloud.dynamics.com', 'https://evil.example.com', 'acme', 'https://my_org.crm.dynamics.com', 'https://-acme.crm.dynamics.com', 'https://acme-.crm.dynamics.com', `https://${'a'.repeat(64)}.crm.dynamics.com`]],
    ['shopify', 'Shopify', 'Shop domain', ['shop.example.com', 'my-store', '-a.myshopify.com', 'evil.example/my-store.myshopify.com', 'my-store.myshopify.com.evil.example']],
  ])('%s: says at the field that svc would refuse it', async (vendor, name, label, entries) => {
    await pick(vendor, name);
    await button(name);
    const field = screen.getByLabelText(label);
    expect(field).not.toHaveAttribute('aria-invalid', 'true');
    for (const value of entries) {
      fireEvent.change(field, { target: { value } });
      expect(await button(name)).toBeDisabled();
      expect(screen.getByRole('alert')).toHaveTextContent(/^Enter/);
      expect(field).toHaveAccessibleDescription(/Enter/);
    }
  });

  it.each([['dynamics365', 'Dynamics 365'], ['ringcentral', 'RingCentral'], ['shopify', 'Shopify']])('%s: is not offered on a deployment without its app', async (vendor, name) => {
    await pick(vendor, name, false);
    await expect(screen.findByRole('button', { name: `Connect with ${name}` }, { timeout: 200 })).rejects.toThrow();
  });

  it('starts with what the connection has when it signs in again, and follows its form', async () => {
    serve('shopify');
    const again = (shop: string) => <ConnectAgain vendor="shopify" orgId="o-1" known={{ shop }} onConnected={closed} />;
    const { rerender } = renderWithProviders(again('one.myshopify.com'));
    expect(await screen.findByLabelText('Shop domain')).toHaveValue('one.myshopify.com');
    rerender(again('two.myshopify.com'));
    await userEvent.click(await button('Shopify'));
    await waitFor(() => expect(sent.mock.calls).toEqual([[{ shop: 'two.myshopify.com' }]]));
  });
});
