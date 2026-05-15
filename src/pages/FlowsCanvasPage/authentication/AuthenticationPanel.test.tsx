import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AuthenticationPanel } from './AuthenticationPanel';

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: ({ disabled }: { disabled?: boolean }) => (
    <div data-testid="secret-picker" data-disabled={disabled ? 'true' : 'false'} />
  ),
}));

describe('AuthenticationPanel', () => {
  const baseSection = {
    vendor: 'slack',
    profiles: [
      {
        profileId: 'p1',
        connectorVendor: 'slack',
        name: 'Slack Auth',
        fields: { botToken: 'sec-1' },
        vertexIds: ['n1'],
      },
    ],
    authFields: [{ fieldKey: 'botToken', label: 'Authentication' }],
    nodes: [{ nodeId: 'n1', label: 'Slack Post Message', assignedProfileId: 'p1' }],
    nodeCounts: new Map([['p1', 1]]),
  };

  it('passes readOnly to SecretPicker disabled', () => {
    render(
      <AuthenticationPanel
        organizationId="o"
        readOnly
        sections={[baseSection]}
        onSplitProfile={vi.fn()}
        onRenameProfile={vi.fn()}
        onRemoveSplitProfile={vi.fn()}
        onProfileFieldChange={vi.fn()}
        onAssignNodeProfile={vi.fn()}
      />,
    );

    expect(screen.getByTestId('secret-picker')).toHaveAttribute('data-disabled', 'true');
  });

  it('clears blank rename draft on blur and falls back to canonical profile name', () => {
    const onRenameProfile = vi.fn();
    render(
      <AuthenticationPanel
        organizationId="o"
        readOnly={false}
        sections={[baseSection]}
        onSplitProfile={vi.fn()}
        onRenameProfile={onRenameProfile}
        onRemoveSplitProfile={vi.fn()}
        onProfileFieldChange={vi.fn()}
        onAssignNodeProfile={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('Authentication profile Slack Auth');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(input).toHaveValue('   ');

    fireEvent.blur(input);
    expect(onRenameProfile).toHaveBeenCalledWith('p1', '   ');
    expect(input).toHaveValue('Slack Auth');
  });
});
