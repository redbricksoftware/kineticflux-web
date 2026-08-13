/**
 * The gallery is a dev-only QA surface and is excluded from coverage
 * (vitest.config.ts). This file pins the one piece of real behaviour on the
 * page — the Reset button, which was a no-op until it was wired to
 * react-hook-form's reset().
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ComponentGalleryPage } from './ComponentGalleryPage';

function renderGallery() {
  return render(
    <MemoryRouter>
      <ComponentGalleryPage />
    </MemoryRouter>,
  );
}

describe('ComponentGalleryPage', () => {
  it('restores every form field to its default value when Reset is clicked', async () => {
    const user = userEvent.setup();
    renderGallery();

    const required = screen.getByLabelText('Required text field');
    const optional = screen.getByLabelText('Optional text field (pre-filled)');
    const enableFeature = screen.getByRole('switch', { name: 'Enable feature (switch)' });
    const agreeTerms = screen.getByRole('checkbox', { name: 'Agree to terms (checkbox)' });

    await user.type(required, 'typed value');
    await user.clear(optional);
    await user.type(optional, 'edited value');
    await user.click(enableFeature);
    await user.click(agreeTerms);

    expect(required).toHaveValue('typed value');
    expect(optional).toHaveValue('edited value');
    expect(enableFeature).toHaveAttribute('aria-checked', 'true');
    expect(agreeTerms).toHaveAttribute('aria-checked', 'true');

    await user.click(screen.getByRole('button', { name: 'Reset' }));

    expect(required).toHaveValue('');
    expect(optional).toHaveValue('Pre-filled value');
    expect(enableFeature).toHaveAttribute('aria-checked', 'false');
    expect(agreeTerms).toHaveAttribute('aria-checked', 'false');
  });

  it('clears a validation error raised by a previous submit', async () => {
    const user = userEvent.setup();
    renderGallery();

    await user.click(screen.getByRole('button', { name: 'Validate' }));
    expect(await screen.findByText('This field is required')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.queryByText('This field is required')).not.toBeInTheDocument();
  });
});
