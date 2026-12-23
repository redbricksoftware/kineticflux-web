import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import {
  ReadOnlyComponentNode,
  READ_ONLY_COMPONENT_NODE_TYPE,
} from '../ReadOnlyComponentNode';

const useTranslatedManifestMock = vi.fn((_componentId?: string) => ({
  componentId: 'Logger',
  name: 'logger',
  displayName: 'Logger',
  category: 'logic',
  inputs: [{ name: 'data' }],
  outputs: [{ name: 'result' }],
}));

vi.mock('@/hooks/useTranslatedManifests', () => ({
  useTranslatedManifest: (id: string) => useTranslatedManifestMock(id),
}));

interface RenderProps {
  id?: string;
  data: {
    componentId: string;
    statusOverlay?: VertexResultStatusENUM;
    outputAvailable?: boolean;
    hasError?: boolean;
    errorMessage?: string;
    onInspect?: (vertexId: string) => void;
    modelSource?: string;
    tier?: string;
    versionPin?: string;
  };
}

function renderNode({ id = 'v1', data }: RenderProps) {
  // NodeProps requires several xyflow internals. Provide the minimum shape
  // that the component actually reads (id + data). The rest are cast away.
  return render(
    <ReactFlowProvider>
      <ReadOnlyComponentNode
        id={id}
        type={READ_ONLY_COMPONENT_NODE_TYPE}
        data={data as never}
        // The following are required by NodeProps but not used by the renderer.
        selected={false}
        isConnectable={false}
        zIndex={0}
        positionAbsoluteX={0}
        positionAbsoluteY={0}
        dragging={false}
        draggable={false}
        deletable={false}
        selectable={false}
      />
    </ReactFlowProvider>,
  );
}

describe('ReadOnlyComponentNode snapshot affordances', () => {
  it('shows eye icon button for BUILT vertices when onInspect is provided', () => {
    const onInspect = vi.fn();
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.BUILT,
        onInspect,
      },
    });
    const btn = screen.getByRole('button', { name: /inspect/i });
    fireEvent.click(btn);
    expect(onInspect).toHaveBeenCalledWith('v1');
  });

  it('shows eye icon button for CACHED vertices when onInspect is provided', () => {
    const onInspect = vi.fn();
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.CACHED,
        onInspect,
      },
    });
    expect(screen.getByRole('button', { name: /inspect/i })).toBeInTheDocument();
  });

  it('shows eye icon button for FAILED vertices when onInspect is provided', () => {
    const onInspect = vi.fn();
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.FAILED,
        onInspect,
      },
    });
    expect(screen.getByRole('button', { name: /inspect/i })).toBeInTheDocument();
  });

  // VERTEXFIX Task 4: the INSPECTABLE_STATUSES gate was dropped — any status
  // with a result row (statusOverlay defined) is inspectable, since a
  // finished run can have a truthfully-non-terminal vertex row (BUILDING
  // stub / interrupted worker) that the user still needs to inspect.
  it.each([
    VertexResultStatusENUM.PENDING,
    VertexResultStatusENUM.BUILDING,
    VertexResultStatusENUM.CANCELLED,
    VertexResultStatusENUM.SKIPPED,
    VertexResultStatusENUM.TIMED_OUT,
  ])('shows eye icon for %s vertices when onInspect is provided (all statuses inspectable)', (status) => {
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: status,
        onInspect: vi.fn(),
      },
    });
    expect(screen.getByRole('button', { name: /inspect/i })).toBeInTheDocument();
  });

  it('hides eye icon when there is no result row for the vertex, even with onInspect provided', () => {
    renderNode({
      data: {
        componentId: 'Logger',
        // statusOverlay intentionally omitted — no result row for this vertex
        onInspect: vi.fn(),
      },
    });
    expect(screen.queryByRole('button', { name: /inspect/i })).toBeNull();
  });

  it('omitting onInspect hides the eye icon even for BUILT', () => {
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.BUILT,
      },
    });
    expect(screen.queryByRole('button', { name: /inspect/i })).toBeNull();
  });

  it('shows error badge when hasError is true', () => {
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.FAILED,
        hasError: true,
        errorMessage: 'connection refused',
        onInspect: vi.fn(),
      },
    });
    expect(screen.getByLabelText(/vertex failed.*click/i)).toBeInTheDocument();
  });

  it('clicking error badge calls onInspect with vertex id', () => {
    const onInspect = vi.fn();
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.FAILED,
        hasError: true,
        onInspect,
      },
    });
    fireEvent.click(screen.getByLabelText(/vertex failed.*click/i));
    expect(onInspect).toHaveBeenCalledWith('v1');
  });

  it('error badge title shows errorMessage when provided', () => {
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.FAILED,
        hasError: true,
        errorMessage: 'timeout after 30s',
        onInspect: vi.fn(),
      },
    });
    const badge = screen.getByLabelText(/vertex failed.*click/i);
    expect(badge).toHaveAttribute('title', 'timeout after 30s');
  });

  it('error badge title falls back to generic message when errorMessage is absent', () => {
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.FAILED,
        hasError: true,
        onInspect: vi.fn(),
      },
    });
    const badge = screen.getByLabelText(/vertex failed.*click/i);
    expect(badge).toHaveAttribute('title', 'Vertex failed');
  });

  it('does not show error badge when hasError is false', () => {
    renderNode({
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.BUILT,
        hasError: false,
        onInspect: vi.fn(),
      },
    });
    expect(screen.queryByLabelText(/vertex failed/i)).toBeNull();
  });

  it('passes correct vertex id when multiple ids are used', () => {
    const onInspect = vi.fn();
    renderNode({
      id: 'vertex-abc-123',
      data: {
        componentId: 'Logger',
        statusOverlay: VertexResultStatusENUM.BUILT,
        onInspect,
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /inspect/i }));
    expect(onInspect).toHaveBeenCalledWith('vertex-abc-123');
  });
});

