import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useAlertStore } from '@/stores/alertStore';
import { CredentialModal } from './CredentialModal';

setupI18nForTests();

// ------------------------------------------------------------------
// Mock the data hooks the modal depends on. We drive `useTestCredentials`'
// mutateAsync directly so we can reject with a server-shaped 422 error.
// ------------------------------------------------------------------
const testMutateAsync = vi.fn();
vi.mock('./hooks/useTestCredentials', () => ({
  useTestCredentials: () => ({ mutateAsync: testMutateAsync, isPending: false }),
}));

const credentialSchema = {
  vendor: 'acme',
  testable: true,
  fields: [
    { key: 'apiKey', displayName: 'API Key', type: 'password', required: true },
  ],
};
vi.mock('./hooks/useCredentialSchema', () => ({
  useCredentialSchema: () => ({ data: credentialSchema, isLoading: false }),
}));

vi.mock('@/api/connectors/useCatalog', () => ({
  useCatalog: () => ({ data: [], isLoading: false }),
}));

vi.mock('@/api/connectors/useCreateConnectorInstance', () => ({
  useCreateConnectorInstance: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
}));

vi.mock('./hooks/useUpdateConnectorInstanceForVendor', () => ({
  useUpdateConnectorInstanceForVendor: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }),
}));

describe('CredentialModal handleTest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('surfaces the server 422 detail in the failure pill instead of swallowing it', async () => {
    // svc rejects the test connection with a structured 422 message.
    // The isAxiosError flag is required so messageFor() can extract the body.
    testMutateAsync.mockRejectedValue({
      isAxiosError: true,
      response: { status: 422, data: { message: 'Invalid API key for region us-east-1' } },
    });

    render(
      <CredentialModal
        vendor="acme"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );

    // Type into the required field so the Test button enables (create mode
    // requires at least one typed field).
    const input = await screen.findByLabelText(/API Key/i);
    fireEvent.change(input, { target: { value: 'bad-key' } });

    const testBtn = screen.getByRole('button', { name: /test connection/i });
    fireEvent.click(testBtn);

    // The failed pill renders "✗ {{reason}}" — the server message must appear,
    // proving the catch no longer sets the reason to null.
    await waitFor(() =>
      expect(screen.getByText(/Invalid API key for region us-east-1/)).toBeInTheDocument(),
    );
  });

  it('marks password fields with autoComplete="new-password" so browsers do not autofill saved logins', async () => {
    render(
      <CredentialModal
        vendor="acme"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );

    const input = (await screen.findByLabelText(/API Key/i)) as HTMLInputElement;
    // A connector secret is not the user's account password — autofilling a
    // saved login here would leak the user's credential into a vendor field.
    expect(input.getAttribute('autocomplete')).toBe('new-password');
  });
});

// ------------------------------------------------------------------
// File upload guard (W16). Override the schema to a single PEM field so the
// file-upload affordance renders.
// ------------------------------------------------------------------
describe('CredentialModal file upload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAlertStore.setState({ alerts: [] });
    // Default the schema to a file-typed field for this block.
    credentialSchema.fields = [
      { key: 'cert', displayName: 'Certificate', type: 'pem', required: true } as never,
    ];
  });

  const renderModal = () =>
    render(
      <CredentialModal
        vendor="acme"
        orgId="org-1"
        mode="create"
        onClose={() => {}}
        onSaved={() => {}}
      />,
    );

  const fileInput = () =>
    document.getElementById('cred-field-cert') as HTMLInputElement;

  it('rejects an oversized file with a localized toast and does not set the field', async () => {
    renderModal();
    await waitFor(() => expect(fileInput()).toBeTruthy());

    // 300KB > 256KB cap. Stub `size` since jsdom derives it from content length.
    const big = new File(['x'], 'big.pem', { type: 'application/x-pem-file' });
    Object.defineProperty(big, 'size', { value: 300 * 1024 });
    const textSpy = vi.spyOn(big, 'text');

    fireEvent.change(fileInput(), { target: { files: [big] } });

    await waitFor(() => {
      const alerts = useAlertStore.getState().alerts;
      expect(alerts.some((a) => a.variant === 'error' && /too large/i.test(a.title))).toBe(true);
    });
    // The oversized file must not have been read, and no filename chip renders.
    expect(textSpy).not.toHaveBeenCalled();
    expect(screen.queryByText('big.pem')).toBeNull();
  });

  it('catches a file.text() rejection with a localized toast and does not set the filename', async () => {
    renderModal();
    await waitFor(() => expect(fileInput()).toBeTruthy());

    const f = new File(['cert-bytes'], 'cert.pem', { type: 'application/x-pem-file' });
    Object.defineProperty(f, 'size', { value: 10 });
    vi.spyOn(f, 'text').mockRejectedValue(new Error('read error'));

    fireEvent.change(fileInput(), { target: { files: [f] } });

    await waitFor(() => {
      const alerts = useAlertStore.getState().alerts;
      expect(alerts.some((a) => a.variant === 'error' && /could not read/i.test(a.title))).toBe(true);
    });
    expect(screen.queryByText('cert.pem')).toBeNull();
  });
});
