import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ConnectorInstanceRowDTO, ConnectorInstanceUsageDTO } from '@/api/connectors';
import { ConnectorStatusENUM, ConnectorEnvironmentENUM } from '@kineticflux/shared-dto/enums/index';
import { ConnectorDeleteConfirmDialog } from '../ConnectorDeleteConfirmDialog';

function makeInstance(overrides: Partial<ConnectorInstanceRowDTO> = {}): ConnectorInstanceRowDTO {
  return {
    connectorInstanceId: 'ci-1',
    organizationId: 'org-1',
    connectorId: 'conn-slack',
    connectorVendor: 'slack',
    connectorDisplayName: 'Slack',
    connectorIcon: null,
    connectorStatus: ConnectorStatusENUM.GA,
    connectorAllowedAuthTypes: ['BOT_TOKEN' as ConnectorInstanceRowDTO['connectorAllowedAuthTypes'][0]],
    name: 'Production Slack',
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

function renderDialog(props: Partial<React.ComponentProps<typeof ConnectorDeleteConfirmDialog>> = {}) {
  const baseProps: React.ComponentProps<typeof ConnectorDeleteConfirmDialog> = {
    open: true,
    instance: makeInstance(),
    usage: props.usage ?? undefined,
    onOpenChange: vi.fn(),
    onDelete: vi.fn(),
    onDisable: vi.fn(),
    isDeleting: false,
    isDisabling: false,
    ...props,
  };
  return render(<ConnectorDeleteConfirmDialog {...baseProps} />);
}

describe('ConnectorDeleteConfirmDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('when the instance is not in use (usage = 0)', () => {
    it('renders a normal Delete primary button', () => {
      renderDialog({ usage: { connectorInstanceId: 'ci-1', flowCount: 0, flows: [] } });
      expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /disable instead/i })).not.toBeInTheDocument();
    });

    it('calls onDelete when the Delete button is clicked', () => {
      const onDelete = vi.fn();
      renderDialog({
        usage: { connectorInstanceId: 'ci-1', flowCount: 0, flows: [] },
        onDelete,
      });
      fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
      expect(onDelete).toHaveBeenCalledWith('ci-1');
    });
  });

  describe('when the instance is in use (usage > 0)', () => {
    const inUse: ConnectorInstanceUsageDTO = {
      connectorInstanceId: 'ci-1',
      flowCount: 2,
      flows: [
        { flowId: 'f1', flowName: 'Daily exports', vertexNames: ['Upload'] },
        { flowId: 'f2', flowName: 'Backup', vertexNames: ['List snapshots'] },
      ],
    };

    it('shows an "in use" warning with the flow count', () => {
      renderDialog({ usage: inUse });
      // The phrase appears in both the description AND the banner — both copies
      // are intentional. Assert presence via getAllByText.
      expect(screen.getAllByText(/in use by 2 flows/i).length).toBeGreaterThanOrEqual(1);
    });

    it('lists each flow that references the instance', () => {
      renderDialog({ usage: inUse });
      expect(screen.getByText('Daily exports')).toBeInTheDocument();
      expect(screen.getByText('Backup')).toBeInTheDocument();
    });

    it('renders "Disable instead" as the primary action instead of Delete', () => {
      renderDialog({ usage: inUse });
      expect(screen.getByRole('button', { name: /disable instead/i })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument();
    });

    it('calls onDisable when "Disable instead" is clicked', () => {
      const onDisable = vi.fn();
      renderDialog({ usage: inUse, onDisable });
      fireEvent.click(screen.getByRole('button', { name: /disable instead/i }));
      expect(onDisable).toHaveBeenCalledWith('ci-1');
    });

    it('does not call onDelete when the in-use dialog is shown', () => {
      const onDelete = vi.fn();
      renderDialog({ usage: inUse, onDelete });
      // No Delete button to click — assertion that nothing destructive happens by accident.
      expect(onDelete).not.toHaveBeenCalled();
    });
  });

  it('Cancel button calls onOpenChange(false)', () => {
    const onOpenChange = vi.fn();
    renderDialog({ onOpenChange });
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
