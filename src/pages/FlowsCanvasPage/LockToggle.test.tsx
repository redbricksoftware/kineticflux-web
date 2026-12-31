import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import canvasEs from '@/i18n/resources/es/canvas.json';
import { renderWithProviders } from '@/test/renderWithProviders';
import { LockToggle } from './LockToggle';

const id = '3f2a0b5e-7c1d-4e1d-9f2e-2a8b1c4d6e10';
const open = (lockedByName: string | null) =>
  renderWithProviders(
    <LockToggle orgId="o" flowId="f" isLocked lockedByUserId={id} lockedByName={lockedByName} lockedAt={null} currentUserId="me" canEdit canForceUnlock />,
  );

describe('LockToggle: who holds the lock (web-042-09)', () => {
  it('names the person in the tooltip and in the question', async () => {
    open('Ada Lovelace');
    expect(screen.getByTestId('lock-toggle')).toHaveAttribute('title', 'Locked by Ada Lovelace. Click to force-unlock (admin).');
    expect(screen.getByTestId('lock-toggle')).toHaveAttribute('aria-label', 'Locked by Ada Lovelace. Click to force-unlock (admin).');
    await userEvent.click(screen.getByTestId('lock-toggle'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Ada Lovelace is currently editing this flow');
  });

  it('says "another user" in the language of the page, and never the id, when svc has no name', async () => {
    i18n.addResourceBundle('es', 'canvas', canvasEs);
    await i18n.changeLanguage('es');
    try {
      open(null);
      expect(screen.getByTestId('lock-toggle')).toHaveAttribute('title', expect.stringContaining('otro usuario'));
      await userEvent.click(screen.getByTestId('lock-toggle'));
      expect(screen.getByRole('dialog')).toHaveTextContent('Otro usuario');
      expect(document.body).not.toHaveTextContent(id);
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
