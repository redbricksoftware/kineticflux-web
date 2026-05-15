import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TemplateTab } from '../tabs/TemplateTab';

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { hasPermission: () => boolean }) => unknown) =>
    selector({ hasPermission: () => true }),
}));
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (selector: (s: { push: () => void }) => unknown) => selector({ push: () => {} }),
}));
vi.mock('@/api/templates/useCreateTemplate', () => ({
  useCreateTemplate: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/api/templates/useUpdateTemplate', () => ({
  useUpdateTemplate: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/api/templates/useListTemplates', () => ({
  useListTemplates: () => ({ data: [] }),
}));
vi.mock('@/api/categories/useListCategories', () => ({
  useListCategories: () => ({ data: [] }),
}));

describe('TemplateTab', () => {
  it('renders the form (Name field present, no dialog chrome)', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <TemplateTab
          flow={{ flowId: 'flow-1', description: null, organizationId: 'org-1', data: { nodes: [], edges: [] } }}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText(/name \*/i)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /save as template/i })).not.toBeInTheDocument();
  });
});
