import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SecretKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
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
