import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';

// ------------------------------------------------------------------
// Mock all heavy sub-tree imports.
// canvasConfig brings in ComponentNode + DataMapper which OOM the worker.
// ------------------------------------------------------------------

vi.mock('@xyflow/react', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  return {
    ReactFlow: ({ children }: { children?: React.ReactNode }) =>
      React.createElement('div', { 'data-testid': 'react-flow' }, children),
    ReactFlowProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    Background: () => null,
    Controls: () => null,
    MiniMap: () => null,
    addEdge: vi.fn((params: unknown, eds: unknown[]) => [...eds, params]),
    useNodesState: (init: unknown[]) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { useState } = require('react');
      return [...React.useState(init ?? []), vi.fn()];
    },
    useEdgesState: (init: unknown[]) => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { useState } = require('react');
      return [...React.useState(init ?? []), vi.fn()];
    },
    ConnectionLineType: { Bezier: 'bezier' },
  };
});

vi.mock('@/pages/admin/TemplateEditor/canvasConfig', () => ({
  nodeTypes: {},
  defaultEdgeOptions: { type: 'default' },
}));

// Stable template reference — avoid infinite loop from new object on every render
const STABLE_TEMPLATE = {
  templateId: 't1',
  name: 'My Template',
  description: null as string | null,
  icon: null as string | null,
  gradient: null as string | null,
  scope: 'PLATFORM' as const,
  organizationId: null as string | null,
  categories: [] as Array<{ categoryId: string }>,
  nodes: [] as unknown[],
  edges: [] as unknown[],
  lockVersion: 1,
};

vi.mock('@/pages/admin/TemplateEditor/api/useTemplateDetailQuery', () => ({
  useTemplateDetailQuery: () => ({
    data: STABLE_TEMPLATE,
    isPending: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { userPermissions: unknown[] }) => unknown) =>
    sel({ userPermissions: [] }),
}));

vi.mock('@/pages/admin/TemplateEditor/hooks/useUnloadGuard', () => ({
  useUnloadGuard: () => undefined,
}));

vi.mock('@/pages/admin/TemplateEditor/SaveTemplateModal', () => ({
  SaveTemplateModal: () => null,
}));

vi.mock('@/pages/admin/TemplateEditor/TestRunPanel', () => ({
  TestRunPanel: () => null,
}));

// Dynamic import ensures all vi.mock interceptors are active when the
// module graph is resolved.
const { default: TemplateEditorPage } = await import('@/pages/admin/TemplateEditor/index');

describe('TemplateEditorPage', () => {
  it('renders Save and Test run buttons', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/admin/templates/t1/edit']}>
          <Routes>
            <Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText('Save')).toBeInTheDocument());
    expect(screen.getByText('Test run')).toBeInTheDocument();
  });
});