describe('ReadOnlyComponentNode — opaque tier badge', () => {
  it('shows the tier badge for a KF-tier llm vertex', () => {
    useTranslatedManifestMock.mockReturnValueOnce({
      componentId: 'kineticflux.llm',
      name: 'llm',
      displayName: 'Language Model',
      category: 'llm',
      inputs: [],
      outputs: [{ name: 'llm' }],
    });
    renderNode({ data: { componentId: 'kineticflux.llm', tier: 'SWIFT' } });
    expect(screen.getByTestId('tier-badge')).toHaveTextContent('Swift');
  });

  it('hides the tier badge for a BYO llm vertex', () => {
    useTranslatedManifestMock.mockReturnValueOnce({
      componentId: 'kineticflux.llm',
      name: 'llm',
      displayName: 'Language Model',
      category: 'llm',
      inputs: [],
      outputs: [{ name: 'llm' }],
    });
    renderNode({ data: { componentId: 'kineticflux.llm', modelSource: 'BYO' } });
    expect(screen.queryByTestId('tier-badge')).toBeNull();
  });

  it('hides the tier badge for non-llm components (default Logger mock)', () => {
    renderNode({ data: { componentId: 'Logger' } });
    expect(screen.queryByTestId('tier-badge')).toBeNull();
  });
});

describe('the handles of a step', () => {
  const handles = (container: HTMLElement, side: string) => [...container.querySelectorAll(`.react-flow__handle.${side}`)].map((h) => h.getAttribute('data-handleid'));

  it('are there for all outputs, so that no edge is left out (web-011-03)', () => {
    useTranslatedManifestMock.mockReturnValueOnce({ ...useTranslatedManifestMock(), outputs: [{ name: 'then' }, { name: 'else' }] });
    const { container } = renderNode({ data: { componentId: 'core.if' } });
    expect(handles(container, 'source')).toEqual(['then', 'else']);
  });

  it('are there for the fields of a trigger and a return (web-011-03)', () => {
    const { container } = renderNode({ data: { componentId: 'x', __inputs: [{ name: 'id' }, { name: 'id' }, { name: '' }], __fields: [{ name: 'sum' }] } as never });
    expect(handles(container, 'source')).toEqual(['result', 'id']);
    expect(handles(container, 'target')).toEqual(['data', 'sum']);
  });
});
