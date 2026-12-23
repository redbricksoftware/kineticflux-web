import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { server } from '@/mocks/server';
import { NodeInputForm } from '../nodes/NodeInputForm';

const TRIGGERS = '*/organizations/o1/flows/f1/triggers';
const at = '2026-12-23T10:00:00.000Z';
const row = (id: string, over: object = {}) => ({ webhookDeliveryId: id, receivedAt: at, result: 'ACCEPTED', eventType: null, flowRunId: null, ...over });
const page = (deliveries: object[], over: object = {}) => HttpResponse.json({ deliveries, nextBefore: null, unverified: [], ...over });

describe('the events a trigger received (svc-999-01)', () => {
  function show(answer: (url: URL) => Response, { rows = [{ triggerId: 't1', vertexId: 'v1', config: {} }], manifest = {} }: { rows?: object[]; manifest?: object } = {}) {
    server.use(
      http.get(TRIGGERS, () => HttpResponse.json(rows)),
      http.get(`${TRIGGERS}/t1/deliveries`, ({ request }) => answer(new URL(request.url))),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <NodeInputForm
            manifest={{ componentId: 'github.events_trigger', name: 'x', displayName: 'Events', inputs: [], outputs: [], webhookSignature: true, ...manifest } as unknown as ComponentManifestDTO}
            data={{}}
            organizationId="o1"
            nodeId="v1"
            flowId="f1"
            onChange={() => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }
  const list = async () => within(await screen.findByRole('region', { name: 'Received events' }));

  it('links to the run, and shows the type as text that is cut', async () => {
    show(() => page([row('d1', { flowRunId: 'r1', eventType: `<a href="https://x.invalid">${'x'.repeat(80)}` }), row('d2')]));
    const { findByRole, getAllByRole, getByText } = await list();
    expect(await findByRole('link', { name: /Started a run/ })).toHaveAttribute('href', '/organizations/o1/runs/r1/inspect');
    expect(getAllByRole('link')).toHaveLength(1);
    expect(getByText(/^<a href=/).textContent).toHaveLength(61);
    expect(getByText('Accepted, the run is being started')).toBeInTheDocument();
  });

  it.each([
    ['EVENT_NOT_SELECTED', /not selected in the published version/],
    ['CHALLENGE', /Check of the address/],
    ['TRIGGER_DISABLED', /switched off/],
    ['TRIGGER_UNPUBLISHED', /not in a published version/],
    ['FLOW_DELETED', /flow is deleted/],
    ['SIGNATURE_INVALID', /signature does not match/],
    ['REPLAY_WINDOW_EXPIRED', /too old/],
    ['PAYLOAD_TOO_LARGE', /too large/],
    ['BAD_REQUEST', /cannot be read/],
    ['NOT_FOUND', /no such trigger/],
    ['ERROR', /no run could be started/],
    ['OF_TOMORROW', /No run was started/],
  ])('has words for %s', async (result, words) => {
    show(() => page([row('d1', { result })]));
    expect(await (await list()).findByText(words)).toBeInTheDocument();
  });

  it('loads older ones after the last that is shown', async () => {
    show((url) => (url.searchParams.get('before') === 'd1' ? page([row('d2', { result: 'ERROR' })]) : page([row('d1')], { nextBefore: 'd1' })));
    const { findByRole, findByText, getAllByRole } = await list();
    await userEvent.click(await findByRole('button', { name: /load more/i }));
    await findByText(/no run could be started/);
    expect(getAllByRole('listitem')).toHaveLength(2);
  });

  it('counts what did not prove its sender in one line, with a hint about the secret', async () => {
    show(() => page([], { unverified: [{ result: 'SIGNATURE_INVALID', count: 4, lastReceivedAt: at }, { result: 'TRIGGER_UNPUBLISHED', count: 2, lastReceivedAt: at }] }));
    const { findByText, getByText } = await list();
    const line = await findByText(/6 requests did not prove who sent them/);
    expect(line).toHaveTextContent(/check that the signing secret/);
    expect(line).toHaveTextContent(/4 × Refused: the signature .*; 2 × Refused: the trigger/);
    expect(getByText('No event has arrived yet.')).toBeInTheDocument();
  });

  it('asks again on Refresh', async () => {
    let isThere = false;
    show(() => page(isThere ? [row('d1', { result: 'ERROR' })] : []));
    const { findByText, getByRole } = await list();
    await findByText('No event has arrived yet.');
    isThere = true;
    await userEvent.click(getByRole('button', { name: 'Refresh' }));
    expect(await findByText(/no run could be started/)).toBeInTheDocument();
  });

  it('offers Retry after an outage, and nothing with an svc that has no such list', async () => {
    let status = 500;
    show(() => HttpResponse.json({ message: 'x' }, { status }));
    const { findByRole } = await list();
    status = 404;
    await userEvent.click(await findByRole('button', { name: /retry/i }));
    await expect.poll(() => screen.queryByRole('region', { name: 'Received events' })).toBeNull();
  });

  it('says at the event types that a change counts after publishing', async () => {
    const inputs = [{ type: InputTypeENUM.STRING, name: 'eventTypes', displayName: 'Event types', info: 'Leave empty for all.' }];
    show(() => page([]), { manifest: { inputs } });
    expect(await screen.findByText('Leave empty for all. The published version decides which events start a run, so a change counts after you publish.')).toBeInTheDocument();
  });
});
