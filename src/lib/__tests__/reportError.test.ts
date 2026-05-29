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
    const long = 'x'.repeat(300);
    const summary = summarizeError(new Error(long), 'save');
    expect(summary.length).toBeLessThanOrEqual(123); // 120 + ellipsis
    expect(summary.endsWith('…')).toBe(true);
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
});
