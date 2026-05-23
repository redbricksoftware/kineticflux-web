import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { SecretRefNode } from '../SecretRefNode';

function renderNode(label: string) {
  return render(
    <ReactFlowProvider>
      <SecretRefNode
        id="sr-1"
        type="secretRefNode"
        data={{ label, nodeType: 'SECRET_REF' } as never}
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

describe('SecretRefNode', () => {
  it('renders the type label', () => {
    renderNode('My Secret');
    expect(screen.getByText('Secret')).toBeInTheDocument();
  });

  it('renders the node identifier', () => {
    renderNode('My Secret');
    expect(screen.getByText('My Secret')).toBeInTheDocument();
  });

  it('renders empty label gracefully', () => {
    renderNode('');
    expect(screen.getByText('Secret')).toBeInTheDocument();
  });
});
