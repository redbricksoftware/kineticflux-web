import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { ConnectorInstanceNode } from '../ConnectorInstanceNode';

function renderNode(label: string) {
  return render(
    <ReactFlowProvider>
      <ConnectorInstanceNode
        id="ci-1"
        type="connectorInstanceNode"
        data={{ label, nodeType: 'CONNECTOR_INSTANCE' } as never}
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
    renderNode('My Connector');
    expect(screen.getByText('Connector instance')).toBeInTheDocument();
  });

  it('renders the node identifier', () => {
    renderNode('My Connector');
    expect(screen.getByText('My Connector')).toBeInTheDocument();
  });

  it('renders empty label gracefully', () => {
    renderNode('');
    expect(screen.getByText('Connector instance')).toBeInTheDocument();
  });
});
