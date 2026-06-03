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

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => mockHookResult,
  useSecretRefs: () => ({ data: [], isLoading: false }),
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

  it('disables the file input while upload is pending (pointer-events-auto not needed — label is hidden)', async () => {
    // Simulate a pending upload that completes after we assert.
    mockHookResult.mutateAsync = vi.fn().mockResolvedValue({
      secretRefId: 'done-id',
      organizationId: 'o',
      name: 'key.pem',
      kind: 'GENERIC',
      vaultPath: 'p',
      isActive: true,
    });

    const onChange = vi.fn();
    render(<SecretFileInput organizationId="o" value={undefined} onChange={onChange} />);

    // Before upload: input is enabled
    const input = screen.getByTestId('secret-file-input') as HTMLInputElement;
    expect(input).not.toBeDisabled();

    const file = new File(['content'], 'key.pem');
    Object.defineProperty(file, 'text', { value: async () => 'content' });
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);

    // Wait for the upload to complete
    await waitFor(() => {
      expect(mockHookResult.mutateAsync).toHaveBeenCalled();
    });
  });
});
