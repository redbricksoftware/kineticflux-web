import { describe, it, expect, beforeEach } from 'vitest';
import { reportError, summarizeError } from '../reportError';
import { useErrorConsoleStore } from '@/stores/errorConsoleStore';
import { useErrorModalStore } from '@/stores/errorModalStore';
import { useAlertStore } from '@/stores/alertStore';

describe('summarizeError', () => {
  it('summarizes save errors with a validation count', () => {
    const err = {
      response: {
        data: {
          message: 'Flow graph invalid',
          errors: [
            { code: 'UNKNOWN_INPUT', nodeId: 'a', inputName: 'componentVersion' },
            { code: 'UNKNOWN_INPUT', nodeId: 'b', inputName: 'componentVersion' },
          ],
        },
      },
    };
    expect(summarizeError(err, 'save')).toMatch(/2 validation errors/);
  });

  it('summarizes axios HTTP errors by status', () => {
    const err = { response: { status: 500, data: {} }, message: 'Request failed with status code 500' };
    expect(summarizeError(err, 'load')).toMatch(/500/);
  });

  it('truncates Error.message to 120 chars', () => {
    const long = 'word '.repeat(60);
    const summary = summarizeError(new Error(long), 'save');
    expect(summary.length).toBeLessThanOrEqual(123); // 120 + ellipsis
    expect(summary.endsWith('…')).toBe(true);
  });

  it('shows no part of a credential, wherever the text is cut', () => {
    const key = `ghp_${'aB3dE6gH9k'.repeat(4).slice(0, 36)}`;
    for (const words of [0, 5, 16, 20, 23]) expect(summarizeError(new Error(`${'word '.repeat(words)}${key} was refused`), 'save')).not.toContain('ghp_');
    expect(summarizeError({ message: `${'word '.repeat(23)}postgres://app:hunter2pw9@db.invalid/x` }, 'save')).toBe(`${'word '.repeat(23)}…`);
  });

  it('is not slow for a long word before the cut', () => {
    const url = `https://db.invalid/${'orders/'.repeat(12)}`;
    expect(summarizeError(new Error(`${url} ${'word '.repeat(20)}`), 'save')).toBe(`${url} ${'word '.repeat(3)}…`);
  });

  it.each(['§', '·', '–', '’'])('shows no start of a password with a "%s" in it (web half of svc-967-04)', (sign) => {
    expect(summarizeError(new Error(`${'word '.repeat(22)}geheim${sign}2pw9 x`), 'save')).toBe(`${'word '.repeat(22)}…`);
  });

  it('keeps a text without spaces, but no part of a word with a letter that is not ASCII', () => {
    expect(summarizeError({ message: `${'word '.repeat(22)}geheimö2pw9 x` }, 'save')).toBe(`${'word '.repeat(22)}…`);
    expect(summarizeError(new Error('接続できませんでした。'.repeat(20)), 'save')).toBe(`${'接続できませんでした。'.repeat(20).slice(0, 120)}…`);
  });

  it('falls back to "unknown" for non-error inputs', () => {
    expect(summarizeError(undefined, 'save')).toMatch(/wrong|unknown/i);
  });
});

