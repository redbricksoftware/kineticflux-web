import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NodeConfigForm } from './NodeConfigForm';

vi.mock('@/api/secret-refs', () => ({
  listSecretRefs: vi.fn().mockResolvedValue([]),
  createSecretRef: vi.fn(),
}));

const wrap = (ui: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
};

describe('NodeConfigForm', () => {
  it('renders text + enum + secret fields for httpRequest', async () => {
    const onChange = vi.fn();
    render(wrap(
      <NodeConfigForm
        organizationId="o"
        nodeType="httpRequest"
        data={{ method: 'GET', url: '' }}
        onChange={onChange}
      />,
    ));
    expect(screen.getByTestId('field-method')).toBeInTheDocument();
    expect(screen.getByTestId('field-url')).toBeInTheDocument();
    expect(await screen.findByTestId('secret-picker-select')).toBeInTheDocument();
  });

  it('emits onChange with merged data when a text field changes', () => {
    const onChange = vi.fn();
    render(wrap(
      <NodeConfigForm
        organizationId="o"
        nodeType="httpRequest"
        data={{ method: 'GET', url: '' }}
        onChange={onChange}
      />,
    ));
    fireEvent.change(screen.getByTestId('field-url'), { target: { value: 'https://x' } });
    expect(onChange).toHaveBeenCalledWith({ method: 'GET', url: 'https://x' });
  });
});
