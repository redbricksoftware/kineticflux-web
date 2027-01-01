import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConnectorEnvironmentENUM, ConnectorStatusENUM, CredentialTestStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { ConnectorInstanceCombobox } from '../ConnectorInstanceCombobox';

function makeInstance(overrides: Partial<ConnectorInstanceRowDTO> = {}): ConnectorInstanceRowDTO {
  return {
    connectorInstanceId: 'ci-1',
    organizationId: 'org-1',
    connectorId: 'conn-1',
    connectorVendor: 's3',
    connectorDisplayName: 'AWS S3',
    connectorIcon: null,
    connectorStatus: ConnectorStatusENUM.GA,
    connectorAllowedAuthTypes: ['S3_ACCESS_KEY' as ConnectorInstanceRowDTO['connectorAllowedAuthTypes'][0]],
    name: 'Default',
    secretRefId: null,
    authType: null,
    enabled: true,
    lastUsedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: null,
    environment: ConnectorEnvironmentENUM.PRODUCTION,
    lastTestStatus: null,
    lastTestedAt: null,
    metadata: null,
    ...overrides,
  };
}

const INSTANCES: ConnectorInstanceRowDTO[] = [
  makeInstance({ connectorInstanceId: 'ci-prod', name: 'Production S3' }),
  makeInstance({ connectorInstanceId: 'ci-stage', name: 'Staging S3' }),
  makeInstance({ connectorInstanceId: 'ci-dev', name: 'Dev S3' }),
];

function renderCombobox(props: Partial<React.ComponentProps<typeof ConnectorInstanceCombobox>> = {}) {
  const baseProps: React.ComponentProps<typeof ConnectorInstanceCombobox> = {
    instances: props.instances ?? INSTANCES,
    value: props.value ?? '',
    onChange: props.onChange ?? vi.fn(),
    ariaLabel: 'Connection',
    ...props,
  };
  return render(<ConnectorInstanceCombobox {...baseProps} />);
}

