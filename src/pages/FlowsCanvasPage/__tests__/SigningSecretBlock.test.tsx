import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
      http.get(`${TRIGGERS}/:triggerId/deliveries`, () => HttpResponse.json({ deliveries: [], nextBefore: null, unverified: [] })),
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

  describe("the token of Notion's handshake (runner-101-02)", () => {
    const TOKENS = ['secret_NotionsOwnToken_111111', 'secret_SomebodyElses_222222'];
    const HANDSHAKES = `${TRIGGERS}/t1/handshakes`;
    const notion = { rows: [row(vendorMade)], componentId: 'notion.events_trigger' };
    // svc forgets the tokens when a secret is stored.
    const answerWith = (tokens: string[], awaitsSecret = true) =>
      server.use(http.get(HANDSHAKES, () => HttpResponse.json({ awaitsSecret, handshakes: (sent.length ? [] : tokens).map((token, i) => ({ token, receivedAt: `2026-12-23T10:0${9 - i}:00.000Z` })) })));
    const tokenField = (token: string) => screen.findByRole('textbox', { name: `Token that ends in ${token.slice(-6)}` });

    it('is shown after the steps in their order, and used only when a person says that Notion accepted it', async () => {
      answerWith(TOKENS.slice(0, 1));
      show(notion);
      expect(await tokenField(TOKENS[0]!)).toHaveValue(TOKENS[0]);
      expect(screen.getAllByRole('listitem').slice(0, 4).map((li) => li.textContent)).toEqual([
        expect.stringMatching(/^Publish/), expect.stringMatching(/Resend token/), expect.stringMatching(/Verify subscription/), expect.stringMatching(/^Only when Notion has accepted/),
      ]);
      expect(screen.queryByText(/may come from somebody else/)).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'Use as signing secret' }));
      const question = await screen.findByRole('dialog', { name: /accepted the token that ends in 111111/ });
      expect(sent).toEqual([]);
      await userEvent.click(within(question).getByRole('button', { name: 'Use as signing secret' }));

      expect(await screen.findByText('The secret is saved.')).toBeInTheDocument();
      expect(sent).toEqual([{ url: '/organizations/o1/flows/f1/triggers/t1/signing-secret', body: { signingSecret: TOKENS[0] } }]);
      expect(document.body).not.toHaveTextContent(TOKENS[0]!);
      await waitFor(() => expect(JSON.stringify([queries.getQueryCache().getAll().map((q) => q.state), queries.getMutationCache().getAll().map((m) => m.state), localStorage, sessionStorage])).not.toContain(TOKENS[0]));
    });

    it('says of several that one may be from somebody else, and chooses none', async () => {
      answerWith(TOKENS);
      show(notion);
      expect(await screen.findByText(/may come from somebody else/)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Use as signing secret' })).toHaveLength(2);
      expect(await field()).toHaveValue('');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('is asked for again while the trigger waits, and no longer afterwards', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        let asked = 0;
        server.use(http.get(HANDSHAKES, () => HttpResponse.json(++asked < 2 ? { awaitsSecret: true, handshakes: [] } : { awaitsSecret: false, handshakes: [] })));
        show(notion);
        expect(await screen.findByText(/No token has arrived yet/)).toBeInTheDocument();
        await act(() => vi.advanceTimersByTimeAsync(5_000));
        await waitFor(() => expect(screen.queryByText(/No token has arrived yet/)).toBeNull());
        await act(() => vi.advanceTimersByTimeAsync(20_000));
        expect(asked).toBe(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('is not asked for where there is none to show', async () => {
      const asked = vi.fn(() => new HttpResponse(null, { status: 404 }));
      server.use(http.get(HANDSHAKES, asked));
      show({ rows: [row(vendorMade)] });
      await field();
      cleanup();
      queries.clear();
      show({ ...notion, readOnly: true });
      await field();
      expect(asked).not.toHaveBeenCalled();
    });

    describe('once a secret is stored', () => {
      const stored = { rows: [row({ ...vendorMade, signingSecretSupplied: true })], componentId: notion.componentId };
      const answer = (body: object) => server.use(http.get(HANDSHAKES, () => HttpResponse.json(body)));

      it('is still shown until an event has proved the secret, for that one may be wrong (svc-1006-04)', async () => {
        answer({ awaitsSecret: false, takesTokens: true, handshakes: [{ token: TOKENS[0], receivedAt: '2026-12-23T10:00:00.000Z' }] });
        show(stored);
        expect(await tokenField(TOKENS[0]!)).toHaveValue(TOKENS[0]);
        expect(screen.getByText(/Notion can send its token again until its first event has arrived/)).toBeInTheDocument();
        expect(screen.queryByText(/needs a new trigger step/)).toBeNull();
      });

      it('is asked for again while one can still come', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
          answer({ awaitsSecret: false, takesTokens: true, handshakes: [] });
          show(stored);
          expect(await screen.findByText(/No token has arrived yet/)).toBeInTheDocument();
          answer({ awaitsSecret: false, takesTokens: true, handshakes: [{ token: TOKENS[0], receivedAt: '2026-12-23T10:00:00.000Z' }] });
          await act(() => vi.advanceTimersByTimeAsync(5_000));
          expect(await tokenField(TOKENS[0]!)).toHaveValue(TOKENS[0]);
        } finally {
          vi.useRealTimers();
        }
      });

      it.each([['by an event', { awaitsSecret: false, takesTokens: false, handshakes: [] }], ['on an older svc', { awaitsSecret: false, handshakes: [] }]])('is over %s', async (_how, body) => {
        answer(body);
        show(stored);
        expect(await screen.findByText(/needs a new trigger step/)).toBeInTheDocument();
        expect(screen.queryByText(/No token has arrived yet/)).toBeNull();
      });

      it('is over on a svc without the route', async () => {
        server.use(http.get(HANDSHAKES, () => new HttpResponse(null, { status: 404 })));
        show(stored);
        expect(await screen.findByText(/needs a new trigger step/)).toBeInTheDocument();
      });

      it('is asked for again after another secret was saved', async () => {
        let asked = 0;
        server.use(http.get(HANDSHAKES, () => { asked += 1; return HttpResponse.json({ awaitsSecret: asked === 1, takesTokens: true, handshakes: asked === 1 ? [{ token: TOKENS[0], receivedAt: '2026-12-23T10:00:00.000Z' }] : [] }); }));
        show(notion);
        await tokenField(TOKENS[0]!);
        await userEvent.click(screen.getByRole('button', { name: 'Use as signing secret' }));
        await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Use as signing secret' }));
        expect(await screen.findByText(/until its first event has arrived/)).toBeInTheDocument();
        expect(screen.getByText(/No token has arrived yet/)).toBeInTheDocument();
        expect(asked).toBe(2);
      });
    });

    it('leaves the field for it on an older svc', async () => {
      server.use(http.get(HANDSHAKES, () => new HttpResponse(null, { status: 404 })));
      show(notion);
      expect(await field()).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    });
  });
});
