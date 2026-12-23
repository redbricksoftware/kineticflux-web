import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import i18n from '@/i18n';
import { useAuthStore } from '@/auth/authStore';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useComponentAssistStream } from '../useComponentAssistStream';

// With the real SSE library, whose retries have no limit of their own (web-909-03).
const refresh = vi.fn();
const fetchMock = vi.fn();
const sse = (body: string) => () => Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
const status = (code: number) => () => Promise.resolve(new Response('', { status: code }));
const proposal = `event: tool-result\ndata: ${JSON.stringify({ messageId: 'm', callId: 'c', result: { patch: { a: 1 }, rationale: 'r' } })}\n\n`;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  refresh.mockReset().mockResolvedValue('t');
  useAuthStore.setState({ accessToken: 't', refreshAccessToken: refresh });
  useComponentAssistStore.setState({ proposal: null, error: null, streaming: false, abortController: null });
});
afterEach(() => {
  useComponentAssistStore.getState().abortController?.abort();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function ask() {
  const { result } = renderHook(() => useComponentAssistStream('o', 'f'));
  void result.current('v', 'change it');
  await vi.advanceTimersByTimeAsync(60_000);
  return useComponentAssistStore.getState();
}

it.each([500, 502])('says that the assistant had an error after a %s, and does not run the model again (web-915-03)', async (code) => {
  fetchMock.mockImplementation(status(code));
  expect(await ask()).toMatchObject({ streaming: false, error: { code: 'stream_error' } });
  expect(i18n.exists('assist:error.stream_error')).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('gives up when a fresh token is refused again and again', async () => {
  fetchMock.mockImplementation(status(401));
  expect(await ask()).toMatchObject({ streaming: false, error: { code: 'auth_retry_exhausted' } });
  expect(fetchMock.mock.calls.length).toBeLessThan(6);
});

it('gives up at once when the session is over', async () => {
  fetchMock.mockImplementation(status(401));
  refresh.mockRejectedValue(new Error('no session'));
  expect(await ask()).toMatchObject({ streaming: false, error: { code: 'auth_refresh_failed' } });
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('says that the connection was lost when no answer came', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  expect(await ask()).toMatchObject({ streaming: false, error: { code: 'STREAM_ERROR' } });
});

it.each([['nothing', ''], ['only a call', 'event: tool-call\ndata: {}\n\n']])('says so when the stream ends early with %s', async (_name, body) => {
  fetchMock.mockImplementation(sse(body));
  expect(await ask()).toMatchObject({ streaming: false, error: { code: 'STREAM_ERROR' } });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
  ['a proposal without the last frame', proposal, null],
  ['an error of svc', 'event: error\ndata: {"code":"stream_error","message":"m"}\n\n', { code: 'stream_error', message: 'm' }],
  ['done', 'event: done\ndata: {}\n\n', null],
])('leaves %s as it is', async (_name, body, error) => {
  fetchMock.mockImplementation(sse(body));
  expect((await ask()).error).toEqual(error);
});

it.each([
  [403, { code: 'assist_disabled', message: 'm' }, 'assist_disabled'],
  [503, { code: 'assist_org_not_configured', message: 'm' }, 'assist_org_not_configured'],
  [503, { code: 'assist_platform_not_configured', message: 'm' }, 'assist_platform_not_configured'],
  [403, { message: 'Forbidden resource' }, 'tool_permission_denied'],
  [404, { message: 'vertex v not found' }, 'step_not_found'],
  [429, { message: 'Too many' }, 'rate_limited'],
])('names the reason of a refusal with %s and %j', async (code, body, expected) => {
  fetchMock.mockImplementation(() => Promise.resolve(Response.json(body, { status: code })));
  expect(await ask()).toMatchObject({ streaming: false, error: { code: expected } });
  expect(i18n.exists(`assist:error.${expected}`)).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
