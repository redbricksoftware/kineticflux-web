import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Toaster } from '../Toaster';
import { useAlertStore } from '@/stores/alertStore';

describe('<Toaster />', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
  });

  it('renders title', () => {
    useAlertStore.getState().push({ variant: 'error', title: 'Save failed', ttl: null });
    render(<Toaster />);
    expect(screen.getByText('Save failed')).toBeInTheDocument();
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
});
