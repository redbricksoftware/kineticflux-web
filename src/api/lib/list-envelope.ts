/**
 * Backend list endpoints currently return bare arrays. The plan expects a
 * paginated envelope `{ items, total, page, pageSize }`. This helper accepts
 * either shape and normalizes to the envelope so the UI can remain envelope-
 * shaped today and Just Work when the backend adds pagination.
 *
 * When the backend returns a bare array, total/pageSize are derived from the
 * length and page is assumed to be 1.
 */
export interface PaginatedEnvelope<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export function normalizeEnvelope<TIn, TOut>(
  raw: unknown,
  adapt: (item: TIn) => TOut,
  fallbackPageSize = 50,
): PaginatedEnvelope<TOut> {
  if (Array.isArray(raw)) {
    const items = (raw as TIn[]).map(adapt);
    return { items, total: items.length, page: 1, pageSize: fallbackPageSize };
  }
  const env = raw as { items?: TIn[]; total?: number; page?: number; pageSize?: number };
  if (Array.isArray(env?.items)) {
    return {
      items: env.items.map(adapt),
      total: env.total ?? env.items.length,
      page: env.page ?? 1,
      pageSize: env.pageSize ?? fallbackPageSize,
    };
  }
  return { items: [], total: 0, page: 1, pageSize: fallbackPageSize };
}
