import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SecretFileInput } from './SecretFileInput';

const mutateAsync = vi.fn(async (body: { name: string; kind: string; value: string }) => ({
  secretRefId: `id-${body.name}`,
  organizationId: 'o',
  name: body.name,
  kind: body.kind as 'GENERIC',
  vaultPath: 'p',
  isActive: true,
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync, isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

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
    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({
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
