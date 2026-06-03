import type { AxiosResponse } from 'axios';

/**
 * Build a faithful-enough AxiosResponse<T> for tests that only read `.data`.
 *
 * Mirrors the shape of makeAxiosError's inline `err.response` stub — a single
 * localized `as AxiosResponse<T>` cast on the returned object keeps the helper
 * itself clean while callers can use `vi.mocked(client.get).mockResolvedValueOnce`
 * without a `as never` escape hatch.
 *
 *   vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ items: [] }))
 *   vi.mocked(client.get).mockResolvedValueOnce(axiosResponse({ id: '1' }, 201))
 */
export function axiosResponse<T>(data: T, status = 200): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status === 200 ? 'OK' : '',
    headers: {},
    config: { headers: {} },
  } as AxiosResponse<T>;
}
