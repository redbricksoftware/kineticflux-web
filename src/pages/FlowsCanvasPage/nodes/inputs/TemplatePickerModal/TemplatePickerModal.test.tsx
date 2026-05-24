import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/i18n';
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
  manifests: new Map([
    [
      'generic.http_request',
      {
        componentId: 'generic.http_request',
        name: 'http_request',
        displayName: 'HTTP Request',
        category: 'integration',
        version: 1,
        icon: 'http',
        description: '',
        assistEnabled: false,
        inputs: [],
        outputs: [
          { name: 'result', displayName: 'Result', type: 'object' },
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
});
