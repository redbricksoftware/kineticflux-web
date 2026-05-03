import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useRef } from 'react';
import { MappingCanvas } from './MappingCanvas';

function Harness() {
  const sourceRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={sourceRef} />
      <div ref={targetRef} />
      <MappingCanvas
        sourcePaneRef={sourceRef}
        targetPaneRef={targetRef}
        mappings={[]}
        onCreateMapping={vi.fn()}
        onRemoveMapping={vi.fn()}
        onOpenTransformEditor={vi.fn()}
      />
    </div>
  );
}

describe('MappingCanvas', () => {
  it('renders an SVG without throwing', () => {
    const { getByTestId } = render(<Harness />);
    expect(getByTestId('mapping-canvas')).toBeInTheDocument();
  });
});
