import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { client } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { Toaster } from '@/components/shell/Toaster';
import { server } from '@/mocks/server';
import { useAlertStore } from '@/stores/alertStore';
import { Providers } from './providers';

function RefusedAction() {
  const save = useMutation({ mutationFn: () => client.post('/refused') });
  return <button onClick={() => save.mutate()}>Save</button>;
}

/** The real provider tree: the alert of a refused action hangs on which query client a page gets (web-902-01). */
describe('Providers', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_API_BASE_URL', window.location.origin); // the eval package wants a full address
    act(() => useAlertStore.setState({ alerts: [] }));
    queryClient.clear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('gives the pages the client of the app', () => {
    const { result } = renderHook(() => useQueryClient(), { wrapper: Providers });
    expect(result.current).toBe(queryClient);
  });

  it('says once why an action was refused', async () => {
    server.use(http.post('/refused', () => HttpResponse.json({ code: 'LAST_ADMINISTRATOR', message: 'raw' }, { status: 409 })));
    render(<Providers><Toaster /><RefusedAction /></Providers>);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText(/last active owner or admin/i)).toHaveLength(1);
    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
  });
});
