import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Puts what was saved into what is loaded already, so that a form begins from it at once, and not
 * only after a reload, which can fail or be refused. Nothing that is not loaded comes back by it.
 */
export function showSaved<T extends object>(queryClient: QueryClient, queryKey: QueryKey, saved: Partial<T> | ((old: T) => T)): void {
  queryClient.setQueryData<T>(queryKey, (old) => old && (typeof saved === 'function' ? saved(old) : { ...old, ...saved }));
}
