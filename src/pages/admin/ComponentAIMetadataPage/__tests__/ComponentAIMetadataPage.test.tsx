import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ComponentAIMetadataSourceENUM,
  type ComponentAIMetadataRowDTO,
} from '@/api/component-ai-metadata/types';
import { ComponentAIMetadataPage } from '../ComponentAIMetadataPage';

const rowsFixture: ComponentAIMetadataRowDTO[] = [
  {
    componentId: 'adp.api_request',
    displayName: 'ADP API Request',
    category: 'connector',
    aiSummary: 'manifest default',
    aiSystemPromptNotes: null,
    summarySource: ComponentAIMetadataSourceENUM.MANIFEST,
    notesSource: ComponentAIMetadataSourceENUM.UNSET,
    isOrphan: false,
  },
  {
    componentId: 'orphan.dead',
    displayName: null,
    category: null,
    aiSummary: 'left over',
    aiSystemPromptNotes: null,
    summarySource: ComponentAIMetadataSourceENUM.DB,
    notesSource: ComponentAIMetadataSourceENUM.UNSET,
    isOrphan: true,
  },
];

vi.mock('@/api/component-ai-metadata/useListComponentAIMetadata', () => ({
  useListComponentAIMetadata: () => ({ data: rowsFixture, isLoading: false, isError: false }),
  COMPONENT_AI_METADATA_QUERY_KEY: ['admin', 'component-ai-metadata'],
}));
vi.mock('@/api/component-ai-metadata/useUpsertComponentAIMetadata', () => ({
  useUpsertComponentAIMetadata: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/api/component-ai-metadata/useDeleteComponentAIMetadata', () => ({
  useDeleteComponentAIMetadata: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function withQuery(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('ComponentAIMetadataPage', () => {
  it('renders rows from the list hook', () => {
    render(withQuery(<ComponentAIMetadataPage />));
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
    // orphan row: displayName is null so heading fallback = componentId; also shown as subtitle
    expect(screen.getAllByText('orphan.dead').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Orphan')).toBeInTheDocument();
  });

  it('filters rows by displayName substring', async () => {
    render(withQuery(<ComponentAIMetadataPage />));
    const filter = screen.getByPlaceholderText(/Filter by name or componentId/i);
    fireEvent.change(filter, { target: { value: 'orphan' } });
    await waitFor(() => {
      expect(screen.queryByText('ADP API Request')).not.toBeInTheDocument();
      expect(screen.getAllByText('orphan.dead').length).toBeGreaterThanOrEqual(1);
    });
  });
});
