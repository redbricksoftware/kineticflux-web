import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Toaster } from '../Toaster';
import { useAlertStore } from '@/stores/alertStore';

describe('<Toaster />', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

  it('renders title anchored bottom-right so it does not cover the sidebar', () => {
    useAlertStore.getState().push({ variant: 'error', title: 'Save failed', ttl: null });
    const { container } = render(<Toaster />);
    expect(screen.getByText('Save failed')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass('bottom-4', 'right-4');
    expect(container.firstChild).not.toHaveClass('left-4');
  });

  it('renders an action button and invokes onClick without dismissing the toast', () => {
    const onClick = vi.fn();
    useAlertStore.getState().push({
      variant: 'error',
      title: 'Save failed',
      ttl: null,
      action: { label: 'Show details', onClick },
    });
    render(<Toaster />);
    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    expect(onClick).toHaveBeenCalledOnce();
    // Toast still visible — action click must not bubble to row-level dismiss.
    expect(useAlertStore.getState().alerts).toHaveLength(1);
  });

  it('clicking the toast body dismisses it', () => {
    useAlertStore.getState().push({ variant: 'error', title: 'Save failed', ttl: null });
    render(<Toaster />);
    fireEvent.click(screen.getByText('Save failed'));
    expect(useAlertStore.getState().alerts).toHaveLength(0);
  });

  // They lie over the page, so its text must not show through (web-910-07).
  it.each(['success', 'error', 'warning', 'info'] as const)('a %s alert is opaque in the dark mode', (variant) => {
    useAlertStore.getState().push({ variant, title: 'Saved', ttl: null });
    render(<Toaster />);
    expect(screen.getByRole('alert').className).toMatch(/dark:bg-[a-z]+-9\d0(?=\s|$)/);
  });
});
