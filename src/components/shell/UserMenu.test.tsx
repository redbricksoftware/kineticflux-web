import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useThemeStore } from '@/stores/themeStore';
import { UserMenu } from './UserMenu';

describe('UserMenu theme selector on phones', () => {
  const origMatchMedia = window.matchMedia;

  function mockNarrow(narrow: boolean) {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(max-width: 639px)' ? narrow : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }

  beforeEach(() => {
    useThemeStore.setState({ pref: 'light' });
  });

  afterEach(() => {
    window.matchMedia = origMatchMedia;
  });

  it('shows light, dark, and system choices below 640px and updates the theme store', async () => {
    mockNarrow(true);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <UserMenu />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /user menu/i }));
    expect(await screen.findByRole('menuitem', { name: /^light$/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^system$/i })).toBeInTheDocument();
    const darkItem = screen.getByRole('menuitem', { name: /^dark$/i });
    await user.click(darkItem);
    expect(useThemeStore.getState().pref).toBe('dark');
  });

  it('does not duplicate theme choices at 640px and wider', async () => {
    mockNarrow(false);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <UserMenu />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /user menu/i }));
    await screen.findByRole('menuitem', { name: /profile/i });
    expect(screen.queryByRole('menuitem', { name: /^dark$/i })).not.toBeInTheDocument();
  });
});
