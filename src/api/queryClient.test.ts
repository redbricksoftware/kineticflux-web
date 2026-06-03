import { describe, it, expect } from 'vitest';
import { makeAxiosError } from '@/test/makeAxiosError';
import { shouldRetryQuery, queryClient } from './queryClient';

describe('shouldRetryQuery', () => {
  it('never retries a 401 (refresh interceptor owns it — no retry storm)', () => {
    expect(shouldRetryQuery(0, makeAxiosError(401))).toBe(false);
  });

  it('never retries other 4xx (403/404/422)', () => {
    expect(shouldRetryQuery(0, makeAxiosError(403))).toBe(false);
    expect(shouldRetryQuery(0, makeAxiosError(404))).toBe(false);
    expect(shouldRetryQuery(0, makeAxiosError(422))).toBe(false);
  });

  it('retries a 5xx once, then stops', () => {
    expect(shouldRetryQuery(0, makeAxiosError(500))).toBe(true);
    expect(shouldRetryQuery(1, makeAxiosError(500))).toBe(false);
  });

  it('retries a network error (no response) once', () => {
    const networkErr = makeAxiosError();
    expect(shouldRetryQuery(0, networkErr)).toBe(true);
    expect(shouldRetryQuery(1, networkErr)).toBe(false);
  });

  it('retries a non-axios error once', () => {
    expect(shouldRetryQuery(0, new Error('weird'))).toBe(true);
    expect(shouldRetryQuery(1, new Error('weird'))).toBe(false);
  });
});

describe('queryClient defaults', () => {
  it('disables refetchOnWindowFocus and wires the retry predicate (SSE-paired)', () => {
    const opts = queryClient.getDefaultOptions().queries;
    expect(opts?.refetchOnWindowFocus).toBe(false);
    expect(opts?.retry).toBe(shouldRetryQuery);
  });
});
