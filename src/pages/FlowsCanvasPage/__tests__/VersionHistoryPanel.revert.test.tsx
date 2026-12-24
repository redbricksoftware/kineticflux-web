import { beforeEach, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAlertStore } from '@/stores/alertStore';
import { VersionHistoryView } from '../VersionHistoryPanel';

const missing = (nodeId: string) => ({ code: 'MISSING_REQUIRED_INPUT', nodeId, inputName: 'connectorInstanceId' });

async function ask(hasUnsavedChanges = false) {
  server.use(
    http.get('*/organizations/o/flows/f/versions', () =>
      HttpResponse.json({ items: [{ flowVersionId: 'v1', flowId: 'f', versionNumber: 1, createdAt: new Date().toISOString(), createdByUserId: 'u' }], hasMore: false }),
    ),
    http.get('*/organizations/o/components', () => HttpResponse.json([{ componentId: 'slack.post', displayName: 'Post Message' }])),
    http.get('*/organizations/o/flows/f/versions/v1', () =>
      HttpResponse.json({ data: { nodes: [{ id: 'n1', data: { label: 'Send to Slack', connectorInstanceId: 'gone' } }, { id: 'n2', data: { componentId: 'slack.post', connectorInstanceId: 'gone' } }, { id: 'n3', data: { label: 'New step' } }], edges: [] } }),
    ),
  );
  renderWithProviders(<VersionHistoryView orgId="o" flowId="f" publishedVersionId={null} draftVersionId={null} canPublish hasUnsavedChanges={hasUnsavedChanges} />);
  await userEvent.click(await screen.findByTestId('version-revert-v1'));
  return screen.findByRole('alertdialog').catch(() => screen.findByRole('dialog'));
}

async function revertAnswers(status: number, body: object) {
  await ask();
  server.use(http.post('*/organizations/o/flows/f/revert/v1', () => HttpResponse.json(body, { status })));
  await userEvent.click((await screen.findAllByRole('button', { name: 'Revert' })).at(-1)!);
  await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
  return useAlertStore.getState().alerts[0];
}

beforeEach(() => useAlertStore.setState({ alerts: [] } as never));

it('names the steps whose connection is gone when svc refuses the revert (svc-915-03)', async () => {
  const alert = await revertAnswers(422, { message: 'raw', errors: [missing('n1'), missing('n2')] });
  expect(alert).toMatchObject({ variant: 'error', title: 'v1 cannot be published again' });
  expect(alert!.description).toMatch(/connection of these steps no longer exists: Send to Slack, Post Message\./);
});

it('names the steps whose schedule cannot run (svc-924-05)', async () => {
  const alert = await revertAnswers(422, { errors: [{ code: 'INVALID_SCHEDULE', nodeId: 'n1', message: 'raw' }] });
  expect(alert).toMatchObject({ variant: 'error', title: 'v1 cannot be published again' });
  expect(alert!.description).toMatch(/schedule of these steps cannot run: Send to Slack\./);
});

const upgrade = (nodeId: string, status: string) => ({ code: 'COMPONENT_UPGRADE', nodeId, from: 1, to: 2, status, questions: [{ input: 'a', about: 'value', reason: 'raw' }], message: 'raw' });
it('names the steps whose update asks something (D122)', async () => {
  const asks = await revertAnswers(422, { message: 'Flow graph invalid', errors: [upgrade('n1', 'decide')] });
  expect(asks!.description).toMatch(/only a person can decide what their update should do: Send to Slack\./);
  expect(asks!.description).not.toMatch(/Open “Update Components”|raw/);
});

it('names the steps that are newer than the server (D122)', async () => {
  const newer = await revertAnswers(409, { code: 'COMPONENT_VERSION_NEWER', message: 'raw', errors: [upgrade('n1', 'newer')] });
  expect(newer!.description).toMatch(/Send to Slack.*newer than the server knows/);
});

it('names both when both are wrong', async () => {
  const alert = await revertAnswers(422, { errors: [missing('n2'), { code: 'INVALID_SCHEDULE', nodeId: 'n1', message: 'raw' }] });
  expect(alert!.description).toMatch(/connection .*: Post Message\..*schedule .*: Send to Slack\./);
});

it('says who has the lock (svc-056-03)', async () => {
  const alert = await revertAnswers(409, { code: 'FLOW_LOCKED', lockedByName: 'Ada' });
  expect(alert).toMatchObject({ title: 'v1 cannot be published again' });
  expect(alert!.description).toMatch(/^Ada has locked this flow/);
});

it('says what a version that was never live lacks (svc-056-02)', async () => {
  const alert = await revertAnswers(422, { errors: [missing('n3'), { code: 'MISSING_REQUIRED_INPUT', nodeId: 'n1', inputName: 'channel' }, missing('n2')] });
  expect(alert!.description).toMatch(/no longer exists: Post Message\./);
  expect(alert!.description).toMatch(/New step.*connectorInstanceId/);
  expect(alert!.description).toMatch(/Send to Slack.*channel/);
});

it('asks to try again when the revert fails for another reason', async () => {
  expect(await revertAnswers(503, {})).toMatchObject({ variant: 'error', title: 'Revert failed. Please try again.' });
});

it('says before a revert that the draft is replaced, and that unsaved changes are lost (web-048-03)', async () => {
  const dialog = await ask(true);
  expect(dialog).toHaveTextContent(/your draft is replaced/i);
  expect(dialog).toHaveTextContent(/changes that you have not saved are lost/i);
});

it('speaks of unsaved changes only when there are some', async () => {
  expect(await ask()).not.toHaveTextContent(/not saved/i);
});
