import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { FlowNode } from '../FlowNode';

type NodeData = Record<string, unknown> & {
  label: string;
  name: string | null;
  id: string;
  nodeType: string;
};

function renderNode(data: NodeData) {
  return render(
    <ReactFlowProvider>
      <FlowNode
        id={data.id as string}
        type="flowNode"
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

describe('FlowNode', () => {
  it('renders the type label', () => {
    renderNode({ label: 'My Flow Name', name: 'My Flow Name', id: 'flow-1', nodeType: 'FLOW' });
    expect(screen.getByText('Flow')).toBeInTheDocument();
  });

  it('renders the resolved name when name is present', () => {
    renderNode({ label: 'My Flow Name', name: 'My Flow Name', id: 'flow-1', nodeType: 'FLOW' });
    expect(screen.getByText('My Flow Name')).toBeInTheDocument();
  });

  it('shows (deleted) label when name is null', () => {
    renderNode({ label: 'flow-1', name: null, id: 'flow-1', nodeType: 'FLOW' });
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
    expect(screen.queryByText('flow-1')).not.toBeInTheDocument();
  });

  it('shows (deleted) label when name is null for a long id', () => {
    const longId = 'abcdef12-0000-0000-0000-000000000000';
    renderNode({ label: longId.slice(0, 8) + '…', name: null, id: longId, nodeType: 'FLOW' });
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
    expect(screen.queryByText('abcdef12…')).not.toBeInTheDocument();
  });

  it('shows (deleted) label gracefully when both name and id are absent', () => {
    renderNode({ label: '', name: null, id: '', nodeType: 'FLOW' });
    expect(screen.getByText('Flow')).toBeInTheDocument();
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
  });

  it('includes dark mode surface and text classes', () => {
    const { container } = renderNode({ label: 'My Flow', name: 'My Flow', id: 'flow-1', nodeType: 'FLOW' });
    expect(container.firstElementChild?.className).toContain('dark:bg-blue-950/70');
    expect(screen.getByText('Flow').className).toContain('dark:text-blue-300');
    expect(screen.getByText('My Flow').className).toContain('dark:text-gray-100');
  });
});
