import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { ConnectorInstanceNode } from '../ConnectorInstanceNode';

type NodeData = Record<string, unknown> & {
  label: string;
  name: string | null;
  id: string;
  nodeType: string;
};

function renderNode(data: NodeData) {
  return render(
    <ReactFlowProvider>
      <ConnectorInstanceNode
        id={data.id as string}
        type="connectorInstanceNode"
        data={data}
        selected={false}
        isConnectable={false}
        zIndex={0}
        positionAbsoluteX={0}
        positionAbsoluteY={0}
        dragging={false}
        deletable={false}
        selectable={false}
        draggable={false}
      />
    </ReactFlowProvider>,
  );
}

describe('ConnectorInstanceNode', () => {
  it('renders the type label', () => {
    renderNode({ label: 'My Connector', name: 'My Connector', id: 'ci-1', nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('Connector instance')).toBeInTheDocument();
  });

  it('renders the resolved name when name is present', () => {
    renderNode({ label: 'My Connector', name: 'My Connector', id: 'ci-1', nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('My Connector')).toBeInTheDocument();
  });

  it('shows (deleted) label when name is null', () => {
    renderNode({ label: 'ci-1', name: null, id: 'ci-1', nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
    expect(screen.queryByText('ci-1')).not.toBeInTheDocument();
  });

  it('shows (deleted) label when name is null for a long id', () => {
    const longId = 'abcdef12-0000-0000-0000-000000000000';
    renderNode({ label: longId.slice(0, 8) + '…', name: null, id: longId, nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
    expect(screen.queryByText('abcdef12…')).not.toBeInTheDocument();
  });

  it('shows (deleted) label gracefully when both name and id are absent', () => {
    renderNode({ label: '', name: null, id: '', nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('Connector instance')).toBeInTheDocument();
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
  });

  it('includes dark mode surface and text classes', () => {
    const { container } = renderNode({
      label: 'My Connector',
      name: 'My Connector',
      id: 'ci-1',
      nodeType: 'CONNECTOR_INSTANCE',
    });
    expect(container.firstElementChild?.className).toContain('dark:bg-amber-950/70');
    expect(screen.getByText('Connector instance').className).toContain('dark:text-amber-300');
    expect(screen.getByText('My Connector').className).toContain('dark:text-gray-100');
  });
});
