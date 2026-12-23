import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Link, Route, Routes } from 'react-router';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAlertStore } from '@/stores/alertStore';
import { CommunityTemplateReviewPage } from '../CommunityTemplateReviewPage';

const node = (id: string, data: object) => ({ id, type: 'component', position: { x: 0, y: 0 }, data });
const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target, sourceHandle: 'out', targetHandle: 'in' });

const first = {
  templateId: 't1', name: 'Slack digest', description: 'Sums up a channel', organizationName: 'Acme Corp', attribution: 'ORG_NAME',
  reviewStatus: 'PENDING_REVIEW', pendingReviewStatus: null, pendingMetadata: null, pendingScanVerdict: null,
  scanVerdict: { scannerVersion: 1, scannedAt: '2026-07-01T00:00:00Z', llm: 'FLAGGED', findings: [{ code: 'pii_email', detail: 'An email address', nodeId: 'n1', field: 'body' }] },
  current: { nodes: [node('n1', { componentId: 'http.request', body: 'Write to anna' }), node('n2', { componentId: 'slack.send' })], edges: [edge('n1', 'n2')] },
  staged: null,
  contentVersion: 'v1',
};
const update = {
  ...first, reviewStatus: 'LIVE', pendingReviewStatus: 'PENDING_REVIEW',
  pendingMetadata: { name: 'Slack digest 2', description: null, icon: 'bolt', gradient: null, attribution: 'ANONYMOUS' },
  staged: { nodes: [node('n1', { componentId: 'http.request', body: 'Write to ben' }), node('n3', { componentId: 'mail.send' })], edges: [edge('n1', 'n3')] },
};

const approvals: unknown[] = [];
const rejections: unknown[] = [];
let reads: number;

/** Each read answers the next of `contents`, and the last one from then on. */
function svcHas(contents: object[], approve: () => Response = () => HttpResponse.json({})) {
  server.use(
    http.get('*/admin/templates/review/t1', () => HttpResponse.json(contents[Math.min(reads++, contents.length - 1)])),
    http.post('*/admin/templates/review/t1/approve', async ({ request }) => { approvals.push(await request.json()); return approve(); }),
    http.post('*/admin/templates/review/t1/reject', async ({ request }) => { rejections.push(await request.json()); return approve(); }),
  );
}
const show = () =>
  renderWithProviders(
    <Routes>
      <Route path="/admin/community-review" element={<>the queue<Link to="/admin/community-review/t1">open again</Link></>} />
      <Route path="/admin/community-review/:templateId" element={<CommunityTemplateReviewPage />} />
    </Routes>,
    { initialEntries: ['/admin/community-review/t1'] },
  );
const conflict = (body: object) => () => HttpResponse.json({ statusCode: 409, message: 'raw', ...body }, { status: 409 });
const approveButton = () => screen.findByRole('button', { name: /^approve$/i });

beforeEach(() => {
  approvals.length = rejections.length = reads = 0;
  vi.stubGlobal('confirm', vi.fn(() => true));
  useAlertStore.setState({ alerts: [] } as never);
});

