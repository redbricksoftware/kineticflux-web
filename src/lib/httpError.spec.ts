import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import { makeAxiosError } from '@/test/makeAxiosError';
import { httpStatusOf, messageFor } from './httpError';

// Minimal TFunction stand-in: echoes the key back so we can assert the chosen
// key without coupling to the actual copy. The cast mirrors the relativeTime
// spec's `i18n.t.bind(i18n) as TFunction` pattern.
const t = ((key: string) => key) as unknown as TFunction;

describe('httpStatusOf', () => {
  it('returns the numeric status from an axios error with a response', () => {
    expect(httpStatusOf(makeAxiosError(404))).toBe(404);
    expect(httpStatusOf(makeAxiosError(500))).toBe(500);
    expect(httpStatusOf(makeAxiosError(401))).toBe(401);
  });

  it('returns undefined for an axios network error (no response)', () => {
    expect(httpStatusOf(makeAxiosError())).toBeUndefined();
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
    expect(messageFor(makeAxiosError(), t)).toBe('errors.network');
  });

  it('maps a non-axios error to errors.network (no status → treat as outage)', () => {
    expect(messageFor(new Error('weird'), t)).toBe('errors.network');
  });

  it('maps 401 and 403 to errors.unauthorized', () => {
    expect(messageFor(makeAxiosError(401), t)).toBe('errors.unauthorized');
    expect(messageFor(makeAxiosError(403), t)).toBe('errors.unauthorized');
  });

  it('maps 404 to errors.notFound', () => {
    expect(messageFor(makeAxiosError(404), t)).toBe('errors.notFound');
  });

  it('maps other 4xx to errors.badRequest when no server message is present', () => {
    expect(messageFor(makeAxiosError(400), t)).toBe('errors.badRequest');
    expect(messageFor(makeAxiosError(422), t)).toBe('errors.badRequest');
  });

  it('prefers a safe server-provided message for other 4xx when present', () => {
    expect(messageFor(makeAxiosError(400, { message: 'Email already taken' }), t)).toBe(
      'Email already taken',
    );
  });

  it('ignores a non-string server message and falls back to errors.badRequest', () => {
    expect(messageFor(makeAxiosError(400, { message: { nested: true } }), t)).toBe(
      'errors.badRequest',
    );
    expect(messageFor(makeAxiosError(400, { message: '' }), t)).toBe('errors.badRequest');
  });

  it('maps 5xx to errors.serverError', () => {
    expect(messageFor(makeAxiosError(500), t)).toBe('errors.serverError');
    expect(messageFor(makeAxiosError(503), t)).toBe('errors.serverError');
  });

  it('falls back to errors.generic for an unexpected status (1xx/2xx/3xx)', () => {
    expect(messageFor(makeAxiosError(204), t)).toBe('errors.generic');
    expect(messageFor(makeAxiosError(302), t)).toBe('errors.generic');
  });
});
