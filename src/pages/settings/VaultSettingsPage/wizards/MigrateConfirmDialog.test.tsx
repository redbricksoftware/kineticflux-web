import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MigrateConfirmDialog } from './MigrateConfirmDialog';

describe('MigrateConfirmDialog', () => {
  it('confirms then calls onClose', async () => {
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MigrateConfirmDialog open orgId="org-A" pendingCount={4} onClose={onClose} />
      </QueryClientProvider>,
    );
    // The title key is `wizard.migrate.title` with interpolation `{{count}}`.
    // In tests where i18n has no resources, it'll display as the key string.
    // Either the literal "4" or the unresolved key should appear.
    expect(screen.getByText(/4|wizard\.migrate\.title/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /wizard\.migrate\.cta|^migrate$/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('invalidates both vault and secret-refs queries on success', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={qc}>
        <MigrateConfirmDialog open orgId="org-A" pendingCount={4} onClose={onClose} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: /wizard\.migrate\.cta|^migrate$/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const keys = invalidateSpy.mock.calls.map(c => (c[0] as { queryKey?: unknown })?.queryKey);
    expect(keys).toContainEqual(['vault', 'org-A']);
    expect(keys).toContainEqual(['secret-refs', 'org-A']);
  });
});
