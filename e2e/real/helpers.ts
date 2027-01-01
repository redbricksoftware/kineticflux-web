import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export interface SeededUser {
  userId?: string;
  email: string;
  name?: string;
}

export interface E2eState {
  orgA: { id: string; name: string };
  orgB: { id: string; name: string };
  users: {
    superAdmin: SeededUser;
    orgAOwner: SeededUser;
    orgAOperator: SeededUser;
    orgAViewer: SeededUser;
    orgBOwner: SeededUser;
  };
}

export interface VendorRecordedRequest {
  id: string;
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  rawBody: string;
  receivedAt?: string;
  startedAt?: string;
  delayedMs?: number;
  completed?: boolean;
  closedEarly?: boolean;
  closedAt?: string | null;
  status?: number;
}

export const SVC_URL = (process.env.KF_E2E_SVC_URL ?? 'http://127.0.0.1:13000').replace(/\/+$/, '');
export const GATEWAY_URL = (process.env.KF_E2E_GATEWAY_URL ?? 'http://127.0.0.1:13003').replace(/\/+$/, '');
export const MAILPIT_URL = (process.env.KF_E2E_MAILPIT_URL ?? 'http://127.0.0.1:18025').replace(/\/+$/, '');
export const VENDOR_URL = (process.env.KF_E2E_VENDOR_URL ?? 'http://127.0.0.1:19090').replace(/\/+$/, '');

export function testPassword(): string {
  const pw = process.env.KF_E2E_PASSWORD ?? '';
  if (!pw.trim()) throw new Error('KF_E2E_PASSWORD must be set (run via e2e/real/run.sh)');
  return pw;
}

export function loadState(): E2eState {
  const statePath = process.env.KF_E2E_STATE_FILE;
  if (!statePath) throw new Error('KF_E2E_STATE_FILE must be set (run via e2e/real/run.sh)');
  return JSON.parse(readFileSync(statePath, 'utf8')) as E2eState;
}

export async function apiLogin(email: string): Promise<string> {
  const res = await fetch(`${SVC_URL}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ emailOrUserName: email, password: testPassword() }),
  });
  if (!res.ok) throw new Error(`Login failed for ${email}: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { accessToken?: string };
  if (!data.accessToken) throw new Error(`Login returned no accessToken for ${email}`);
  return data.accessToken;
}

export async function svcApi<T = unknown>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  token: string,
  body?: unknown,
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${SVC_URL}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: res.status, body: parsed as T };
}

export async function loginInBrowser(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(testPassword());
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 15_000 });
}

export async function resetVendorStub(): Promise<void> {
  const res = await fetch(`${VENDOR_URL}/reset`, { method: 'POST' });
  expect(res.ok, `vendor /reset failed: ${res.status}`).toBe(true);
}

export async function vendorRequests(): Promise<VendorRecordedRequest[]> {
  const res = await fetch(`${VENDOR_URL}/requests`);
  expect(res.ok, `vendor /requests failed: ${res.status}`).toBe(true);
  return (await res.json()) as VendorRecordedRequest[];
}

export async function clearMailpit(): Promise<void> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/messages`, { method: 'DELETE' });
  expect(res.ok, `Mailpit clear failed: ${res.status}`).toBe(true);
}

export async function waitForMailMatching(
  recipientEmail: string,
  timeoutMs = 20_000,
): Promise<{ subject: string; text: string; html: string }> {
  let found: { subject: string; text: string; html: string } | null = null;
  await expect
    .poll(
      async () => {
        const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
        if (!res.ok) return false;
        const data = (await res.json()) as { messages?: Array<{ ID: string; Subject: string; To?: Array<{ Address: string }> }> };
        const msg = (data.messages ?? []).find((m) =>
          (m.To ?? []).some((to) => to.Address.toLowerCase() === recipientEmail.toLowerCase()),
        );
        if (!msg) return false;
        const detailRes = await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`);
        if (!detailRes.ok) return false;
        const detail = (await detailRes.json()) as { Subject?: string; Text?: string; HTML?: string };
        found = {
          subject: detail.Subject ?? msg.Subject,
          text: detail.Text ?? '',
          html: detail.HTML ?? '',
        };
        return true;
      },
      { intervals: [300], timeout: timeoutMs },
    )
    .toBe(true);
  if (!found) throw new Error(`No email arrived for ${recipientEmail}`);
  return found;
}

export function signWebhook(rawBody: string, secret: string, timestampSec: string): string {
  const hex = createHmac('sha256', secret).update(`${timestampSec}.${rawBody}`, 'utf8').digest('hex');
  return `sha256=${hex}`;
}

/** By the id of the step. */
type TriggerSecrets = Record<string, { signingSecret?: string; pollingSecret?: string }>;

export const runPage = (orgId: string, flowRunId: string): string => `/organizations/${orgId}/runs/${flowRunId}/inspect`;

export async function expectRunStatus(page: Page, status: 'Completed' | 'Error' | 'Cancelled'): Promise<void> {
  await expect(page.locator('header').getByText(status, { exact: true })).toBeVisible({ timeout: 30_000 });
}

/** Reads the live events of a run from the gateway until it has ended. */
export async function readRunEvents(token: string, orgId: string, flowRunId: string): Promise<string[]> {
  const res = await fetch(`${GATEWAY_URL}/organizations/${orgId}/runs/${flowRunId}/events`, {
    headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' },
    signal: AbortSignal.timeout(30_000),
  });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('text/event-stream');
  const events: string[] = [];
  let text = '';
  const decoder = new TextDecoder();
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    text += decoder.decode(chunk, { stream: true });
    const lines = text.split('\n');
    text = lines.pop() ?? '';
    for (const line of lines) {
      if (line.startsWith('event:')) events.push(line.slice('event:'.length).trim());
    }
    if (events.includes('run-finished')) break;
  }
  return events;
}

export async function createPublishedFlow(
  token: string,
  orgId: string,
  name: string,
  graph: unknown,
): Promise<{ flowId: string; triggerSecrets: TriggerSecrets }> {
  const created = await svcApi<{ flowId: string }>('POST', `/organizations/${orgId}/flows`, token, {
    name,
    description: '',
  });
  expect(created.status, `create flow: ${JSON.stringify(created.body)}`).toBe(201);
  const flowId = created.body.flowId;

  // The secrets of a new trigger are shown once: in the answer to the save that brings it.
  const patched = await svcApi<{ triggerSecrets?: TriggerSecrets }>('PATCH', `/organizations/${orgId}/flows/${flowId}`, token, { data: graph });
  expect(patched.status, `patch flow: ${JSON.stringify(patched.body)}`).toBe(200);

  const published = await svcApi('POST', `/organizations/${orgId}/flows/${flowId}/publish`, token);
  expect(published.status, `publish flow: ${JSON.stringify(published.body)}`).toBe(200);
  return { flowId, triggerSecrets: patched.body.triggerSecrets ?? {} };
}

export async function deleteFlowQuietly(token: string, orgId: string, flowId: string | undefined): Promise<void> {
  if (!flowId) return;
  await svcApi('DELETE', `/organizations/${orgId}/flows/${flowId}`, token).catch(() => undefined);
}
