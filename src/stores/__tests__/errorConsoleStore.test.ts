import { describe, it, expect, beforeEach } from 'vitest';
import axios from 'axios';
import type { InternalAxiosRequestConfig, AxiosResponse } from 'axios';
import { useErrorConsoleStore, RING_CAP, DEDUP_WINDOW_MS } from '../errorConsoleStore';

const MUTE_KEY = 'kf_error_console_muted';

describe('errorConsoleStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
    useErrorConsoleStore.setState({ entries: [], muted: new Set<string>() });
  });
  function pushEntry(id: string, at = Date.now()) {
    useErrorConsoleStore.getState().push({
      id,
      boundary: 'save',
      summary: `summary ${id}`,
      error: new Error(`boom ${id}`),
      at,
    });
  }

  it('inserts entries newest-first', () => {
    pushEntry('a', 1000);
    pushEntry('b', 2000);
    const entries = useErrorConsoleStore.getState().entries;
    expect(entries.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('caps the ring buffer at RING_CAP', () => {
    for (let i = 0; i < RING_CAP + 10; i++) pushEntry(`id-${i}`, i);
    expect(useErrorConsoleStore.getState().entries).toHaveLength(RING_CAP);
  });

  it('dedups within DEDUP_WINDOW_MS and increments count', () => {
    const t0 = 10_000;
    pushEntry('canvas.save', t0);
    pushEntry('canvas.save', t0 + DEDUP_WINDOW_MS - 1);
    const entries = useErrorConsoleStore.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]!.count).toBe(2);
    expect(entries[0]!.at).toBe(t0 + DEDUP_WINDOW_MS - 1);
  });

  it('treats entries outside DEDUP_WINDOW_MS as new', () => {
    const t0 = 10_000;
    pushEntry('canvas.save', t0);
    pushEntry('canvas.save', t0 + DEDUP_WINDOW_MS + 1);
    expect(useErrorConsoleStore.getState().entries).toHaveLength(2);
  });

  // web-36-F4: out-of-order timestamps (entry.at < existing.at) must still
  // dedup if they fall within the window. The old `entry.at - e.at` check was
  // negative → still ≤ DEDUP_WINDOW_MS, which was accidentally correct, but
  // Math.abs makes the invariant explicit and documented.
  it('dedups when a push arrives with an earlier timestamp than the stored entry', () => {
    const t0 = 10_000;
    pushEntry('canvas.save', t0);
    // Push with an earlier timestamp that is still within the window.
    pushEntry('canvas.save', t0 - (DEDUP_WINDOW_MS - 1));
    const entries = useErrorConsoleStore.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]!.count).toBe(2);
  });

  it('mute prevents future inserts and persists to sessionStorage', () => {
    useErrorConsoleStore.getState().mute('canvas.save');
    pushEntry('canvas.save');
    expect(useErrorConsoleStore.getState().entries).toHaveLength(0);
    expect(JSON.parse(sessionStorage.getItem(MUTE_KEY) ?? '[]')).toEqual(['canvas.save']);
  });

  it('hydrates muted set from sessionStorage', async () => {
    sessionStorage.setItem(MUTE_KEY, JSON.stringify(['x', 'y']));
    const { hydrateMutedFromSession } = await import('../errorConsoleStore');
    hydrateMutedFromSession();
    expect(useErrorConsoleStore.getState().muted.has('x')).toBe(true);
    expect(useErrorConsoleStore.getState().muted.has('y')).toBe(true);
  });

  it('clear() empties entries but keeps mute list', () => {
    pushEntry('a');
    useErrorConsoleStore.getState().mute('z');
    useErrorConsoleStore.getState().clear();
    expect(useErrorConsoleStore.getState().entries).toEqual([]);
    expect(useErrorConsoleStore.getState().muted.has('z')).toBe(true);
  });

  // SEV-H regression: an AxiosError carries .config.headers.Authorization
  // with a live Bearer token. The store must project it to a safe plain shape
  // BEFORE storage so JSON.stringify(storedEntry) — used by the clipboard copy
  // path in ErrorConsoleDock — never emits the token.
  it('projects an AxiosError — JSON.stringify of the stored entry contains no Bearer token', () => {
    const SENTINEL = 'SENTINEL-TOKEN-xyz-should-never-appear';

    // Build a real AxiosError with a credential in config.headers.
    const axiosErr = new axios.AxiosError(
      'Request failed with status code 401',
      'ERR_BAD_RESPONSE',
      // config — contains the Authorization header with the live token.
      // Cast via unknown to avoid strict InternalAxiosRequestConfig header typing.
      { headers: { Authorization: `Bearer ${SENTINEL}` } } as unknown as InternalAxiosRequestConfig,
      // request
      {},
      // response — carries validation errors to verify they still render
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
        data: {
          errors: [
            { code: 'UNKNOWN_INPUT', nodeId: 'node-1', inputName: 'apiKey' },
          ],
        },
      } as AxiosResponse,
    );

    useErrorConsoleStore.getState().push({
      id: 'http.axios-test',
      boundary: 'http',
      summary: 'HTTP 401',
      error: axiosErr,
      at: Date.now(),
    });

    const entry = useErrorConsoleStore.getState().entries[0]!;
    const serialized = JSON.stringify(entry);

    // PRIMARY ASSERTION: the sentinel token must NOT appear anywhere in the
    // serialized entry (this would fail without the projectError() call because
    // JSON.stringify would walk the AxiosError's config.headers).
    expect(serialized).not.toContain(SENTINEL);
    expect(serialized).not.toContain('Bearer');

    // SECONDARY: the projected error retains safe fields (message, status).
    const storedErr = entry.error as { message?: string; status?: number; data?: unknown };
    expect(storedErr.message).toContain('401');
    expect(storedErr.status).toBe(401);

    // SECONDARY: validation errors are preserved in the projected data field
    // so that ErrorDetailsModal can still display them.
    const data = storedErr.data as { errors?: Array<{ code: string }> };
    expect(Array.isArray(data?.errors)).toBe(true);
    expect(data.errors![0]!.code).toBe('UNKNOWN_INPUT');
  });

  it('still redacts credential keys in the AxiosError response body after projection', () => {
    const axiosErr = new axios.AxiosError(
      'Request failed',
      'ERR_BAD_RESPONSE',
      {} as InternalAxiosRequestConfig,
      {},
      {
        status: 200,
        statusText: 'OK',
        headers: {},
        config: {} as InternalAxiosRequestConfig,
        data: { apiKey: 'sk_live_exposed', userId: 'u-123' },
      } as AxiosResponse,
    );

    useErrorConsoleStore.getState().push({
      id: 'http.body-secret',
      boundary: 'http',
      summary: 'Response 200',
      error: axiosErr,
      at: Date.now(),
    });

    const storedErr = useErrorConsoleStore.getState().entries[0]!.error as {
      data: Record<string, unknown>;
    };
    // The apiKey in the response body is redacted by the post-projection pass.
    expect(storedErr.data['apiKey']).toBe('[redacted]');
    expect(storedErr.data['userId']).toBe('u-123');
  });
});
