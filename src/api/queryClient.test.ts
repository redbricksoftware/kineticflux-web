import { describe, it, expect } from 'vitest';
import { AxiosError, type AxiosResponse } from 'axios';
import { shouldRetryQuery, queryClient } from './queryClient';

function axiosErrorWithStatus(status: number): AxiosError {
  const err = new AxiosError('boom');
  err.response = { status } as AxiosResponse;
  return err;
}

describe('shouldRetryQuery', () => {
  it('never retries a 401 (refresh interceptor owns it — no retry storm)', () => {
    expect(shouldRetryQuery(0, axiosErrorWithStatus(401))).toBe(false);
  });

  it('never retries other 4xx (403/404/422)', () => {
    expect(shouldRetryQuery(0, axiosErrorWithStatus(403))).toBe(false);
    expect(shouldRetryQuery(0, axiosErrorWithStatus(404))).toBe(false);
    expect(shouldRetryQuery(0, axiosErrorWithStatus(422))).toBe(false);
  });

  it('retries a 5xx once, then stops', () => {
    expect(shouldRetryQuery(0, axiosErrorWithStatus(500))).toBe(true);
    expect(shouldRetryQuery(1, axiosErrorWithStatus(500))).toBe(false);
  });

  it('retries a network error (no response) once', () => {
    const networkErr = new AxiosError('Network Error');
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