describe('reportError', () => {
  beforeEach(() => {
    useErrorConsoleStore.setState({ entries: [], muted: new Set() });
    useErrorModalStore.setState({ entry: null });
    useAlertStore.setState({ alerts: [] });
  });

  it('captures into the console store always', () => {
    reportError({ id: 'canvas.save', boundary: 'save', error: new Error('boom') });
    expect(useErrorConsoleStore.getState().entries).toHaveLength(1);
  });

  it('fires a toast by default', () => {
    reportError({ id: 'canvas.save', boundary: 'save', error: new Error('boom') });
    expect(useAlertStore.getState().alerts).toHaveLength(1);
    expect(useAlertStore.getState().alerts[0]!.variant).toBe('error');
    expect(useAlertStore.getState().alerts[0]!.ttl).toBeNull();
  });

  it('shows one toast per error id, with the latest of it (web-023-02)', () => {
    reportError({ id: 'token-svc.error', boundary: 'http', error: new Error('first') });
    reportError({ id: 'save-flow', boundary: 'save', error: new Error('other') });
    reportError({ id: 'token-svc.error', boundary: 'http', error: new Error('second') });

    expect(useAlertStore.getState().alerts.map((a) => a.title)).toEqual(['second', 'other']);
  });

  it('toast.action opens the details modal with the captured entry', () => {
    reportError({ id: 'canvas.save', boundary: 'save', error: new Error('boom') });
    const alert = useAlertStore.getState().alerts[0]!;
    alert.action?.onClick();
    const modalEntry = useErrorModalStore.getState().entry;
    expect(modalEntry?.id).toBe('canvas.save');
  });

  it('suppresses toast when toast=false', () => {
    reportError({ id: 'canvas.save', boundary: 'save', error: new Error('boom'), toast: false });
    expect(useAlertStore.getState().alerts).toHaveLength(0);
    expect(useErrorConsoleStore.getState().entries).toHaveLength(1);
  });

  it('skips toast and console when id is muted', () => {
    useErrorConsoleStore.getState().mute('canvas.save');
    reportError({ id: 'canvas.save', boundary: 'save', error: new Error('boom') });
    expect(useAlertStore.getState().alerts).toHaveLength(0);
    expect(useErrorConsoleStore.getState().entries).toHaveLength(0);
  });

  it('respects summaryOverride', () => {
    reportError({
      id: 'canvas.save',
      boundary: 'save',
      error: new Error('boom'),
      summaryOverride: 'Custom summary',
    });
    expect(useAlertStore.getState().alerts[0]!.title).toBe('Custom summary');
    expect(useErrorConsoleStore.getState().entries[0]!.summary).toBe('Custom summary');
  });

  // W28a — the user-visible summary (toast title + console summary) must never
  // echo secret material from the error body. For axios errors the summary is
  // derived from the HTTP status only; the response body is preserved on the
  // entry's `error`/`raw` (for the details modal) but is NOT put in the summary.
  it('never leaks a bearer token from the axios response body into the summary', () => {
    const leaky = {
      response: {
        status: 401,
        data: {
          message: 'auth failed for Bearer eyJhbGciOiJIUZI1NiIsInR5cCI6IkpXVCJ9.SECRET.sig',
          accessToken: 'eyJhbGciOiJIUZI1NiSECRETTOKEN',
        },
      },
      message: 'Request failed with status code 401 (token eyJhbGciSECRET)',
    };
    reportError({ id: 'http.401', boundary: 'http', error: leaky });

    const title = useAlertStore.getState().alerts[0]!.title;
    const summary = useErrorConsoleStore.getState().entries[0]!.summary;
    for (const text of [title, summary]) {
      expect(text).not.toMatch(/eyJ/); // JWT header prefix
      expect(text).not.toMatch(/SECRET/i);
      expect(text).not.toMatch(/Bearer/i);
      expect(text).not.toMatch(/accessToken/i);
    }
    // It DOES surface the (safe) localized HTTP-status summary.
    expect(title).toMatch(/401/);
  });

  it('never leaks PII from the axios response body into the summary', () => {
    const leaky = {
      response: {
        status: 422,
        data: { message: 'email jane.doe@example.com (org 1234-5678) rejected' },
      },
    };
    reportError({ id: 'http.422', boundary: 'http', error: leaky });

    const title = useAlertStore.getState().alerts[0]!.title;
    expect(title).not.toMatch(/jane\.doe@example\.com/);
    expect(title).not.toMatch(/1234-5678/);
    expect(title).toMatch(/422/);
  });

  // web-14-F6: status-less errors (network layer, plain Error with a
  // credential in .message) must not leak into the toast summary.
  it('does not echo a credential from Error.message in the summary (status-less error)', () => {
    const err = new Error('fetch failed: token=sk_live_supersecret');
    reportError({ id: 'stream.error', boundary: 'stream', error: err });

    const title = useAlertStore.getState().alerts[0]!.title;
    expect(title).not.toMatch(/sk_live_supersecret/);
    expect(title).not.toMatch(/token/i);
    // Falls back to the localized unknown string.
    expect(title).toMatch(/wrong|unknown|error/i);
  });

  it('does not echo a credential embedded in a non-axios .message (status-less error)', () => {
    const err = { message: 'Network error — Authorization: Bearer eyJhbGciSECRET' };
    reportError({ id: 'http.network', boundary: 'http', error: err });

    const title = useAlertStore.getState().alerts[0]!.title;
    expect(title).not.toMatch(/Bearer/i);
    expect(title).not.toMatch(/eyJhbGci/i);
  });

  // XC-secrets-F3: the raw payload stored in the error console must never
  // contain a raw credential value — it should be [redacted].
  it('redacts credential keys in the raw payload stored in the error console', () => {
    const raw = {
      apiKey: 'sk_live_SECRETKEY',
      status: 401,
      body: { accessToken: 'eyJhbGciOiJIUZI1NiIsInR5cCI6IkpXVCJ9', userId: 'u-1' },
    };
    reportError({ id: 'http.raw', boundary: 'http', error: new Error('failed'), raw });

    const entry = useErrorConsoleStore.getState().entries[0]!;
    const storedRaw = entry.raw as Record<string, unknown>;
    expect(storedRaw['apiKey']).toBe('[redacted]');
    expect((storedRaw['body'] as Record<string, unknown>)['accessToken']).toBe('[redacted]');
    // Non-sensitive fields preserved
    expect(storedRaw['status']).toBe(401);
    expect((storedRaw['body'] as Record<string, unknown>)['userId']).toBe('u-1');
  });

  it('redacts credential keys in a plain-object error stored in the error console', () => {
    const error = {
      response: {
        status: 403,
        data: { password: 'hunter2', message: 'Forbidden' },
      },
    };
    reportError({ id: 'http.cred', boundary: 'http', error });

    const entry = useErrorConsoleStore.getState().entries[0]!;
    const storedErr = entry.error as {
      response: { status: number; data: Record<string, unknown> };
    };
    expect(storedErr.response.data['password']).toBe('[redacted]');
    expect(storedErr.response.data['message']).toBe('Forbidden');
    expect(storedErr.response.status).toBe(403);
  });
});
