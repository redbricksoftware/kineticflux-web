import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { server } from '@/mocks/server';
import { NodeInputForm } from '../nodes/NodeInputForm';

const SECRET = 'whsec_0123456789abcdef';
const TRIGGERS = '*/organizations/o1/flows/f1/triggers';

/** Of the 14 triggers whose vendor makes the secret, one with a sentence of its own and one that is new. */
const manifest = (componentId: string) =>
  ({ componentId, name: componentId, displayName: 'Events', inputs: [], outputs: [], webhookSignature: true }) as unknown as ComponentManifestDTO;

const vendorMade = { secretProvenance: 'VENDOR_MINTED' };

describe('the signing secret of a trigger (web-922-01)', () => {
  let queries: QueryClient;
  let sent: { url: string; body: unknown }[];
  beforeEach(() => {
    queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    sent = [];
  });

  function show({ rows, componentId = 'stripe.stripe_events_trigger', readOnly, answer = () => new HttpResponse(null, { status: 204 }) }: { rows: object[]; componentId?: string; readOnly?: boolean; answer?: () => Response }) {
    server.use(
      http.get(TRIGGERS, () => HttpResponse.json(rows)),
      http.get('*/organizations/o1/flows/f1', () => HttpResponse.json({ draftVersion: { data: { nodes: [{ id: 'v1' }], edges: [] } } })),
      http.put(`${TRIGGERS}/:triggerId/signing-secret`, async ({ request }) => {
        sent.push({ url: new URL(request.url).pathname, body: await request.json() });
        return answer();
      }),
    );
    render(
      <QueryClientProvider client={queries}>
        <NodeInputForm manifest={manifest(componentId)} data={{}} organizationId="o1" nodeId="v1" flowId="f1" readOnly={readOnly} onChange={() => {}} />
      </QueryClientProvider>,
    );
  }
  const row = (config: object) => ({ triggerId: 't1', vertexId: 'v1', config });
  const field = () => screen.findByLabelText('Signing secret', { selector: 'input' });
  const save = () => screen.getByRole('button', { name: 'Save secret' });

  it('can be entered where the vendor makes it, and is not shown or kept', async () => {
    show({ rows: [row(vendorMade)] });
    const input = await field();
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'new-password');
    expect(input).toHaveValue('');
    expect(input).toHaveAccessibleDescription(/No secret is stored yet.*Stripe/s);
    expect(screen.queryByRole('button', { name: /rotate/i })).toBeNull();
    expect(save()).toBeDisabled();

    await userEvent.type(input, `  ${SECRET} `);
    await userEvent.click(save());

    await waitFor(() => expect(input).toHaveAccessibleDescription(/A secret is stored/));
    expect(await screen.findByText('The secret is saved.')).toBeInTheDocument();
    expect(sent).toEqual([{ url: '/organizations/o1/flows/f1/triggers/t1/signing-secret', body: { signingSecret: SECRET } }]);
    expect(input).toHaveValue('');
    expect(JSON.stringify([queries.getQueryCache().getAll().map((q) => q.state), queries.getMutationCache().getAll().map((m) => m.state)])).not.toContain(SECRET);
  });

  it('says that one is stored, and lets it be replaced with the Enter key', async () => {
    show({ rows: [row({ ...vendorMade, signingSecretSupplied: true })], componentId: 'vendor.of_tomorrow' });
    const input = await field();
    expect(input).toHaveAccessibleDescription(/A secret is stored.*settings of the webhook/s);
    await userEvent.type(input, `${SECRET}{Enter}`);
    await waitFor(() => expect(sent).toHaveLength(1));
  });

  it.each([
    ['short', 'whsec_1'],
    ['with a space inside', 'whsec_0123456 789abcdef'],
    ['with a letter that no secret has', 'whsec_0123456789abcdé'],
  ])('is not sent when it is %s, and the reason stands at the field', async (_, value) => {
    show({ rows: [row(vendorMade)] });
    const input = await field();
    await userEvent.type(input, value);
    await userEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent(/16 to 512 characters/);
    expect(input).toBeInvalid();
    expect(input).toHaveValue(value);
    expect(sent).toEqual([]);
  });

  it('keeps what was typed when svc could not store it', async () => {
    show({ rows: [row(vendorMade)], answer: () => HttpResponse.json({ message: 'x' }, { status: 500 }) });
    const input = await field();
    await userEvent.type(input, SECRET);
    await userEvent.click(save());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(input).toHaveValue(SECRET);
    expect(input).toHaveAccessibleDescription(/No secret is stored yet/);
  });

  it('says what to do when the trigger is from before its vendor was known to make the secret', async () => {
    show({ rows: [row(vendorMade)], answer: () => HttpResponse.json({ error: 'trigger_secret_is_platform_minted', message: 'svc text' }, { status: 400 }) });
    await userEvent.type(await field(), SECRET);
    await userEvent.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Save the flow once');
  });

  it('cannot be changed without the right to edit, but it is said whether there is one', async () => {
    show({ rows: [row(vendorMade)], readOnly: true });
    expect(await field()).toBeDisabled();
    expect(screen.getByText(/No secret is stored yet/)).toBeInTheDocument();
  });

  it('is made anew where kineticflux makes it', async () => {
    show({ rows: [row({})] });
    expect(await screen.findByRole('button', { name: /rotate/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save secret' })).toBeNull();
  });

  it('neither, before the flow is saved with the trigger in it', async () => {
    show({ rows: [] });
    expect(await screen.findByText(/Save the flow first/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rotate/i })).toBeNull();
  });

  it('can be asked for again when the triggers could not be loaded', async () => {
    server.use(http.get(TRIGGERS, () => new HttpResponse(null, { status: 500 }), { once: false }));
    render(
      <QueryClientProvider client={queries}>
        <NodeInputForm manifest={manifest('stripe.stripe_events_trigger')} data={{}} organizationId="o1" nodeId="v1" flowId="f1" onChange={() => {}} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /rotate/i })).toBeNull();
  });
});
