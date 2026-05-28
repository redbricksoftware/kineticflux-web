import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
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
    testMutateAsync.mockRejectedValue({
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
});
