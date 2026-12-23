import { describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { useAssistUndo } from './useAssistUndo';

/** svc says, after the refusal, that there is nothing to undo: what the button does then depends on whether it is asked. */
async function undoRefusedWith(code: string) {
  let asked = 0;
  server.use(
    http.get('*/undo*', () => HttpResponse.json({ available: ++asked === 1, messageId: 'm-1' })),
    http.post('*/undo*', () => HttpResponse.json({ code, message: 'x' }, { status: 409 })),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useAssistUndo('o', 'f'), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  await waitFor(() => expect(result.current.available).toBe(true));
  await act(() => result.current.performUndo().then(() => { throw new Error('not refused'); }, () => {}));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  return { asked, available: result.current.available };
}

describe('useAssistUndo: an undo that svc refuses', () => {
  it('keeps the button while the assistant is still working', async () => {
    expect(await undoRefusedWith('turn_in_progress')).toEqual({ asked: 1, available: true });
  });
  it('asks again after a conflict, so that the button goes', async () => {
    expect(await undoRefusedWith('undo_conflict')).toEqual({ asked: 2, available: false });
  });
});
