import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { FlowNode } from '../FlowNode';

interface NodeData {
  label: string;
  name: string | null;
  id: string;
  nodeType: string;
}

function renderNode(data: NodeData) {
  return render(
    <ReactFlowProvider>
      <FlowNode
        id={data.id}
        type="flowNode"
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

describe('FlowNode', () => {
  it('renders the type label', () => {
    renderNode({ label: 'My Flow Name', name: 'My Flow Name', id: 'flow-1', nodeType: 'FLOW' });
    expect(screen.getByText('Flow')).toBeInTheDocument();
  });

  it('renders the resolved name when name is present', () => {
    renderNode({ label: 'My Flow Name', name: 'My Flow Name', id: 'flow-1', nodeType: 'FLOW' });
    expect(screen.getByText('My Flow Name')).toBeInTheDocument();
  });

  it('falls back to truncated id when name is null', () => {
    renderNode({ label: 'flow-1', name: null, id: 'flow-1', nodeType: 'FLOW' });
    // 'flow-1' is 6 chars → passes through truncation unchanged
    expect(screen.getByText('flow-1')).toBeInTheDocument();
  });

  it('truncates a long id when name is null', () => {
    const longId = 'abcdef12-0000-0000-0000-000000000000';
    renderNode({ label: longId.slice(0, 8) + '…', name: null, id: longId, nodeType: 'FLOW' });
    expect(screen.getByText('abcdef12…')).toBeInTheDocument();
  });

  it('renders empty gracefully when both name and id are absent', () => {
    renderNode({ label: '', name: null, id: '', nodeType: 'FLOW' });
    expect(screen.getByText('Flow')).toBeInTheDocument();
  });
});
