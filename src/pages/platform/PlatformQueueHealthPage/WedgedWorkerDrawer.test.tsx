import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { WedgedWorkerDrawer } from './WedgedWorkerDrawer';

setupI18nForTests();

describe('WedgedWorkerDrawer a11y (W9)', () => {
  it('renders with role="dialog" and aria-modal="true" when open', () => {
    render(
      <WedgedWorkerDrawer
        open={true}
        wedged={[]}
        onClose={vi.fn()}
      />,
    );
    const aside = screen.getByRole('dialog');
    expect(aside).toBeInTheDocument();
    expect(aside).toHaveAttribute('aria-modal', 'true');
  });

  it('has aria-labelledby pointing to the drawer title', () => {
    render(
      <WedgedWorkerDrawer
        open={true}
        wedged={[]}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog');
    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBe('wedged-drawer-title');
    // The title element with that id should exist
    expect(document.getElementById('wedged-drawer-title')).toBeInTheDocument();
  });

  it('has a close button with localized aria-label', () => {
    render(
      <WedgedWorkerDrawer
        open={true}
        wedged={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Close wedged workers panel' })).toBeInTheDocument();
  });

  it('does not render when open=false', () => {
    render(
      <WedgedWorkerDrawer
        open={false}
        wedged={[]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('has tabIndex=-1 on the drawer container for programmatic focus', () => {
    render(
      <WedgedWorkerDrawer
        open={true}
        wedged={[]}
        onClose={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('tabindex', '-1');
  });
});
