import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { AdvancedPanel } from './AdvancedPanel';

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
 changelog: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'normal', displayName: 'Normal' },
    { type: InputTypeENUM.STRING, name: 'tokenUrl', displayName: 'Token URL', advanced: true },
  ],
  outputs: [],
};

describe('AdvancedPanel', () => {
  it('renders only advanced inputs', () => {
    render(
      <AdvancedPanel
        manifest={manifest}
        data={{}}
        organizationId="o"
        onClose={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Token URL')).toBeInTheDocument();
    expect(screen.queryByText('Normal')).not.toBeInTheDocument();
  });

  it('renders the displayName subtitle', () => {
    render(
      <AdvancedPanel
        manifest={manifest}
        data={{}}
        organizationId="o"
        onClose={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/X — additional configuration/)).toBeInTheDocument();
  });

  it('renders empty-state message when no advanced inputs exist', () => {
    const noAdvanced: ComponentManifestDTO = {
      ...manifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'normal', displayName: 'Normal' }],
    };
    render(
      <AdvancedPanel
        manifest={noAdvanced}
        data={{}}
        organizationId="o"
        onClose={vi.fn()}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/No advanced inputs/)).toBeInTheDocument();
  });
});
