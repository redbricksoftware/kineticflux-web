import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { ConnectorInstanceNode } from '../ConnectorInstanceNode';

interface NodeData {
  label: string;
  name: string | null;
  id: string;
  nodeType: string;
}

function renderNode(data: NodeData) {
  return render(
    <ReactFlowProvider>
      <ConnectorInstanceNode
        id={data.id}
        type="connectorInstanceNode"
        data={data as never}
        selected={false}
        isConnectable={false}
        zIndex={0}
        xPos={0}
        yPos={0}
        dragging={false}
        deletable={false}
        selectable={false}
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

  it('falls back to truncated id when name is null', () => {
    renderNode({ label: 'ci-1', name: null, id: 'ci-1', nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('ci-1')).toBeInTheDocument();
  });

  it('truncates a long id when name is null', () => {
    const longId = 'abcdef12-0000-0000-0000-000000000000';
    renderNode({ label: longId.slice(0, 8) + '…', name: null, id: longId, nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('abcdef12…')).toBeInTheDocument();
  });

  it('renders empty gracefully when both name and id are absent', () => {
    renderNode({ label: '', name: null, id: '', nodeType: 'CONNECTOR_INSTANCE' });
    expect(screen.getByText('Connector instance')).toBeInTheDocument();
  });
});