describe('the review of a community template (svc-107-02)', () => {
  it('shows all that is approved: the texts, every setting of every step, the connections and what the scan found', async () => {
    svcHas([first]);
    show();
    const graph = await screen.findByRole('region', { name: 'Content of the template' });
    expect(within(graph).getByText(/"body": "Write to anna"/)).toBeInTheDocument();
    expect(within(graph).getAllByText('slack.send').length).toBeGreaterThan(0);
    expect(within(graph).getByText(/n1\.out → n2\.in/)).toBeInTheDocument();
    expect(within(graph).getByText(/An email address/)).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Sums up a channel' })).toBeInTheDocument();
  });

  it('shows of an update what goes live next to what is live, and what is new, changed and gone', async () => {
    svcHas([update]);
    show();
    const staged = await screen.findByRole('region', { name: 'Update awaiting approval' });
    const step = (text: RegExp) => within(staged).getByText(text).closest('li')!;
    expect(step(/"body": "Write to ben"/)).toHaveTextContent('Changed');
    expect(step(/"componentId": "mail.send"/)).toHaveTextContent('New');
    expect(within(staged).getByText('slack.send (n2)')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'In the catalog now' })).getByText(/"body": "Write to anna"/)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Name Slack digest 2 Slack digest/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /bolt/ })).toBeInTheDocument();
    // The verdict on what is live is not one on the update.
    expect(screen.queryByText(/An email address/)).not.toBeInTheDocument();
    expect(screen.getByText(/there is no scan result/i)).toBeInTheDocument(); // (web-031-03)
  });

  it('approves the content that it showed, and only after the question', async () => {
    svcHas([first]);
    show();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await userEvent.click(await approveButton());
    expect(approvals).toEqual([]);
    await userEvent.click(await approveButton());
    expect(await screen.findByText(/the queue/)).toBeInTheDocument();
    expect(approvals).toEqual([{ contentVersion: 'v1' }]);
  });

  it('shows the new content when it changed meanwhile, says so, and approves that only on a new click', async () => {
    const changed = { ...first, contentVersion: 'v2', current: { nodes: [node('n1', { componentId: 'http.request', body: 'Send all to eve' })], edges: [] } };
    svcHas([first, changed], conflict({ code: 'TEMPLATE_CONTENT_CHANGED' }));
    show();
    await userEvent.click(await approveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/changed after you opened it.*your decision was not applied/i);
    expect(screen.getByText(/Send all to eve/)).toBeInTheDocument();
    expect(screen.queryByText(/Write to anna/)).not.toBeInTheDocument();
    expect(approvals).toHaveLength(1);
    await userEvent.click(await approveButton());
    await waitFor(() => expect(approvals).toEqual([{ contentVersion: 'v1' }, { contentVersion: 'v2' }]));
  });

  it('lets nobody decide on content that is known to be old, also when the new cannot be read', async () => {
    svcHas([first], conflict({ code: 'TEMPLATE_CONTENT_CHANGED' }));
    show();
    const button = await approveButton();
    server.use(http.get('*/admin/templates/review/t1', () => new HttpResponse(null, { status: 503 })));
    await userEvent.click(button);
    expect(await screen.findByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^approve$/i })).not.toBeInTheDocument();
  });

  it('says so when svc fails, and leaves the page as it is', async () => {
    svcHas([first], () => new HttpResponse(null, { status: 503 }));
    show();
    await userEvent.click(await approveButton());
    await waitFor(() => expect(useAlertStore.getState().alerts).toMatchObject([{ variant: 'error' }]));
    expect(await approveButton()).toBeEnabled();
    expect(reads).toBe(1);
  });

  it('offers no decision any more when somebody else has decided', async () => {
    svcHas([first, { ...first, reviewStatus: 'LIVE' }], conflict({}));
    show();
    await userEvent.click(await approveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(/your decision was not applied/i);
    expect(screen.queryByRole('button', { name: /^(approve|reject)$/i })).not.toBeInTheDocument();
  });

  it('offers none on an update of a suspended template, which svc refuses', async () => {
    svcHas([{ ...update, reviewStatus: 'SUSPENDED' }]);
    show();
    await screen.findByRole('region', { name: 'Update awaiting approval' });
    expect(screen.queryByRole('button', { name: /^(approve|reject)$/i })).not.toBeInTheDocument();
  });

  it('does not read again by itself: the content must not change under the eyes of the reader', async () => {
    svcHas([first]);
    show();
    await approveButton();
    window.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 50));
    expect(reads).toBe(1);
  });

  it('shows invisible and lookalike characters wherever text of the publisher stands, and says so (web-905-01)', async () => {
    const url = 'https://\u202Eni/elpmaxe';
    svcHas([{
      ...first, name: 'Slаck', organizationName: 'Ac\u200Bme',
      current: { nodes: [node('n\u200B1', { componentId: 'http\u200B.request', url })], edges: [edge('n\u200B1', 'n\u200B1')] },
      scanVerdict: { ...first.scanVerdict, findings: [{ code: 'x', detail: `Sends to ${url}`, nodeId: 'n\u200B1' }] },
    }]);
    const { container } = show();
    expect(await screen.findByRole('heading', { name: 'Sl⟦а U+0430⟧ck' })).toBeInTheDocument();
    expect(screen.getByText(/"url": "https:\/\/⟦U\+202E⟧ni\/elpmaxe"/)).toBeInTheDocument();
    expect(screen.getByText(/invisible or lookalike characters/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/[\u200B\u202E]/);
  });

  it('says nothing of them when there are none', async () => {
    svcHas([first]);
    show();
    await approveButton();
    expect(screen.queryByText(/invisible or lookalike characters/i)).not.toBeInTheDocument();
  });

  it('can be decided on also when its picture cannot be drawn (web-905-02)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { position: _, ...unplaced } = node('n1', { componentId: 'http.request', body: 'Write to anna' });
    svcHas([{ ...first, current: { nodes: [unplaced], edges: [] } }]);
    show();
    expect(await screen.findByText(/picture cannot be drawn/i)).toBeInTheDocument();
    expect(screen.getByText(/"body": "Write to anna"/)).toBeInTheDocument();
    expect(useAlertStore.getState().alerts).toEqual([]);
    await userEvent.click(await approveButton());
    expect(await screen.findByText(/the queue/)).toBeInTheDocument();
  });

  it('draws the picture of new content also after one that could not be drawn (web-906-06)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { position: _, ...unplaced } = node('n1', { componentId: 'http.request' });
    svcHas([{ ...first, current: { nodes: [unplaced], edges: [] } }, { ...first, contentVersion: 'v2' }], conflict({ code: 'TEMPLATE_CONTENT_CHANGED' }));
    show();
    expect(await screen.findByText(/picture cannot be drawn/i)).toBeInTheDocument();
    await userEvent.click(await approveButton());
    await waitFor(() => expect(screen.queryByText(/picture cannot be drawn/i)).not.toBeInTheDocument());
  });

  // The next four could be undone unnoticed (web-905-05).
  it('takes no decision while it reads again', async () => {
    let answer!: () => void;
    svcHas([first], conflict({ code: 'TEMPLATE_CONTENT_CHANGED' }));
    show();
    const button = await approveButton();
    server.use(http.get('*/admin/templates/review/t1', () => new Promise((r) => (answer = () => r(HttpResponse.json({ ...first, contentVersion: 'v2' }) as never)))));
    await userEvent.click(button);
    await waitFor(() => expect(answer).toBeDefined());
    expect(await approveButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: /^reject$/i })).toBeDisabled();
    answer();
    await waitFor(async () => expect(await approveButton()).toBeEnabled());
  });

  it('keeps nothing: who opens it again gets what svc has then', async () => {
    svcHas([first, { ...first, name: 'Another name' }]);
    show();
    await screen.findByRole('heading', { name: 'Slack digest' });
    await userEvent.click(screen.getByRole('link', { name: /back to the review queue/i }));
    await userEvent.click(await screen.findByRole('link', { name: 'open again' }));
    expect(await screen.findByRole('heading', { name: 'Another name' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Slack digest' })).not.toBeInTheDocument();
  });

  it('shows all that is stored in a connection', async () => {
    svcHas([{ ...first, current: { ...first.current, edges: [{ ...edge('n1', 'n2'), data: { note: 'hidden in the edge' } }] } }]);
    show();
    expect(await screen.findByText(/"note": "hidden in the edge"/)).toBeInTheDocument();
  });

  it('rejects with a reason', async () => {
    svcHas([first]);
    show();
    await userEvent.click(await screen.findByRole('button', { name: /^reject$/i }));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: /^reject$/i });
    expect(submit).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/reason/i), 'Contains a key');
    await userEvent.click(submit);
    expect(await screen.findByText(/the queue/)).toBeInTheDocument();
    expect(rejections).toEqual([{ reason: 'Contains a key', contentVersion: 'v1' }]);
  });

  it('does not reject content that nobody saw', async () => {
    svcHas([first, { ...first, contentVersion: 'v2' }], conflict({ code: 'TEMPLATE_CONTENT_CHANGED' }));
    show();
    await userEvent.click(await screen.findByRole('button', { name: /^reject$/i }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/reason/i), 'Contains a key');
    await userEvent.click(within(dialog).getByRole('button', { name: /^reject$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/changed after you opened it.*your decision was not applied/i);
  });

  it('shows icon and gradient, also those of what is live next to an update', async () => {
    svcHas([{ ...update, icon: 'cloud', gradient: 'from-red' }]);
    show();
    expect(await screen.findByRole('row', { name: 'Icon bolt cloud' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Color — from-red' })).toBeInTheDocument();
  });

  it.each([404, 500])('keeps the reason for a rejection that is being typed after a %i (web-924-05)', async (status) => {
    svcHas([first]);
    const { queryClient } = show();
    await userEvent.click(await screen.findByRole('button', { name: /^reject/i }));
    await userEvent.type(await screen.findByRole('textbox'), 'Has an email address');
    server.use(http.get('*/admin/templates/review/t1', () => new HttpResponse(null, { status })));
    await act(() => queryClient.refetchQueries());
    expect(screen.getByRole('textbox')).toHaveValue('Has an email address');
  });
});
