import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { SecretRefNode } from '../SecretRefNode';

type NodeData = Record<string, unknown> & {
  label: string;
  name: string | null;
  id: string;
  nodeType: string;
};

function renderNode(data: NodeData) {
  return render(
    <ReactFlowProvider>
      <SecretRefNode
        id={data.id as string}
        type="secretRefNode"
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

describe('SecretRefNode', () => {
  it('renders the type label', () => {
    renderNode({ label: 'My Secret', name: 'My Secret', id: 'sr-1', nodeType: 'SECRET_REF' });
    expect(screen.getByText('Secret')).toBeInTheDocument();
  });

  it('renders the resolved name when name is present', () => {
    renderNode({ label: 'My Secret', name: 'My Secret', id: 'sr-1', nodeType: 'SECRET_REF' });
    expect(screen.getByText('My Secret')).toBeInTheDocument();
  });

  it('shows (deleted) label when name is null', () => {
    renderNode({ label: 'sr-1', name: null, id: 'sr-1', nodeType: 'SECRET_REF' });
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
    expect(screen.queryByText('sr-1')).not.toBeInTheDocument();
  });

  it('shows (deleted) label when name is null for a long id', () => {
    const longId = 'abcdef12-0000-0000-0000-000000000000';
    renderNode({ label: longId.slice(0, 8) + '…', name: null, id: longId, nodeType: 'SECRET_REF' });
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
    expect(screen.queryByText('abcdef12…')).not.toBeInTheDocument();
  });

  it('shows (deleted) label gracefully when both name and id are absent', () => {
    renderNode({ label: '', name: null, id: '', nodeType: 'SECRET_REF' });
    expect(screen.getByText('Secret')).toBeInTheDocument();
    expect(screen.getByText('(deleted)')).toBeInTheDocument();
  });

  it('includes dark mode surface and text classes', () => {
    const { container } = renderNode({ label: 'My Secret', name: 'My Secret', id: 'sr-1', nodeType: 'SECRET_REF' });
    expect(container.firstElementChild?.className).toContain('dark:bg-red-950/70');
    expect(screen.getByText('Secret').className).toContain('dark:text-red-300');
    expect(screen.getByText('My Secret').className).toContain('dark:text-gray-100');
  });
});
