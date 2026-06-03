import { describe, it, expect } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import type { TFunction } from 'i18next';
import { httpStatusOf, messageFor } from './httpError';

function axiosErrorWithStatus(status: number, data?: unknown): AxiosError {
  const err = new AxiosError('boom');
  err.response = { status, data } as AxiosResponse;
  return err;
}

function axiosNetworkError(): AxiosError {
  // No `.response` → axios network/timeout/CORS failure.
  return new AxiosError('Network Error');
}

// Minimal TFunction stand-in: echoes the key back so we can assert the chosen
// key without coupling to the actual copy. The cast mirrors the relativeTime
// spec's `i18n.t.bind(i18n) as TFunction` pattern.
const t = ((key: string) => key) as unknown as TFunction;

describe('httpStatusOf', () => {
  it('returns the numeric status from an axios error with a response', () => {
    expect(httpStatusOf(axiosErrorWithStatus(404))).toBe(404);
    expect(httpStatusOf(axiosErrorWithStatus(500))).toBe(500);
    expect(httpStatusOf(axiosErrorWithStatus(401))).toBe(401);
  });

  it('returns undefined for an axios network error (no response)', () => {
    expect(httpStatusOf(axiosNetworkError())).toBeUndefined();
  });

  it('returns undefined for a plain Error', () => {
    expect(httpStatusOf(new Error('weird'))).toBeUndefined();
  });

  it('returns undefined for a non-error value', () => {
    expect(httpStatusOf('nope')).toBeUndefined();
    expect(httpStatusOf(undefined)).toBeUndefined();
    expect(httpStatusOf(null)).toBeUndefined();
    expect(httpStatusOf({ response: { status: 500 } })).toBeUndefined();
  });
});

describe('messageFor', () => {
  it('maps a network error (undefined status) to errors.network', () => {
    expect(messageFor(axiosNetworkError(), t)).toBe('errors.network');
  });

  it('maps a non-axios error to errors.network (no status → treat as outage)', () => {
    expect(messageFor(new Error('weird'), t)).toBe('errors.network');
  });

  it('maps 401 and 403 to errors.unauthorized', () => {
    expect(messageFor(axiosErrorWithStatus(401), t)).toBe('errors.unauthorized');
    expect(messageFor(axiosErrorWithStatus(403), t)).toBe('errors.unauthorized');
  });

  it('maps 404 to errors.notFound', () => {
    expect(messageFor(axiosErrorWithStatus(404), t)).toBe('errors.notFound');
  });

  it('maps other 4xx to errors.badRequest when no server message is present', () => {
    expect(messageFor(axiosErrorWithStatus(400), t)).toBe('errors.badRequest');
    expect(messageFor(axiosErrorWithStatus(422), t)).toBe('errors.badRequest');
  });

  it('prefers a safe server-provided message for other 4xx when present', () => {
    expect(messageFor(axiosErrorWithStatus(400, { message: 'Email already taken' }), t)).toBe(
      'Email already taken',
    );
  });

  it('ignores a non-string server message and falls back to errors.badRequest', () => {
    expect(messageFor(axiosErrorWithStatus(400, { message: { nested: true } }), t)).toBe(
      'errors.badRequest',
    );
    expect(messageFor(axiosErrorWithStatus(400, { message: '' }), t)).toBe('errors.badRequest');
  });

  it('maps 5xx to errors.serverError', () => {
    expect(messageFor(axiosErrorWithStatus(500), t)).toBe('errors.serverError');
    expect(messageFor(axiosErrorWithStatus(503), t)).toBe('errors.serverError');
  });

  it('falls back to errors.generic for an unexpected status (1xx/2xx/3xx)', () => {
    expect(messageFor(axiosErrorWithStatus(204), t)).toBe('errors.generic');
    expect(messageFor(axiosErrorWithStatus(302), t)).toBe('errors.generic');
  });
});
