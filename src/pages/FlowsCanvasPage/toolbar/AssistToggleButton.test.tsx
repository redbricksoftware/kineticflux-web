import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssistToggleButton } from './AssistToggleButton';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAlertStore } from '@/stores/alertStore';

vi.mock('@/hooks/useAssistAvailability', () => ({
  useAssistAvailability: vi.fn(),
}));

vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn().mockReturnValue('org-1'),
}));

import { useAssistAvailability } from '@/hooks/useAssistAvailability';

const mockAvailability = vi.mocked(useAssistAvailability);

function resetAssistantStore() {
  useAssistantStore.setState({ layoutMode: 'closed' });
}

function resetAlertStore() {
  useAlertStore.setState({ alerts: [] });
}

describe('AssistToggleButton', () => {
  beforeEach(() => {
    resetAssistantStore();
    resetAlertStore();
  });

  it('renders disabled-with-tooltip when assistMode is DISABLED', () => {
    mockAvailability.mockReturnValue({ available: false, reason: 'disabled' });
    render(<AssistToggleButton />);
    const btn = screen.getByTestId('assist-toggle-button');
    expect(btn).toHaveAttribute(
      'title',
      'Assist is disabled for your organization. Contact your admin to enable it.',
    );
    expect(btn.className).toContain('opacity-50');
    expect(btn.className).toContain('cursor-not-allowed');
  });

  it('renders disabled-with-tooltip when platform_not_configured', () => {
    mockAvailability.mockReturnValue({ available: false, reason: 'platform_not_configured' });
    render(<AssistToggleButton />);
    const btn = screen.getByTestId('assist-toggle-button');
    expect(btn).toHaveAttribute('title', expect.stringContaining("hasn't been configured"));
    expect(btn.className).toContain('opacity-50');
  });

  it('renders disabled-with-tooltip when org_not_configured', () => {
    mockAvailability.mockReturnValue({ available: false, reason: 'org_not_configured' });
    render(<AssistToggleButton />);
    const btn = screen.getByTestId('assist-toggle-button');
    expect(btn).toHaveAttribute('title', expect.stringContaining('no API key'));
    expect(btn.className).toContain('opacity-50');
  });

  it('renders enabled (no cursor-not-allowed) when available', () => {
    mockAvailability.mockReturnValue({ available: true, reason: null });
    render(<AssistToggleButton />);
    const btn = screen.getByTestId('assist-toggle-button');
    expect(btn).toHaveAttribute('title', 'Toggle Assist');
    // NOTE: PillQuietButton's base skin always carries the Tailwind
    // `disabled:opacity-50` variant class (inert unless the button is
    // actually disabled), so a plain "opacity-50" substring check is no
    // longer a reliable available/unavailable signal — assert on the
    // unavailable-only `cursor-not-allowed` class instead.
    expect(btn.className).not.toContain('cursor-not-allowed');
  });

  it('pushes an alert instead of opening the panel when unavailable', async () => {
    mockAvailability.mockReturnValue({ available: false, reason: 'disabled' });
    render(<AssistToggleButton />);
    await userEvent.click(screen.getByTestId('assist-toggle-button'));
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    const alert = alerts[0];
    expect(alert).toBeDefined();
    expect(alert?.variant).toBe('info');
    expect(alert?.title).toContain('disabled');
    // Panel should remain closed
    expect(useAssistantStore.getState().layoutMode).toBe('closed');
  });

  it('opens the panel when available and closed', async () => {
    mockAvailability.mockReturnValue({ available: true, reason: null });
    render(<AssistToggleButton />);
    await userEvent.click(screen.getByTestId('assist-toggle-button'));
    expect(useAssistantStore.getState().layoutMode).not.toBe('closed');
  });

  it('closes the panel when available and open', async () => {
    mockAvailability.mockReturnValue({ available: true, reason: null });
    useAssistantStore.setState({ layoutMode: 'panel' });
    render(<AssistToggleButton />);
    await userEvent.click(screen.getByTestId('assist-toggle-button'));
    expect(useAssistantStore.getState().layoutMode).toBe('closed');
  });
});
