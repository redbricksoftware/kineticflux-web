import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { SecretPicker } from './SecretPicker';

vi.mock('@/api/secret-refs', () => ({
  listSecretRefs: vi.fn(),
  createSecretRef: vi.fn(),
}));
import { listSecretRefs, createSecretRef } from '@/api/secret-refs';

const REF_A = {
  secretRefId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  name: 'Stripe Prod', kind: SecretKindENUM.API_KEY,
  vaultPath: 'p', isActive: true,
};

const wrap = (ui: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
};

describe('SecretPicker', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists existing refs and selects one', async () => {
    (listSecretRefs as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([REF_A]);
    const onChange = vi.fn();
    render(wrap(<SecretPicker organizationId="o" kind={SecretKindENUM.API_KEY} onChange={onChange} />));
    const select = await screen.findByTestId('secret-picker-select') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: REF_A.secretRefId } });
    expect(onChange).toHaveBeenCalledWith(REF_A.secretRefId);
  });

  it('offers only what a flow may use; an older svc does not say (svc-944-05)', async () => {
    vi.mocked(listSecretRefs).mockResolvedValue([
      REF_A,
      { ...REF_A, secretRefId: 'b', name: 'Own', bindable: true },
      { ...REF_A, secretRefId: 'c', name: 'connector-instance:slack', bindable: false },
    ] as never);
    render(wrap(<SecretPicker organizationId="o" value="b" onChange={vi.fn()} />));
    await screen.findByTestId('secret-picker-select');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([expect.any(String), 'Stripe Prod', 'Own']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says at the field that a saved secret can no longer be used (svc-944-05)', async () => {
    vi.mocked(listSecretRefs).mockResolvedValue([REF_A, { ...REF_A, secretRefId: 'c', name: 'token-svc/key', bindable: false }] as never);
    render(wrap(<SecretPicker organizationId="o" value="c" onChange={vi.fn()} />));
    const select = await screen.findByTestId('secret-picker-select');
    expect(select).toHaveDisplayValue('token-svc/key');
    expect(screen.getByRole('option', { name: 'token-svc/key' })).toBeDisabled();
    expect(select).toBeInvalid();
    expect(select).toHaveAccessibleDescription(/no longer use this secret|secretPicker\.reserved/);
  });

  it('creates a new ref and emits the new secretRefId', async () => {
    (listSecretRefs as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (createSecretRef as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      secretRefId: 'newid', name: 'New', kind: SecretKindENUM.API_KEY,
      vaultPath: 'p', isActive: true,
    });
    const onChange = vi.fn();
    render(wrap(<SecretPicker organizationId="o" kind={SecretKindENUM.API_KEY} onChange={onChange} />));

    fireEvent.click(await screen.findByTestId('secret-picker-new'));
    fireEvent.change(screen.getByTestId('secret-picker-name'), { target: { value: 'New' } });
    fireEvent.change(screen.getByTestId('secret-picker-value'), { target: { value: 'plaintext' } });
    fireEvent.click(screen.getByTestId('secret-picker-save'));

    await waitFor(() => expect(createSecretRef).toHaveBeenCalledWith('o', {
      name: 'New', kind: SecretKindENUM.API_KEY, value: 'plaintext',
    }));
    expect(onChange).toHaveBeenCalledWith('newid');
  });

  it('uploads a file via Upload file → fills value with raw text (newlines preserved)', async () => {
    // Regression for the PEM-mangling bug: pasting multi-line PEM into the
    // <input type=password> stripped newlines server-side, so OpenSSL rejected
    // the secret at runtime with "no start line". The Upload file path must
    // route file.text() into the create payload verbatim so the BEGIN/END
    // wrappers and separators survive.
    (listSecretRefs as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (createSecretRef as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      secretRefId: 'pemid', name: 'cert.pem', kind: SecretKindENUM.GENERIC,
      vaultPath: 'p', isActive: true,
    });
    const onChange = vi.fn();
    render(wrap(<SecretPicker organizationId="o" onChange={onChange} />));

    fireEvent.click(await screen.findByTestId('secret-picker-new'));

    const pem = '-----BEGIN CERTIFICATE-----\nABCDEF\nGHIJKL\n-----END CERTIFICATE-----\n';
    const file = new File([pem], 'cert.pem', { type: 'application/x-pem-file' });
    const fileInput = screen.getByTestId('secret-picker-file-input') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
    fireEvent.change(fileInput);

    // The file badge + auto-name-from-filename appear once file.text() resolves.
    await waitFor(() => expect(screen.getByTestId('secret-picker-file-badge')).toBeInTheDocument());
    expect((screen.getByTestId('secret-picker-name') as HTMLInputElement).value).toBe('cert.pem');
    // The value textbox is hidden while a file is bound (it would corrupt the
    // multi-line content); only the badge is rendered in its place.
    expect(screen.queryByTestId('secret-picker-value')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('secret-picker-save'));
    await waitFor(() => expect(createSecretRef).toHaveBeenCalledWith('o', {
      name: 'cert.pem', kind: SecretKindENUM.GENERIC, value: pem,
    }));
    expect(onChange).toHaveBeenCalledWith('pemid');
  });

  it('clearing the uploaded file restores the plaintext input', async () => {
    (listSecretRefs as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    render(wrap(<SecretPicker organizationId="o" onChange={vi.fn()} />));
    fireEvent.click(await screen.findByTestId('secret-picker-new'));
    const file = new File(['abc'], 'a.txt');
    const fileInput = screen.getByTestId('secret-picker-file-input') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
    fireEvent.change(fileInput);
    await waitFor(() => expect(screen.getByTestId('secret-picker-file-badge')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('secret-picker-file-clear'));
    expect(screen.queryByTestId('secret-picker-file-badge')).not.toBeInTheDocument();
    expect(screen.getByTestId('secret-picker-value')).toBeInTheDocument();
  });

  it('disables selecting and creating secrets when disabled=true', async () => {
    (listSecretRefs as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([REF_A]);
    const onChange = vi.fn();
    render(wrap(<SecretPicker organizationId="o" kind={SecretKindENUM.API_KEY} onChange={onChange} disabled />));

    const select = await screen.findByTestId('secret-picker-select');
    const newButton = await screen.findByTestId('secret-picker-new');
    expect(select).toBeDisabled();
    expect(newButton).toBeDisabled();

    fireEvent.click(newButton);

    expect(screen.queryByTestId('secret-picker-name')).not.toBeInTheDocument();
    expect(createSecretRef).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
