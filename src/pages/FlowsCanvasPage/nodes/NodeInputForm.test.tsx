import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
  it('renders non-advanced inputs including HANDLE inputs (HANDLE row has no editor, just a label)', () => {
    render(<NodeInputForm manifest={manifest} data={{ inline: '', adv: '' }} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByText('Inline')).toBeInTheDocument();
    // Advanced inputs are still hidden
    expect(screen.queryByText('Adv')).not.toBeInTheDocument();
    // HANDLE inputs now render as a row (the handle dot is supplied by ComponentNode, not NodeInputForm)
    expect(screen.getByText('H')).toBeInTheDocument();
  });
  it('marks required inputs with *', () => {
    render(<NodeInputForm manifest={manifest} data={{}} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByLabelText(/required/i)).toBeInTheDocument();
  });
  it('renders connected badge instead of editor when incomingByInput has entry for that input', () => {
    const incoming = new Map([
      ['inline', { upstreamLabel: 'Node A', sourceHandle: 'out', upstreamNodeId: 'a1' }],
    ]);
    render(
      <NodeInputForm
        manifest={manifest}
        data={{ inline: '' }}
        organizationId="o"
        onChange={vi.fn()}
        incomingByInput={incoming}
      />,
    );
    expect(screen.getByText(/from Node A\.out/i)).toBeInTheDocument();
  });

  it('renders auth profile selector labeled "Authentication" and updates selected profile', () => {
    const onSelect = vi.fn();
    render(
      <NodeInputForm
        manifest={{
          ...manifest,
          inputs: [
            { type: InputTypeENUM.SECRET, name: 'botToken', displayName: 'Authentication', required: true },
          ],
        }}
        data={{ botToken: 'sec-1' }}
        organizationId="o"
        onChange={vi.fn()}
        authenticationSelector={{
          inputName: 'botToken',
          selectedProfileId: 'p1',
          options: [
            { profileId: 'p1', name: 'Slack Auth' },
            { profileId: 'p2', name: 'Slack Auth 2' },
          ],
          onSelect,
        }}
      />,
    );

    const select = screen.getByLabelText('Authentication');
    expect(select).toBeInTheDocument();
    expect(screen.queryByTestId('secret-picker')).not.toBeInTheDocument();
    (select as HTMLSelectElement).value = 'p2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith('p2');
  });

  it('disables auth profile selector in read-only mode', () => {
    const onSelect = vi.fn();
    render(
      <NodeInputForm
        manifest={{
          ...manifest,
          inputs: [
            { type: InputTypeENUM.SECRET, name: 'botToken', displayName: 'Authentication', required: true },
          ],
        }}
        data={{ botToken: 'sec-1' }}
        organizationId="o"
        onChange={vi.fn()}
        readOnly
        authenticationSelector={{
          inputName: 'botToken',
          selectedProfileId: 'p1',
          options: [
            { profileId: 'p1', name: 'Slack Auth' },
            { profileId: 'p2', name: 'Slack Auth 2' },
          ],
          onSelect,
        }}
      />,
    );

    const select = screen.getByLabelText('Authentication') as HTMLSelectElement;
    expect(select).toBeDisabled();
    fireEvent.change(select, { target: { value: 'p2' } });
    expect(onSelect).not.toHaveBeenCalled();
  });
});
