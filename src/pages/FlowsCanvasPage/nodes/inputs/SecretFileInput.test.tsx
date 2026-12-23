import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SecretFileInput } from './SecretFileInput';

// The hook result is controlled via this mutable object so individual tests
// can swap in a rejecting mutateAsync without re-importing the module.
const mockHookResult = {
  mutateAsync: vi.fn(async (body: { name: string; kind: string; value: string }) => ({
    secretRefId: `id-${body.name}`,
    organizationId: 'o',
    name: body.name,
    kind: body.kind as 'GENERIC',
    vaultPath: 'p',
    isActive: true,
  })),
  isPending: false,
  isError: false,
};

const mockRefs = [{ secretRefId: 'mine' }, { secretRefId: 'reserved', bindable: false }];

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => mockHookResult,
  useSecretRefs: () => ({ data: mockRefs, isLoading: false }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  // Reset to the default passing implementation before each test.
  mockHookResult.isPending = false;
  mockHookResult.isError = false;
  mockHookResult.mutateAsync = vi.fn(async (body: { name: string; kind: string; value: string }) => ({
    secretRefId: `id-${body.name}`,
    organizationId: 'o',
    name: body.name,
    kind: body.kind as 'GENERIC',
    vaultPath: 'p',
    isActive: true,
  }));
});

describe('SecretFileInput', () => {
  it('says that a bound secret can no longer be used by a flow (svc-944-05)', () => {
    const { rerender } = render(<SecretFileInput organizationId="o" value="mine" onChange={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<SecretFileInput organizationId="o" value="reserved" onChange={vi.fn()} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('renders a drop hint when not bound', () => {
    render(<SecretFileInput organizationId="o" value={undefined} onChange={vi.fn()} />);
    expect(screen.getByText(/drop a file/i)).toBeInTheDocument();
  });

  it('reads file as text and creates SecretRef on file select', async () => {
    const onChange = vi.fn();
    render(<SecretFileInput organizationId="o" value={undefined} onChange={onChange} />);
    const file = new File(['-----BEGIN CERT-----\n...\n-----END CERT-----'], 'cert.pem');
    Object.defineProperty(file, 'text', { value: async () => '-----BEGIN CERT-----\n...\n-----END CERT-----' });
    const input = screen.getByTestId('secret-file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockHookResult.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({
      name: expect.stringContaining('cert.pem'),
      kind: 'GENERIC',
      value: '-----BEGIN CERT-----\n...\n-----END CERT-----',
    }));
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining('cert.pem'));
  });

  it('renders bound state with clear button when value is set', () => {
    const onChange = vi.fn();
    render(<SecretFileInput organizationId="o" value="some-id" onChange={onChange} />);
    expect(screen.getByText(/bound/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(onChange).toHaveBeenCalledWith('');
  });
});

describe('SecretFileInput — error path', () => {
  it('shows an error message when mutateAsync rejects', async () => {
    // Swap in a rejecting mutateAsync for this test.
    mockHookResult.mutateAsync = vi.fn().mockRejectedValue(new Error('server 500'));

    const onChange = vi.fn();
    render(<SecretFileInput organizationId="o" value={undefined} onChange={onChange} />);

    const file = new File(['content'], 'key.pem');
    Object.defineProperty(file, 'text', { value: async () => 'content' });
    const input = screen.getByTestId('secret-file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/upload failed/i);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('disables the file input while upload is pending (web-25-F3 regression guard)', () => {
    // Directly set isPending = true to assert the disabled guard without
    // racing the async upload — the component reads create.isPending synchronously.
    mockHookResult.isPending = true;

    render(<SecretFileInput organizationId="o" value={undefined} onChange={vi.fn()} />);

    // When isPending is true the input must be disabled and show 'Uploading…'
    const input = screen.getByTestId('secret-file-input') as HTMLInputElement;
    expect(input).toBeDisabled();
    expect(screen.getByText(/uploading/i)).toBeInTheDocument();

    // Reset for subsequent tests
    mockHookResult.isPending = false;
  });
});
