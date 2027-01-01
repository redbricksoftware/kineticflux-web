import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AgentsPage } from './AgentsPage';

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'o-1', useNavOrgId: () => 'o-1' }));

const at = '2026-12-23T10:00:00.000Z';
const agent = { agentId: 'a-1', organizationId: 'o-1', name: 'Plant', status: 'ACTIVE', runsMaxConcurrent: 1, createdDate: at, updatedDate: at, keyFingerprint: 'SHA256:abc', keyEnrolledAt: at };
const received = { secretRefId: 's-1', name: 'ERP password', firstDeliveredAt: at, lastDeliveredAt: at, deliveries: 3, lastFlowRunId: 'r-1' };
const CODE = 'enrol-me-once-1234567890';
const ALL = '/organizations/o-1/agents';

let agents: object[];
let delivery: object;
let calls: string[];
const record = (request: Request) => calls.push(`${request.method} ${new URL(request.url).pathname.split('/agents')[1]}`);

beforeEach(() => {
  agents = [agent];
  delivery = { enabled: false, available: true, agentsWithoutKey: [] };
  calls = [];
  useAlertStore.setState({ alerts: [] });
  useAuthStore.setState({ hasPermission: () => true });
  server.use(
    http.get(ALL, () => HttpResponse.json(agents)),
    http.get(`${ALL}/secret-delivery`, () => HttpResponse.json(delivery)),
    http.put(`${ALL}/secret-delivery`, async ({ request }) => {
      record(request);
      delivery = { ...delivery, ...((await request.json()) as object), agentsWithoutKey: [{ agentId: 'a-2', name: 'Depot' }] };
      return HttpResponse.json(delivery);
    }),
    http.get(`${ALL}/a-1/delivered-secrets`, () => HttpResponse.json([received, { ...received, secretRefId: 's-2', name: null }])),
    http.post(`${ALL}/a-1/enrolment-code`, ({ request }) => {
      record(request);
      return HttpResponse.json({ agentId: 'a-1', enrolmentCode: CODE, enrolmentCodeExpiresAt: at, cliCommand: 'runner agent enrol --code <ENROLMENT_CODE>' });
    }),
    http.post(`${ALL}/a-1/revoke`, ({ request }) => { record(request); return new HttpResponse(null, { status: 204 }); }),
    http.delete(`${ALL}/a-1`, ({ request }) => { record(request); agents = []; return new HttpResponse(null, { status: 204 }); }),
    http.delete(`${ALL}/a-1/key`, ({ request }) => { record(request); agents = [{ ...agent, keyFingerprint: null, keyEnrolledAt: null }]; return new HttpResponse(null, { status: 204 }); }),
  );
});

const show = () => renderWithProviders(<AgentsPage />);
const theSwitch = () => screen.findByRole('switch', { name: 'Send saved secrets to on-prem agents' });
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const confirm = async (name: string) => userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));