describe('ConnectorInstanceCombobox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the selected instance name when value matches an entry', () => {
    renderCombobox({ value: 'ci-stage' });
    expect(screen.getByRole('combobox', { name: 'Connection' })).toHaveValue('Staging S3');
  });

  it('renders all options once the input is focused', () => {
    renderCombobox();
    fireEvent.focus(screen.getByRole('combobox', { name: 'Connection' }));
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('filters options by case-insensitive substring on the typed query', () => {
    renderCombobox();
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'stag' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /staging s3/i })).toBeInTheDocument();
  });

  it('shows the noMatches label when the filter has no hits', () => {
    renderCombobox();
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'nothing matches' } });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getByTestId('connector-instance-combobox-empty')).toBeInTheDocument();
  });

  it('commits via Enter on the highlighted option (default: index 0)', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('ci-prod');
  });

  it('moves highlight with ArrowDown and commits the new highlight on Enter', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('ci-stage');
  });

  it('closes the menu on Escape without changing value', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange, value: 'ci-prod' });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Enter alone keeps the current connection, and does nothing in a closed menu (web-036-07)', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange, value: 'ci-stage' });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('ci-stage');
    onChange.mockClear();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.change(input, { target: { value: 'dev' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('ci-dev');
  });

  it('Enter alone does not replace a connection that is not in the list (web-036-07)', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange, value: 'ci-gone' });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('ci-prod');
  });

  it('exposes a clear button that emits empty string when a value is selected', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange, value: 'ci-stage' });
    fireEvent.mouseDown(screen.getByTestId('connector-instance-combobox-clear'));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('does not render the clear button when nothing is selected', () => {
    renderCombobox({ value: '' });
    expect(screen.queryByTestId('connector-instance-combobox-clear')).not.toBeInTheDocument();
  });

  it('respects disabled — input is disabled and clicks are inert', () => {
    const onChange = vi.fn();
    renderCombobox({ onChange, disabled: true, value: 'ci-prod' });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    expect(input).toBeDisabled();
    // Clear button is hidden when disabled to avoid an interactive override.
    expect(screen.queryByTestId('connector-instance-combobox-clear')).not.toBeInTheDocument();
  });

  it('renders a Create new… item at the end of the list when onCreate is provided', () => {
    const onCreate = vi.fn();
    const onChange = vi.fn();
    renderCombobox({ onChange, onCreate });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    const createOption = screen.getByRole('option', { name: /create new/i });
    expect(createOption).toBeInTheDocument();
    fireEvent.mouseDown(createOption);
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders an edit pencil per row when onEdit is provided and emits the instance id without committing', () => {
    const onEdit = vi.fn();
    const onChange = vi.fn();
    renderCombobox({
      onChange,
      onEdit,
      instances: [makeInstance({ connectorInstanceId: 'ci-only', name: 'A' })],
    });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    fireEvent.focus(input);
    const editBtn = screen.getByLabelText(/edit a/i);
    fireEvent.mouseDown(editBtn);
    expect(onEdit).toHaveBeenCalledWith('ci-only');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('renders a green Verified pill when lastTestStatus is VERIFIED', () => {
    renderCombobox({
      instances: [
        makeInstance({
          connectorInstanceId: 'ci-verified',
          name: 'Verified Conn',
          lastTestStatus: CredentialTestStatusENUM.VERIFIED,
        }),
      ],
    });
    fireEvent.focus(screen.getByRole('combobox', { name: 'Connection' }));
    const pill = screen.getByText('Verified');
    expect(pill).toBeInTheDocument();
    expect(pill.className).toContain('bg-green-100');
  });

  it('renders an amber Not tested pill when lastTestStatus is null', () => {
    renderCombobox({
      instances: [
        makeInstance({
          connectorInstanceId: 'ci-untested',
          name: 'Untested Conn',
          lastTestStatus: null,
        }),
      ],
    });
    fireEvent.focus(screen.getByRole('combobox', { name: 'Connection' }));
    const pill = screen.getByText('Not tested');
    expect(pill).toBeInTheDocument();
    expect(pill.className).toContain('bg-amber-100');
  });

  it('renders a red Test failed pill when lastTestStatus is FAILED', () => {
    renderCombobox({
      instances: [
        makeInstance({
          connectorInstanceId: 'ci-failed',
          name: 'Failed Conn',
          lastTestStatus: CredentialTestStatusENUM.FAILED,
        }),
      ],
    });
    fireEvent.focus(screen.getByRole('combobox', { name: 'Connection' }));
    const pill = screen.getByText('Test failed');
    expect(pill).toBeInTheDocument();
    expect(pill.className).toContain('bg-red-100');
  });

  it('says that the last test failed rather than that the sign-in ends soon', () => {
    renderCombobox({ instances: [
      makeInstance({ connectorInstanceId: 'a', name: 'A', lastTestStatus: CredentialTestStatusENUM.FAILED, metadata: { oauthAccountId: 'x', signInEndsAt: new Date(Date.now() + 86_400_000).toISOString() } }),
    ] });
    fireEvent.focus(screen.getByTestId('connector-instance-combobox-input'));
    expect(screen.getByTestId('connector-instance-combobox-option-a')).toHaveTextContent('Test failed');
  });

  it('says that somebody has to sign in again, whatever the last test said', () => {
    renderCombobox({ instances: [
      makeInstance({ connectorInstanceId: 'a', name: 'A', lastTestStatus: CredentialTestStatusENUM.FAILED, metadata: { signInRefusedAt: '2026-01-01T00:00:00Z' } }),
      makeInstance({ connectorInstanceId: 'b', name: 'B', lastTestStatus: CredentialTestStatusENUM.VERIFIED, metadata: { oauthAccountId: 'x', signInEndsAt: new Date(Date.now() + 86_400_000).toISOString() } }),
    ] });
    fireEvent.focus(screen.getByTestId('connector-instance-combobox-input'));
    expect(screen.getByTestId('connector-instance-combobox-option-a')).toHaveTextContent('Sign in again');
    expect(screen.getByTestId('connector-instance-combobox-option-b')).toHaveTextContent(/Sign-in ends \d/);
  });

  it('shows emptyOptionLabel when closed and empty, puts it first in menu, and supports keyboard navigation', () => {
    const onChange = vi.fn();
    renderCombobox({
      value: '',
      onChange,
      emptyOptionLabel: 'No connection (public address)',
    });

    const input = screen.getByRole('combobox', { name: 'Connection' });
    expect(input).toHaveValue('No connection (public address)');

    fireEvent.focus(input);
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveTextContent('No connection (public address)');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    // ArrowDown moves past emptyOptionLabel to the first real instance (ci-prod)
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('ci-prod');
  });

  it('focuses the input when focusToken changes', () => {
    const { rerender } = renderCombobox({ focusToken: undefined });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    expect(input).not.toHaveFocus();
    rerender(
      <ConnectorInstanceCombobox
        instances={INSTANCES}
        value=""
        ariaLabel="Connection"
        onChange={vi.fn()}
        focusToken={1}
      />,
    );
    expect(input).toHaveFocus();
  });

  it('shows warning "Connection not found" for a deleted connection id even when optional', () => {
    const onChange = vi.fn();
    renderCombobox({
      value: 'gone-id',
      onChange,
      emptyOptionLabel: 'No connection (public address)',
    });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    expect(input).toHaveValue('Connection not found');
    expect(input).toHaveAttribute('placeholder', 'Connection not found');
    expect(input).toHaveAttribute('data-status', 'missing');
    expect(input.className).toContain('amber');

    // Enter alone must not silently replace an unresolved id
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows warning switched-off label when the selected connection is disabled and hides it from options', () => {
    const onChange = vi.fn();
    renderCombobox({
      instances: [
        ...INSTANCES,
        makeInstance({ connectorInstanceId: 'ci-off', name: 'Old HTTP', enabled: false }),
      ],
      value: 'ci-off',
      onChange,
      emptyOptionLabel: 'No connection (public address)',
    });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    expect(input).toHaveValue('Old HTTP (switched off)');
    expect(input).toHaveAttribute('placeholder', 'Old HTTP (switched off)');
    expect(input).toHaveAttribute('data-status', 'disabled');
    expect(input.className).toContain('amber');

    fireEvent.focus(input);
    expect(screen.queryByRole('option', { name: /old http/i })).not.toBeInTheDocument();
  });

  it('shows neither "No connection" nor an error while connections are loading', () => {
    renderCombobox({
      instances: [],
      value: 'ci-1',
      isLoading: true,
      emptyOptionLabel: 'No connection (public address)',
    });
    const input = screen.getByRole('combobox', { name: 'Connection' });
    expect(input).toHaveValue('');
    expect(input).toHaveAttribute('placeholder', 'Loading connections…');
    expect(input).toHaveAttribute('data-status', 'loading');
    expect(input.className).not.toContain('amber');
  });
});
