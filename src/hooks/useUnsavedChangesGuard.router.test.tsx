import { act, render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

function Canvas() {
  useUnsavedChangesGuard(true);
  return null;
}

const open = () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const router = createMemoryRouter([{ path: '/flows/:id', element: <Canvas /> }], { initialEntries: ['/flows/a'] });
  render(<RouterProvider router={router} />);
  const go = (to: string) => act(() => router.navigate(to));
  return { confirm, router, go };
};

afterEach(() => { vi.restoreAllMocks(); });

it('does not ask when only the query string changes, as when a run starts (web-013-03)', async () => {
  const { confirm, router, go } = open();
  await go('/flows/a?run=r-1');
  expect(router.state.location.search).toBe('?run=r-1');
  expect(confirm).not.toHaveBeenCalled();
});

it('asks before another flow is opened, and stays on Cancel', async () => {
  const { confirm, router, go } = open();
  await go('/flows/b');
  expect(confirm).toHaveBeenCalledOnce();
  expect(router.state.location.pathname).toBe('/flows/a');
});
