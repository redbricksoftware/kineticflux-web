import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { renderWithProviders } from '@/test/renderWithProviders';
import { CanvasModeProvider } from '@/canvas/CanvasModeContext';
import { CanvasRunControlsContext, NO_RUN_CONTROLS } from '../nodes/CanvasRunControlsContext';
import { NO_NODE_STATUS, RunNodeStatusContext } from '../runs/RunEventsContext';
import { VersionHistoryView } from '../VersionHistoryPanel';

const version = { flowVersionId: 'v1', flowId: 'f', organizationId: 'o', versionNumber: 1, createdAt: '2026-08-03T12:00:00.000Z', createdByUserId: 'u-abc12345', publishedAt: null };
const data = { nodes: [{ id: 'step', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'x.step', url: 'https://old' } }], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };
vi.mock('@/api/flows/useFlowVersions', () => ({
  useFlowVersions: () => ({ data: { pages: [{ items: [version] }] }, isLoading: false, error: null, fetchNextPage: vi.fn(), hasNextPage: false, isFetchingNextPage: false }),
  useFlowVersion: () => ({ data: { ...version, data }, isLoading: false, error: null }),
  useRevertFlow: () => ({ revert: vi.fn() }),
}));
const manifest = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../nodes/TranslatedManifestsContext', () => ({
  useInUserLanguage: (manifests: unknown) => manifests,
  useTranslatedManifestsCtx: () => new Map([['x.step', manifest.current]]),
  useTranslatedManifestCtx: () => manifest.current,
}));
manifest.current = {
  componentId: 'x.step', vendor: 'x', name: 'step', displayName: 'Step', category: 'OTHER', kind: 'ACTION', version: 1, icon: 'globe',
  inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }], outputs: [],
} as unknown as ComponentManifestDTO;

describe('the preview of a version (web-063-10)', () => {
  it('shows the settings of its steps, changes and runs nothing of the live canvas, and has no run marks', async () => {
    const onNodeInputChange = vi.fn();
    renderWithProviders(
      <CanvasModeProvider value="edit">
        <CanvasRunControlsContext.Provider value={{ ...NO_RUN_CONTROLS, flowId: 'f', canExecute: true, onNodeInputChange }}>
          <RunNodeStatusContext.Provider value={{ ...NO_NODE_STATUS, runStatus: 'failed', vertexStatus: new Map([['step', 'failed']]) }}>
            <VersionHistoryView orgId="o" flowId="f" publishedVersionId={null} draftVersionId={null} canPublish />
          </RunNodeStatusContext.Provider>
        </CanvasRunControlsContext.Provider>
      </CanvasModeProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const input = await waitFor(() => {
      const found = document.querySelector<HTMLInputElement>('.react-flow [data-input-name="url"] input');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(input).toHaveValue('https://old');
    fireEvent.change(input, { target: { value: 'https://new' } });
    expect(onNodeInputChange).not.toHaveBeenCalled();
    expect(document.querySelector('.react-flow [data-testid="vertex-run-button"]')).toBeNull();
    expect(document.querySelector('.react-flow .border-red-500')).toBeNull();
    expect(document.querySelector('.react-flow__node[tabindex="0"]')).toBeNull();
  });
});