describe('saved secrets on agents (D16)', () => {
  it('are sent once somebody turns it on, and it names the agents without a key', async () => {
    show();
    const toggle = await theSwitch();
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(screen.getByText(/has no key and gets no saved secrets: Depot/)).toBeInTheDocument();
  });

  it('cannot be turned on yet, with the reason and not as an error', async () => {
    delivery = { enabled: false, available: false, agentsWithoutKey: [] };
    show();
    expect(await theSwitch()).toBeDisabled();
    expect(screen.getByText(/^Not available yet/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('can still be turned off then', async () => {
    delivery = { enabled: true, available: false, agentsWithoutKey: [] };
    show();
    expect(await theSwitch()).toBeEnabled();
  });

  it.each(['AGENT_UPDATE', 'SECRET_MANAGE'])('cannot be changed without %s, and no key either', async (missing) => {
    useAuthStore.setState({ hasPermission: (_org, permission: PermissionENUM) => permission !== missing });
    show();
    expect(await theSwitch()).toBeDisabled();
    expect(screen.getByText(/you need permission to change agents and to manage secrets/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /key$/ })).not.toBeInTheDocument();
  });

  it('says nothing of them with an older svc', async () => {
    agents = [{ ...agent, keyFingerprint: undefined, keyEnrolledAt: undefined }];
    server.use(http.get(`${ALL}/secret-delivery`, () => HttpResponse.json({ message: 'Validation failed (uuid is expected)' }, { status: 400 })));
    show();
    await screen.findByText('Plant');
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /key$|Received/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('the key of an agent (D16)', () => {
  it('is shown as the CLI shows it, and replaced with a code that is shown once', async () => {
    const { queryClient } = show();
    expect(await screen.findByText('SHA256:abc')).toBeInTheDocument();
    await click('Replace key');
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(CODE);
    expect(dialog).toHaveTextContent('runner agent enrol --code <ENROLMENT_CODE>');
    expect(dialog).toHaveTextContent(/shown only once.*compare the fingerprint/);
    expect(JSON.stringify([queryClient.getQueryCache().getAll().map((q) => q.state), localStorage, sessionStorage])).not.toContain(CODE);
    agents = [{ ...agent, keyFingerprint: 'SHA256:new' }];
    await confirm("Done — I've copied the code");
    expect(await screen.findByText('SHA256:new')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(CODE);
  });

  it('makes one code for two clicks, keeps it on the screen until it is confirmed, and nowhere afterwards', async () => {
    const { queryClient } = show();
    const replace = await screen.findByRole('button', { name: 'Replace key' });
    act(() => { replace.click(); replace.click(); });
    const dialog = await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(document.body);
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    fireEvent.click(document.body);
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent(CODE);
    expect(calls.filter((call) => call.includes('enrolment-code'))).toHaveLength(1);
    await confirm("Done — I've copied the code");
    await waitFor(() => expect(JSON.stringify(queryClient.getMutationCache().getAll().map((m) => m.state))).not.toContain(CODE));
    expect(document.body).not.toHaveTextContent(CODE);
  });

  it('waits for the answer, and can be asked for again after a refusal', async () => {
    let answer = () => {};
    let asked = 0;
    server.use(http.post(`${ALL}/a-1/enrolment-code`, async () => {
      asked += 1;
      await new Promise<void>((resolve) => { answer = resolve; });
      return HttpResponse.json({ message: 'x' }, { status: 503 });
    }));
    show();
    for (const times of [1, 2]) {
      await click('Replace key');
      await waitFor(() => expect(asked).toBe(times));
      expect(screen.getByRole('button', { name: 'Replace key' })).toBeDisabled();
      answer();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Replace key' })).toBeEnabled());
    }
  });

  it('says that only an active agent can enrol one', async () => {
    agents = [{ ...agent, keyFingerprint: null }];
    server.use(http.post(`${ALL}/a-1/enrolment-code`, () => HttpResponse.json({ message: 'Only an active agent can be enrolled.' }, { status: 409 })));
    show();
    expect(await screen.findByText(/^No key:/)).toBeInTheDocument();
    await click('Enrol key');
    await waitFor(() => expect(useAlertStore.getState().alerts.at(-1)?.title).toMatch(/^Only an active agent can enrol a key/));
  });

  it('is removed only after a question', async () => {
    show();
    await click('Remove key');
    expect(calls).toEqual([]);
    await confirm('Remove key');
    expect(await screen.findByText(/^No key:/)).toBeInTheDocument();
    expect(calls).toEqual(['DELETE /a-1/key']);
  });
});

describe('what an agent has received (D16)', () => {
  it('is listed with the last run, and a secret that was deleted by its id', async () => {
    show();
    await click('Received secrets');
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('ERP password')).toBeInTheDocument();
    expect(within(dialog).getByText('Deleted secret (s-2)')).toBeInTheDocument();
    expect(within(dialog).getAllByRole('link', { name: 'Open run' })[0]).toHaveAttribute('href', '/organizations/o-1/runs/r-1/inspect');
    expect(within(dialog).queryByText(/A revoke does not take back/)).not.toBeInTheDocument();
  });

  it.each([['Revoke', 'POST /a-1/revoke'], ['Delete', 'DELETE /a-1']])('is said before and shown after "%s", with what to do', async (action, call) => {
    show();
    await click(action);
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(/It has received 2 secrets and keeps them/));
    await confirm(action);
    const dialog = await screen.findByRole('dialog', { name: 'Secrets that Plant has received' });
    expect(dialog).toHaveTextContent('A revoke does not take back what the agent has already received. Change the values of these secrets.');
    expect(await within(dialog).findByText('ERP password')).toBeInTheDocument();
    expect(calls).toEqual([call]);
  });

  it('is not brought up when there is nothing', async () => {
    let asked = 0;
    server.use(http.get(`${ALL}/a-1/delivered-secrets`, () => { asked++; return HttpResponse.json([]); }));
    show();
    await click('Revoke');
    await waitFor(() => expect(asked).toBe(1));
    await confirm('Revoke');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
