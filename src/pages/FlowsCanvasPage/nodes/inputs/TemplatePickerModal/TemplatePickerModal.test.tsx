import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/i18n';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import { TemplatePickerModal } from './TemplatePickerModal';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    </QueryClientProvider>
  );
}

const baseProps = {
  open: true,
  onClose: vi.fn(),
  currentNodeId: 'node-2',
  nodes: [
    { id: 'node-1', data: { componentId: 'generic.http_request' } },
    { id: 'node-2', data: { componentId: 'generic.slack_send' } },
  ],
  edges: [{ source: 'node-1', target: 'node-2' }],
  manifests: new Map<string, ComponentManifestDTO>([
    [
      'generic.http_request',
      {
        componentId: 'generic.http_request',
        vendor: 'generic',
        name: 'http_request',
        displayName: 'HTTP Request',
        category: ComponentCategoryENUM.CONNECTOR,
        kind: ComponentKindENUM.ACTION,
        version: 1,
        changelog: [],
        icon: 'http',
        description: '',
        assistEnabled: false,
        inputs: [],
        outputs: [
          { type: 'DATA', name: 'result', displayName: 'Result' },
        ],
      },
    ],
  ]),
  caretOffset: 0,
  onInsert: vi.fn(),
  orgId: 'org-1',
  flowId: 'flow-1',
};

describe('TemplatePickerModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders modal title when open', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });
    expect(screen.getByText('Insert reference')).toBeInTheDocument();
  });

  it('does not render when open is false', () => {
    render(<TemplatePickerModal {...baseProps} open={false} />, { wrapper });
    expect(screen.queryByText('Insert reference')).not.toBeInTheDocument();
  });

  it('shows upstream node in the left pane', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });
    expect(screen.getByText('HTTP Request')).toBeInTheDocument();
  });

  it('shows empty state when no upstream nodes', () => {
    render(
      <TemplatePickerModal
        {...baseProps}
        edges={[]}
      />,
      { wrapper },
    );
    expect(screen.getByText(/No upstream nodes/i)).toBeInTheDocument();
  });

  it('Insert button is disabled until a field is selected', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });
    const insertBtn = screen.getByRole('button', { name: /insert/i });
    expect(insertBtn).toBeDisabled();
  });

  it('Insert button becomes enabled after selecting an upstream node and field', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });

    // Click the upstream node
    fireEvent.click(screen.getByText('HTTP Request'));

    // Click the field
    fireEvent.click(screen.getByText('Result'));

    const insertBtn = screen.getByRole('button', { name: /insert/i });
    expect(insertBtn).not.toBeDisabled();
  });

  it('Insert calls onInsert with the expression and closes', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });

    fireEvent.click(screen.getByText('HTTP Request'));
    fireEvent.click(screen.getByText('Result'));
    fireEvent.click(screen.getByRole('button', { name: /insert/i }));

    expect(baseProps.onInsert).toHaveBeenCalledWith('{{node-1.result}}');
    expect(baseProps.onClose).toHaveBeenCalled();
  });

  it('Cancel button in footer calls onClose', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });
    const cancelBtns = screen.getAllByRole('button', { name: /cancel/i });
    // The footer Cancel button is the last one (first is the X icon in header)
    fireEvent.click(cancelBtns[cancelBtns.length - 1]!);
    expect(baseProps.onClose).toHaveBeenCalled();
  });

  it('Escape key calls onClose', () => {
    render(<TemplatePickerModal {...baseProps} />, { wrapper });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(baseProps.onClose).toHaveBeenCalled();
  });

  // ── $loop virtual node tests ───────────────────────────────────────────────

  const loopProps = {
    ...baseProps,
    currentNodeId: 'body-node',
    nodes: [
      // Loop node paired with loop-end
      { id: 'loop-1', data: { componentId: 'core.loop', endVertexId: 'loop-end-1' } },
      { id: 'loop-end-1', data: { componentId: 'core.loop-end', loopId: 'loop-1' } },
      // Body node (the current node)
      { id: 'body-node', data: { componentId: 'generic.http_request' } },
      // Upstream node before the loop
      { id: 'node-1', data: { componentId: 'generic.http_request' } },
    ],
    edges: [
      { source: 'node-1', target: 'loop-1' },
      // Loop item output feeds the body node
      { source: 'loop-1', target: 'body-node' },
      // Body node feeds loop-end
      { source: 'body-node', target: 'loop-end-1' },
    ],
  };

  it('shows $loop in node list when vertex is inside a loop body', () => {
    render(<TemplatePickerModal {...loopProps} />, { wrapper });
    expect(screen.getByText('Loop Context')).toBeInTheDocument();
  });

  it('does not show $loop when vertex is outside all loops', () => {
    // node-2 is connected to node-1 but not inside any loop
    render(<TemplatePickerModal {...baseProps} />, { wrapper });
    expect(screen.queryByText('Loop Context')).not.toBeInTheDocument();
  });

  it('clicking $loop shows item/index/total/loopVertexId fields', () => {
    render(<TemplatePickerModal {...loopProps} />, { wrapper });
    fireEvent.click(screen.getByText('Loop Context'));
    expect(screen.getByText('item')).toBeInTheDocument();
    expect(screen.getByText('index')).toBeInTheDocument();
    expect(screen.getByText('total')).toBeInTheDocument();
    expect(screen.getByText('loopVertexId')).toBeInTheDocument();
  });

  it('clicking $loop > item inserts {{$loop.item}}', () => {
    render(<TemplatePickerModal {...loopProps} />, { wrapper });
    fireEvent.click(screen.getByText('Loop Context'));
    fireEvent.click(screen.getByText('item'));
    fireEvent.click(screen.getByRole('button', { name: /insert/i }));
    expect(loopProps.onInsert).toHaveBeenCalledWith('{{$loop.item}}');
  });

  it('nested loop shows parent group fields in field tree', () => {
    const nestedLoopProps = {
      ...baseProps,
      currentNodeId: 'inner-body',
      nodes: [
        { id: 'outer-loop', data: { componentId: 'core.loop', endVertexId: 'outer-loop-end' } },
        { id: 'outer-loop-end', data: { componentId: 'core.loop-end', loopId: 'outer-loop' } },
        { id: 'inner-loop', data: { componentId: 'core.loop', endVertexId: 'inner-loop-end' } },
        { id: 'inner-loop-end', data: { componentId: 'core.loop-end', loopId: 'inner-loop' } },
        { id: 'inner-body', data: { componentId: 'generic.http_request' } },
      ],
      edges: [
        { source: 'outer-loop', target: 'inner-loop' },
        { source: 'inner-loop', target: 'inner-body' },
        { source: 'inner-body', target: 'inner-loop-end' },
        { source: 'inner-loop-end', target: 'outer-loop-end' },
      ],
    };
    render(<TemplatePickerModal {...nestedLoopProps} />, { wrapper });
    fireEvent.click(screen.getByText('Loop Context'));
    // Should show item/index/total/loopVertexId twice — once for inner, once for parent.*
    // parent fields appear with the displayName "item", "index" etc. (same i18n key)
    // We verify that parent.item is accessible by checking multiple "item" entries
    const itemFields = screen.getAllByText('item');
    expect(itemFields.length).toBeGreaterThanOrEqual(2);
  });
});
