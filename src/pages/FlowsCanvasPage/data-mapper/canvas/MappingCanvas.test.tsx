/**
 * WEB-TEST-007: the prior test rendered with mappings:[] and asserted only
 * that the SVG element exists — none of MappingCanvas's real interactions
 * (mapping-line rendering, remove-on-click, drag-to-map, transform-pill open)
 * were ever driven. collectPipAnchors reads real pip elements' `path` via
 * `dataset.fieldPath` (unaffected by jsdom's lack of layout — only x/y
 * degenerate to 0), so rendering real `[data-mapper-pip]` DOM into the pane
 * refs exercises the real measurement path end-to-end, no mocking needed.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { useRef } from 'react';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import { MappingCanvas } from './MappingCanvas';

function Pip({ side, path }: { side: 'right' | 'left'; path: string }) {
  return <div data-mapper-pip="true" data-side={side} data-field-path={path} />;
}

interface HarnessProps {
  mappings?: FieldMappingDTO[];
  onCreateMapping?: (sourcePath: string, targetPath: string) => void;
  onRemoveMapping?: (id: string) => void;
  onOpenTransformEditor?: (mappingId: string) => void;
}

function Harness({
  mappings = [],
  onCreateMapping = vi.fn(),
  onRemoveMapping = vi.fn(),
  onOpenTransformEditor = vi.fn(),
}: HarnessProps) {
  const sourceRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={sourceRef}>
        <Pip side="right" path="$.firstName" />
      </div>
      <div ref={targetRef}>
        <Pip side="left" path="$.name" />
      </div>
      <MappingCanvas
        sourcePaneRef={sourceRef}
        targetPaneRef={targetRef}
        mappings={mappings}
        onCreateField={() => {}}
        onCreateMapping={onCreateMapping}
        onRemoveMapping={onRemoveMapping}
        onOpenTransformEditor={onOpenTransformEditor}
      />
    </div>
  );
}

function makeMapping(overrides: Partial<FieldMappingDTO> = {}): FieldMappingDTO {
  return {
    id: 'm1',
    scope: '$',
    sourcePath: '$.firstName',
    targetPath: '$.name',
    transforms: [],
    ...overrides,
  };
}

describe('MappingCanvas', () => {
  it('renders an SVG without throwing', () => {
    render(<Harness />);
    expect(screen.getByTestId('mapping-canvas')).toBeInTheDocument();
  });

  it('renders a mapping line when both endpoints resolve to real pips', () => {
    render(<Harness mappings={[makeMapping()]} />);
    expect(screen.getByTestId('line-m1')).toBeInTheDocument();
  });

  it('does not render a mapping line when an endpoint has no matching pip', () => {
    render(<Harness mappings={[makeMapping({ sourcePath: '$.doesNotExist' })]} />);
    expect(screen.queryByTestId('line-m1')).not.toBeInTheDocument();
  });

  it('clicking a mapping line calls onRemoveMapping with its id', () => {
    const onRemoveMapping = vi.fn();
    render(<Harness mappings={[makeMapping()]} onRemoveMapping={onRemoveMapping} />);
    fireEvent.click(screen.getByTestId('line-m1'));
    expect(onRemoveMapping).toHaveBeenCalledWith('m1');
  });

  it('clicking the empty transform pill calls onOpenTransformEditor with the mapping id', () => {
    const onOpenTransformEditor = vi.fn();
    render(<Harness mappings={[makeMapping()]} onOpenTransformEditor={onOpenTransformEditor} />);
    fireEvent.click(screen.getByTestId('pillchain-empty'));
    expect(onOpenTransformEditor).toHaveBeenCalledWith('m1');
  });

  it('clicking the remove button next to the empty or filled pill calls onRemoveMapping without opening transforms', () => {
    const onRemoveMapping = vi.fn();
    const onOpenTransformEditor = vi.fn();
    const { rerender } = render(
      <Harness mappings={[makeMapping()]} onRemoveMapping={onRemoveMapping} onOpenTransformEditor={onOpenTransformEditor} />,
    );
    fireEvent.click(screen.getByTestId('pillchain-remove'));
    expect(onRemoveMapping).toHaveBeenCalledWith('m1');
    expect(onOpenTransformEditor).not.toHaveBeenCalled();

    const withTransform = makeMapping({
      transforms: [{ kind: 'builtin', op: 'UPPERCASE' } as FieldMappingDTO['transforms'][number]],
    });
    rerender(
      <Harness mappings={[withTransform]} onRemoveMapping={onRemoveMapping} onOpenTransformEditor={onOpenTransformEditor} />,
    );
    fireEvent.click(screen.getByTestId('pillchain-remove'));
    expect(onRemoveMapping).toHaveBeenCalledTimes(2);
    expect(onOpenTransformEditor).not.toHaveBeenCalled();
  });

  it('clicking a filled transform pill also calls onOpenTransformEditor with the mapping id', () => {
    const onOpenTransformEditor = vi.fn();
    const mapping = makeMapping({
      transforms: [{ kind: 'builtin', op: 'UPPERCASE' } as FieldMappingDTO['transforms'][number]],
    });
    render(<Harness mappings={[mapping]} onOpenTransformEditor={onOpenTransformEditor} />);
    fireEvent.click(screen.getByTestId('pillchain-filled').querySelector('button')!);
    expect(onOpenTransformEditor).toHaveBeenCalledWith('m1');
  });

  it('mousedown on a source pip then mouseup on a target pip calls onCreateMapping(source, target)', () => {
    const onCreateMapping = vi.fn();
    render(<Harness onCreateMapping={onCreateMapping} />);
    const sourcePip = document.querySelector('[data-mapper-pip="true"][data-side="right"]')!;
    const targetPip = document.querySelector('[data-mapper-pip="true"][data-side="left"]')!;
    fireEvent.mouseDown(sourcePip);
    fireEvent.mouseMove(window, { clientX: 10, clientY: 10 });
    fireEvent.mouseUp(targetPip);
    expect(onCreateMapping).toHaveBeenCalledWith('$.firstName', '$.name');
  });

  it('mouseup NOT over a target pip does not call onCreateMapping', () => {
    const onCreateMapping = vi.fn();
    render(<Harness onCreateMapping={onCreateMapping} />);
    const sourcePip = document.querySelector('[data-mapper-pip="true"][data-side="right"]')!;
    fireEvent.mouseDown(sourcePip);
    // Dispatch on document.body (a real Element with .closest()), not window
    // directly — the mouseup listener is registered on window but reads
    // e.target, which must be an Element for the component's own code to run.
    fireEvent.mouseUp(document.body);
    expect(onCreateMapping).not.toHaveBeenCalled();
  });

  it('draws a dashed drag line while a drag from a source pip is in progress', () => {
    render(<Harness />);
    const sourcePip = document.querySelector('[data-mapper-pip="true"][data-side="right"]')!;
    fireEvent.mouseDown(sourcePip);
    const svg = screen.getByTestId('mapping-canvas');
    expect(svg.querySelector('path[stroke-dasharray]')).toBeInTheDocument();
  });

  it('clears the drag line once mouseup completes the drag', () => {
    render(<Harness />);
    const sourcePip = document.querySelector('[data-mapper-pip="true"][data-side="right"]')!;
    const targetPip = document.querySelector('[data-mapper-pip="true"][data-side="left"]')!;
    fireEvent.mouseDown(sourcePip);
    fireEvent.mouseUp(targetPip);
    const svg = screen.getByTestId('mapping-canvas');
    expect(svg.querySelector('path[stroke-dasharray]')).not.toBeInTheDocument();
  });
});

it('its lines follow a field that is scrolled in a list of a pane (web-908-06)', () => {
  render(<Harness mappings={[makeMapping()]} />);
  const pip = document.querySelector<HTMLElement>('[data-field-path="$.firstName"]')!;
  const before = screen.getByTestId('line-m1').outerHTML;
  pip.getBoundingClientRect = () => new DOMRect(0, 40, 10, 10);
  fireEvent.scroll(pip); // which does not bubble
  expect(screen.getByTestId('line-m1').outerHTML).not.toBe(before);
});
