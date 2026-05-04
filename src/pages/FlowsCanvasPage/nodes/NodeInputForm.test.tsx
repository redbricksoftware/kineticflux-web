import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { NodeInputForm } from './NodeInputForm';

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div data-testid="secret-picker" />,
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

const manifest: ComponentManifestDTO = {
  componentId: 'x', vendor: 'v', name: 'x', displayName: 'X', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [
    { type: InputTypeENUM.STRING, name: 'inline', displayName: 'Inline', required: true },
    { type: InputTypeENUM.STRING, name: 'adv', displayName: 'Adv', advanced: true },
    { type: InputTypeENUM.HANDLE, name: 'h', displayName: 'H', accepts: 'X' },
  ],
  outputs: [],
};

describe('NodeInputForm', () => {
  it('renders only non-advanced, non-HANDLE inputs', () => {
    render(<NodeInputForm manifest={manifest} data={{ inline: '', adv: '' }} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByText('Inline')).toBeInTheDocument();
    expect(screen.queryByText('Adv')).not.toBeInTheDocument();
    expect(screen.queryByText('H')).not.toBeInTheDocument();
  });
  it('marks required inputs with *', () => {
    render(<NodeInputForm manifest={manifest} data={{}} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByLabelText(/required/i)).toBeInTheDocument();
  });
});
