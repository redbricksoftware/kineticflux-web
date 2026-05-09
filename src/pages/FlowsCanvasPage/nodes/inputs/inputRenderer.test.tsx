import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { renderInput } from './inputRenderer';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div data-testid="secret-picker" />,
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

describe('renderInput dispatcher', () => {
  it('STRING -> textbox', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.STRING, name: 's', displayName: 'S' },
      undefined, vi.fn(), 'org-1',
    )}</>);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });
  it('BOOLEAN -> checkbox', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.BOOLEAN, name: 'b', displayName: 'B' },
      undefined, vi.fn(), 'org-1',
    )}</>);
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });
  it('DROPDOWN -> combobox', () => {
    render(<>{renderInput(
      { type: InputTypeENUM.DROPDOWN, name: 'd', displayName: 'D', options: ['a', 'b'] },
      undefined, vi.fn(), 'org-1',
    )}</>, { wrapper });
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });
  it('HANDLE -> null (no form rendering)', () => {
    const out = renderInput(
      { type: InputTypeENUM.HANDLE, name: 'h', displayName: 'H', accepts: 'X' },
      undefined, vi.fn(), 'org-1',
    );
    expect(out).toBeNull();
  });
});
