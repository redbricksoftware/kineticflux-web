/**
 * Backend list endpoints currently return bare arrays. This helper accepts
 * either a bare array or an envelope `{ items, total, page, pageSize }` and
 * normalizes to the envelope shape so the UI can remain envelope-shaped today
 * and work without changes when the backend adds pagination.
 *
 * Note: the platform convention for cursor-based pagination (token-svc style)
 * is `{ items, nextCursor }`. This helper targets the *offset-based* svc list
 * endpoints that return bare arrays today and are expected to grow into
 * `{ items, total, page, pageSize }` envelopes. It does NOT handle `nextCursor`.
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
  if (raw !== null && typeof raw === 'object' && Array.isArray((raw as { items?: TIn[] }).items)) {
    const env = raw as { items: TIn[]; total?: number; page?: number; pageSize?: number };
    return {
      items: env.items.map(adapt),
      total: env.total ?? env.items.length,
      page: env.page ?? 1,
      pageSize: env.pageSize ?? fallbackPageSize,
    };
  }
  if (import.meta.env.DEV) {
    console.warn('[normalizeEnvelope] unexpected list response shape; rendering empty page', raw);
  }
  return { items: [], total: 0, page: 1, pageSize: fallbackPageSize };
}
