import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { FlowNode } from '../FlowNode';

function renderNode(label: string) {
  return render(
    <ReactFlowProvider>
      <FlowNode
        id="flow-1"
        type="flowNode"
        data={{ label, nodeType: 'FLOW' } as never}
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

describe('FlowNode', () => {
  it('renders the type label', () => {
    renderNode('My Flow Name');
    expect(screen.getByText('Flow')).toBeInTheDocument();
  });

  it('renders the node identifier', () => {
    renderNode('My Flow Name');
    expect(screen.getByText('My Flow Name')).toBeInTheDocument();
  });

  it('renders empty label gracefully', () => {
    renderNode('');
    expect(screen.getByText('Flow')).toBeInTheDocument();
  });
});
