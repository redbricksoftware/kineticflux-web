import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import userEvent from '@testing-library/user-event';
import { useAlertStore } from '@/stores/alertStore';
import { OttRevealModal } from './OttRevealModal';

const show = (modal: ReactElement) => render(<RouterProvider router={createMemoryRouter([{ path: '/', element: modal }])} />);

const FAKE_DATA = {
  agentId: 'agent-abc-123',
  registrationToken: 'REG-TOKEN-ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  registrationTokenExpiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  cliCommand: 'npx @kineticflux/runner agent register --agent-id agent-abc-123',
};

describe('OttRevealModal — clipboard copy', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

  it('surfaces a localized error toast when clipboard.writeText rejects (permission denied)', async () => {
    // Simulate clipboard denial
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')),
      },
    });

    show(
      <OttRevealModal
        open
        onClose={vi.fn()}
        data={FAKE_DATA}
      />,
    );

    // There are two CopyBlock buttons — click the first one (Register command).
    const copyButtons = screen.getAllByRole('button', {
      name: /agents\.ott\.copyAriaLabel|copy to clipboard/i,
    });
    expect(copyButtons.length).toBeGreaterThan(0);
    await userEvent.click(copyButtons[0]!);

    // An error alert must have been pushed to the store.
    await waitFor(() => {
      const alerts = useAlertStore.getState().alerts;
      expect(alerts.some((a) => a.variant === 'error')).toBe(true);
    });

    // The button must NOT flip to "Copied" state after a failed write.
    expect(
      screen.queryByRole('button', { name: /agents\.ott\.copied|copied/i }),
    ).not.toBeInTheDocument();
  });

  it('does NOT push an error toast when clipboard.writeText succeeds', async () => {
    Object.assign(navigator, {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    show(
      <OttRevealModal open onClose={vi.fn()} data={FAKE_DATA} />,
    );

    const copyButtons = screen.getAllByRole('button', {
      name: /agents\.ott\.copyAriaLabel|copy to clipboard/i,
    });
    await userEvent.click(copyButtons[0]!);

    // Allow any microtasks to settle then confirm no error alerts.
    await waitFor(() => {
      const alerts = useAlertStore.getState().alerts;
      expect(alerts.filter((a) => a.variant === 'error')).toHaveLength(0);
    });
  });
});
