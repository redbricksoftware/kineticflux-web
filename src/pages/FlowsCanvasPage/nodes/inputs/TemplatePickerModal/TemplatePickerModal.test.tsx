import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('shows the empty-state copy and no "now" entry when the current vertex has no inbound edge', () => {
    // Final-review fix (DATE-TOKEN-1): template expressions — including
    // `{{now}}` — resolve only on vertices with >=1 inbound edge (spec §14.4);
    // root/trigger fields pass literals through unresolved. Offering the "now"
    // entry on a root vertex would steer authors into a token that silently
    // never resolves, so with `edges: []` (node-2 has no inbound edge) neither
    // an upstream node nor the "now" entry is offered — NodePickerList falls
    // back to its "no upstream nodes" empty state.
    render(
      <TemplatePickerModal
        {...baseProps}
        edges={[]}
      />,
      { wrapper },
    );
    expect(screen.queryByText('Current date/time')).not.toBeInTheDocument();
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
      { source: 'loop-1', sourceHandle: 'item', target: 'body-node' },
      // Body node feeds loop-end
      { source: 'body-node', target: 'loop-end-1' },
    ],
  };

  it('shows $loop in node list when vertex is inside a loop body', () => {
    render(<TemplatePickerModal {...loopProps} />, { wrapper });
    expect(screen.getByText('Loop Context')).toBeInTheDocument();
  });

  it('shows $loop in a side branch of the body, such as an error handler', () => {
    render(
      <TemplatePickerModal
        {...loopProps}
        currentNodeId="handler"
        nodes={[...loopProps.nodes, { id: 'handler', data: { componentId: 'core.a' } }]}
        edges={[...loopProps.edges, { source: 'body-node', target: 'handler' }]}
      />,
      { wrapper },
    );
    expect(screen.getByText('Loop Context')).toBeInTheDocument();
  });

  it('does not show $loop in a handler that also serves a step before the loop, so runs outside too', () => {
    render(
      <TemplatePickerModal
        {...loopProps}
        currentNodeId="handler"
        nodes={[...loopProps.nodes, { id: 'handler', data: { componentId: 'core.a' } }]}
        edges={[...loopProps.edges, ...['node-1', 'body-node'].map((source) => ({ source, target: 'handler', targetHandle: 'error', data: { kind: 'ERROR' } }))]}
      />,
      { wrapper },
    );
    expect(screen.queryByText('Loop Context')).toBeNull();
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
        { source: 'outer-loop', sourceHandle: 'item', target: 'inner-loop' },
        { source: 'inner-loop', sourceHandle: 'item', target: 'inner-body' },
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

  // ── "Current date/time" (now) entry ────────────────────────────────────────

  describe('current date/time entry', () => {
    function renderModal(overrides: Partial<typeof baseProps> = {}) {
      const props = { ...baseProps, ...overrides };
      render(<TemplatePickerModal {...props} />, { wrapper });
      return props;
    }

    it('lists "Current date/time" even with zero upstream nodes, as long as the vertex has an inbound edge', () => {
      // The dangling edge (source 'ghost' doesn't exist in `nodes`) gives
      // currentNodeId ('node-2') an inbound edge — satisfying the now-entry
      // gate — while `nodes: []` keeps the upstream-node list empty, so this
      // still exercises the "zero upstream nodes" case the test name promises.
      renderModal({ nodes: [], edges: [{ source: 'ghost', target: 'node-2' }] });
      expect(screen.getByText('Current date/time')).toBeInTheDocument();
    });

    it('inserts a preset token', async () => {
      const onInsert = vi.fn();
      renderModal({ onInsert });
      await userEvent.click(screen.getByText('Current date/time'));
      await userEvent.selectOptions(screen.getByLabelText('Format'), 'datestamp');
      await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
      expect(onInsert).toHaveBeenCalledWith("{{now | date('datestamp')}}");
    });

    it('inserts a date(\'iso\') token for iso with no zone (no bare-{{now}} shortcut)', async () => {
      // Fix DATE-TOKEN-1 (final review): bare {{now}} keeps milliseconds while
      // date('iso') truncates to whole seconds, so they're no longer
      // interchangeable — the picker always goes through the date filter.
      const onInsert = vi.fn();
      renderModal({ onInsert });
      await userEvent.click(screen.getByText('Current date/time'));
      await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
      expect(onInsert).toHaveBeenCalledWith("{{now | date('iso')}}");
    });

    it('inserts a custom pattern with a zone', async () => {
      const onInsert = vi.fn();
      renderModal({ onInsert });
      await userEvent.click(screen.getByText('Current date/time'));
      await userEvent.selectOptions(screen.getByLabelText('Format'), 'custom');
      await userEvent.type(screen.getByLabelText('Custom pattern'), 'MMddyyyy');
      await userEvent.type(screen.getByLabelText('Timezone (IANA, default UTC)'), 'America/New_York');
      await userEvent.click(screen.getByRole('button', { name: 'Insert' }));
      expect(onInsert).toHaveBeenCalledWith("{{now | date('MMddyyyy', 'America/New_York')}}");
    });

    it('disables Insert while custom pattern is empty and shows invalid-zone copy', async () => {
      renderModal({});
      await userEvent.click(screen.getByText('Current date/time'));
      await userEvent.selectOptions(screen.getByLabelText('Format'), 'custom');
      expect(screen.getByRole('button', { name: 'Insert' })).toBeDisabled();
      await userEvent.type(screen.getByLabelText('Custom pattern'), 'yyyy');
      await userEvent.type(screen.getByLabelText('Timezone (IANA, default UTC)'), 'Nope/Nope');
      expect(screen.getByText('Not a valid IANA timezone')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Insert' })).toBeDisabled();
    });
  });
});
