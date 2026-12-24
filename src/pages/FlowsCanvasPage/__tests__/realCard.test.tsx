import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';
import type * as XyFlow from '@xyflow/react';
import type { ReactFlowInstance, ReactFlowProps } from '@xyflow/react';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { getFlow } from '@/api/flows';
import { FlowsCanvasPage } from '../FlowsCanvasPage';

// The page with the real xyflow AND the real card, which has a form of its own beside the side panel's.
const rf = vi.hoisted(() => ({ current: null as ReactFlowInstance | null }));
vi.mock('@xyflow/react', async (importOriginal) => {
  const actual = await importOriginal<typeof XyFlow>();
  return { ...actual, ReactFlow: (props: ReactFlowProps) => <actual.ReactFlow {...props} onInit={(i) => { rf.current = i; props.onInit?.(i); }} /> };
});
vi.mock('@/api/flows', () => ({ getFlow: vi.fn() }));
vi.mock('../toolbar/pill/CanvasToolbarPill', () => ({ CanvasToolbarPill: () => null }));
vi.mock('../Palette/Palette', () => ({ Palette: () => null }));
vi.mock('@/modals/SaveAsTemplateModal', () => ({ SaveAsTemplateModal: () => null }));
// React Flow reads the zoom from it when a step changes size; jsdom does not have it.
vi.stubGlobal('DOMMatrixReadOnly', class { m22 = 1; });
const guard = vi.hoisted(() => ({ active: false }));
vi.mock('@/hooks/useUnsavedChangesGuard', () => ({ useUnsavedChangesGuard: (active: boolean) => { guard.active = active; } }));
vi.mock('@/auth/authStore', () => {
  const state = { accessToken: 't', user: null, userPermissions: [{ organizationId: 'o', permissions: [] }], hasPermission: () => true };
  const useAuthStore = <T,>(select: (s: typeof state) => T) => select(state);
  useAuthStore.getState = () => state;
  return { useAuthStore };
});
const manifests = vi.hoisted(() => ({ data: [] as { componentId: string }[] }));
vi.mock('@/hooks/useComponentManifests', () => ({
  useComponentManifests: () => manifests,
  useManifests: () => new Map(manifests.data.map((m) => [m.componentId, m])),
  useManifest: (id: string) => manifests.data.find((m) => m.componentId === id),
}));
manifests.data = [{
  componentId: 'x.choice', vendor: 'x', name: 'choice', displayName: 'Choice', description: '', icon: 'plug', category: 'DATA', kind: 'ACTION', version: 1, outputs: [], changelog: [],
  inputs: [{ type: InputTypeENUM.DROPDOWN, name: 'method', displayName: 'Method', options: ['GET', 'POST'], value: 'GET' }],
} as never];

it('opens a flow whose step holds an empty choice with a default without marking it unsaved (D131)', async () => {
  vi.mocked(getFlow).mockResolvedValue({
    flowId: 'f', organizationId: 'o', name: 'F', isActive: true, draftVersionId: 'v1', publishedVersionId: null, isLocked: false, lockedByUserId: null, lockedAt: null,
    draftVersion: { flowVersionId: 'v1', versionNumber: 1, data: { nodes: [{ id: 'n1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'x.choice', method: '' } }], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } },
  } as never);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/flows/f']}>
        <Routes><Route path="/flows/:id" element={<FlowsCanvasPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(rf.current?.getNode('n1')?.data['method']).toBe('GET'));
  expect(guard.active).toBe(false);

  // A choice of the person does mark it.
  // No userEvent: its mouse events have no `view`, which the dragging of the canvas reads.
  fireEvent.change(screen.getByDisplayValue('GET'), { target: { value: 'POST' } });
  await waitFor(() => expect(guard.active).toBe(true));
});
