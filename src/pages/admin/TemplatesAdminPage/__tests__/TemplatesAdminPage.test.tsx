import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { TemplateScopeENUM } from '@/api/templates/types';
import { TemplateStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { TemplateRowDTO } from '@/api/templates/types';
import { TemplatesAdminPage } from '../TemplatesAdminPage';

const rowsFixture: TemplateRowDTO[] = [
  {
    templateId: 'aaaaaaaa-0000-0000-0000-000000000001',
    scope: TemplateScopeENUM.PLATFORM,
    organizationId: null,
    name: 'Slack Notifier',
    description: 'Sends a Slack message',
    icon: null,
    gradient: null,
    status: TemplateStatusENUM.ACTIVE,
    categories: [],
    createdBy: null,
    createdAt: new Date('2025-01-01'),
    lockVersion: 1,
    updatedBy: null,
    updatedAt: new Date('2025-01-01'),
    aiSummary: 'Sends a Slack message via webhook.',
    aiUsageNotes: 'Use for real-time notifications.',
  },
  {
    templateId: 'bbbbbbbb-0000-0000-0000-000000000002',
    scope: TemplateScopeENUM.ORG,
    organizationId: 'org-123',
    name: 'CRM Sync',
    description: null,
    icon: null,
    gradient: null,
    status: TemplateStatusENUM.ARCHIVED,
    categories: [],
    createdBy: null,
    createdAt: new Date('2025-02-01'),
    lockVersion: 1,
    updatedBy: null,
    updatedAt: new Date('2025-02-01'),
    aiSummary: null,
    aiUsageNotes: null,
  },
];

const mockMutateAsync = vi.fn().mockResolvedValue(undefined);
const conflict409Error = Object.assign(new Error('conflict'), {
  isAxiosError: true,
  response: {
    status: 409,
    data: { referencingFlowIds: ['flow-abc', 'flow-def'] },
  },
});
const mockDeleteMutateAsync = vi.fn().mockRejectedValue(conflict409Error);
const mockPush = vi.fn();

vi.mock('@/api/templates/useListTemplates', () => ({
  useListTemplates: () => ({ data: rowsFixture, isLoading: false, isError: false }),
  TEMPLATES_QUERY_KEY: ['templates'],
}));
vi.mock('@/api/templates/usePatchTemplate', () => ({
  usePatchTemplate: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));
vi.mock('@/api/templates/useArchiveTemplate', () => ({
  useArchiveTemplate: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));
vi.mock('@/api/templates/useUnarchiveTemplate', () => ({
  useUnarchiveTemplate: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));
vi.mock('@/api/templates/useDeleteTemplate', () => ({
  useDeleteTemplate: () => ({ mutateAsync: mockDeleteMutateAsync, isPending: false }),
}));
vi.mock('@/api/categories/useListCategories', () => ({
  useListCategories: () => ({ data: [], isLoading: false, isError: false }),
}));
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (selector: (s: { push: typeof mockPush }) => unknown) =>
    selector({ push: mockPush }),
}));

function withQuery(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('TemplatesAdminPage', () => {
  it('renders table rows from the list hook', () => {
    render(withQuery(<TemplatesAdminPage />));
    expect(screen.getByText('Slack Notifier')).toBeInTheDocument();
    expect(screen.getByText('CRM Sync')).toBeInTheDocument();
  });

  it('edit dialog opens when Edit button is clicked', async () => {
    render(withQuery(<TemplatesAdminPage />));
    const editButtons = screen.getAllByRole('button', { name: /^edit meta$/i });
    fireEvent.click(editButtons[0]!);
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByLabelText(/^name$/i)).toBeInTheDocument();
    });
  });

  it('delete on 409 calls push with referencing flow IDs in description', async () => {
    window.confirm = vi.fn().mockReturnValue(true);
    mockPush.mockClear();

    render(withQuery(<TemplatesAdminPage />));
    const deleteButtons = screen.getAllByRole('button', { name: /^delete$/i });
    fireEvent.click(deleteButtons[0]!);

    await waitFor(() => {
      expect(mockDeleteMutateAsync).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          description: expect.stringContaining('flow-abc'),
        }),
      );
    });
  });

  it('WEB-XUX-009: renders translated scope labels, not raw enum tokens', () => {
    render(withQuery(<TemplatesAdminPage />));
    // Filter chips: 'ALL' / 'PLATFORM' / 'ORG' should not appear verbatim.
    expect(screen.queryByText('PLATFORM')).not.toBeInTheDocument();
    expect(screen.queryByText('ORG')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Platform' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Organization' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
    // Scope badge on the ORG-scoped row should read the translated label too.
    expect(screen.getAllByText('Organization').length).toBeGreaterThan(0);
  });

  it('EditTemplateDialog shows AI Summary and AI Usage Notes fields', async () => {
    render(withQuery(<TemplatesAdminPage />));
    const editButtons = screen.getAllByRole('button', { name: /^edit meta$/i });
    fireEvent.click(editButtons[0]!);

    expect(await screen.findByLabelText(/ai summary/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ai usage notes/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/ai summary/i)).toHaveValue('Sends a Slack message via webhook.');
  });
});
