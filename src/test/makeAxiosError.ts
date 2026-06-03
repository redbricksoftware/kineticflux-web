import { AxiosError, type AxiosResponse } from 'axios';

/**
 * Build a *genuine* AxiosError for tests — the only faithful way to exercise the
 * app's error-classification helpers.
 *
 * `httpStatusOf` / `messageFor` (src/lib/httpError.ts) gate on `isAxiosError(err)`,
 * which checks the `isAxiosError === true` brand that ONLY axios sets. A plain
 * `{ response: { status } }` object therefore classifies as a network error
 * (undefined status), silently mis-exercising those paths. Reject with this
 * helper whenever the code under test runs through httpError.ts.
 *
 *   makeAxiosError(404)              -> 404 response
 *   makeAxiosError(400, { message }) -> 4xx with a server body
 *   makeAxiosError()                 -> network error (no response)
 */
export function makeAxiosError(status?: number, data?: unknown): AxiosError {
  const err = new AxiosError(status === undefined ? 'Network Error' : 'Request failed');
  if (status !== undefined) {
    err.response = {
      status,
      data: data ?? {},
      headers: {},
      config: err.config ?? ({} as AxiosError['config']),
      statusText: '',
    } as AxiosResponse;
  }
  return err;
}
