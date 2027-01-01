import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  apiLogin,
  deleteFlowQuietly,
  expectRunStatus,
  loadState,
  loginInBrowser,
  resetVendorStub,
  runPage,
  svcApi,
  VENDOR_URL,
  vendorRequests,
} from './helpers';

async function connect(page: Page, from: Locator, to: Locator): Promise<void> {
  const [start, end] = [await from.boundingBox(), await to.boundingBox()];
  if (!start || !end) throw new Error('A connection point is not on the screen');
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  await page.mouse.up();
}

test('builds a flow on an empty canvas, maps data, publishes, runs a test, and delivers to the vendor', async ({ page }) => {
  const state = loadState();
  const token = await apiLogin(state.users.orgAOwner.email);
  let flowId: string | undefined;

  await resetVendorStub();
  await loginInBrowser(page, state.users.orgAOwner.email);

  try {
    const created = await svcApi<{ flowId: string }>('POST', `/organizations/${state.orgA.id}/flows`, token, {
      name: `Real First Flow ${Date.now()}`,
      description: '',
    });
    expect(created.status).toBe(201);
    flowId = created.body.flowId;

    await page.goto(`/flows/${flowId}`);
    await expect(page.getByTestId('flow-canvas-drop')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.react-flow__node')).toHaveCount(0);

    await page.getByRole('button', { name: /triggers/i }).click();
    await page.locator('button[data-component-id="generic.webhook_trigger"]').click();
    await page.locator('button[data-component-id="core.data-mapper"]').click();
    await page.locator('button[data-component-id="kineticflux.http_request"]').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.react-flow__node')).toHaveCount(3);
    await page.locator('.react-flow__controls-fitview').click();

    const webhook = page.locator('.react-flow__node', { hasText: 'Webhook' });
    const mapper = page.locator('.react-flow__node', { hasText: 'Data Mapper' });
    const http = page.locator('.react-flow__node', { hasText: 'HTTP Request' });
    await connect(page, webhook.locator('.source[data-handleid="body"]'), mapper.locator('.target[data-handleid="source"]'));
    await connect(page, mapper.locator('.source[data-handleid="result"]'), http.locator('.target[data-handleid="body"]'));
    await expect(page.locator('.react-flow__edge')).toHaveCount(2);

    await mapper.getByTestId('open-data-mapper').click();
    const mapperDialog = page.getByRole('dialog');
    await mapperDialog.getByTestId('source-paste-sample').click();
    const sampleDialog = page.getByRole('dialog').last();
    await sampleDialog.locator('textarea').fill(JSON.stringify({ customer: { name: 'Ada', amount: 42 } }));
    await sampleDialog.getByRole('button', { name: 'Use as source' }).click();
    await mapperDialog.getByRole('button', { name: /add field/i }).click();
    await mapperDialog.getByTestId('field-name-newField').fill('customerName');
    await mapperDialog.locator('[data-mapper-pip="true"][data-side="right"][data-field-path="$.customer.name"]').press('Enter');
    await mapperDialog.locator('[data-mapper-pip="true"][data-side="left"][data-field-path="$.customerName"]').press('Enter');
    await mapperDialog.getByTestId('modal-save').click();
    await expect(mapperDialog).toBeHidden();

    await http.locator('[data-input-row][data-input-name="method"] select').selectOption('POST');
    await http.locator('[data-input-row][data-input-name="bodyType"] select').selectOption('json');
    await http.locator('[data-input-row][data-input-name="url"] input').fill(`${VENDOR_URL}/echo`);

    await page.getByTestId('save-button').click();
    await expect
      .poll(async () => {
        const { body } = await svcApi<{ draftVersion?: { data?: { nodes: unknown[]; edges: unknown[] } } }>(
          'GET',
          `/organizations/${state.orgA.id}/flows/${flowId}`,
          token,
        );
        const graph = body.draftVersion?.data;
        return [graph?.nodes.length, graph?.edges.length];
      })
      .toEqual([3, 2]);

    await page.getByTestId('publish-button').click();
    await page.getByRole('dialog').getByRole('button', { name: /publish/i }).click();
    await expect(page.getByTestId('pill-status-chip')).toHaveText(/published/i, { timeout: 10_000 });

    const started = page.waitForResponse((res) => res.request().method() === 'POST' && /\/runs$/.test(new URL(res.url()).pathname));
    await page.getByTestId('test-run-button').click();
    const runDialog = page.getByRole('dialog');
    await expect(runDialog.locator('textarea')).toHaveValue(/Ada/);
    await runDialog.getByRole('button', { name: /run test/i }).click();
    const { flowRunId } = (await (await started).json()) as { flowRunId: string };

    await expect
      .poll(async () => (await vendorRequests()).filter((r) => r.path === '/echo').map((r) => [r.method, r.body]), { intervals: [300], timeout: 30_000 })
      .toEqual([['POST', { customerName: 'Ada' }]]);

    await page.goto(runPage(state.orgA.id, flowRunId));
    await expectRunStatus(page, 'Completed');
  } finally {
    await deleteFlowQuietly(token, state.orgA.id, flowId);
  }
});
