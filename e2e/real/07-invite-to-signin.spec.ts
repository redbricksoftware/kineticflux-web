import { test, expect } from '@playwright/test';
import {
  clearMailpit,
  loadState,
  loginInBrowser,
  testPassword,
  waitForMailMatching,
} from './helpers';

test('organization invitation email leads to account creation, session persistence, and clean sign-out', async ({ page, browser }) => {
  const state = loadState();
  const inviteeEmail = `invitee-${Date.now()}@e2e.invalid`;

  await clearMailpit();
  await loginInBrowser(page, state.users.orgAOwner.email);

  await page.goto(`/organizations/${state.orgA.id}/settings/members`);
  await page.getByRole('button', { name: /invite member/i }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/email/i).fill(inviteeEmail);
  await dialog.getByRole('button', { name: /send invitation|invite/i }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(inviteeEmail)).toBeVisible();

  const mail = await waitForMailMatching(inviteeEmail);
  const linkMatch = /\/invite#token=([A-Za-z0-9._-]+)/.exec(`${mail.text}\n${mail.html}`);
  expect(linkMatch, 'invitation email must contain /invite#token=...').toBeTruthy();

  const inviteeContext = await browser.newContext();
  const inviteePage = await inviteeContext.newPage();
  try {
    await inviteePage.goto(`/invite#token=${linkMatch![1]}`);
    await expect(inviteePage.getByText(`You have been invited to join ${state.orgA.name}.`)).toBeVisible();
    await inviteePage.getByLabel(/full name/i).fill('New Invited Member');
    await inviteePage.getByLabel(/^new password$/i).fill(testPassword());
    await inviteePage.getByLabel(/confirm new password/i).fill(testPassword());
    await inviteePage.getByRole('button', { name: /create account and accept/i }).click();

    await expect(inviteePage).not.toHaveURL(/\/invite/, { timeout: 15_000 });
    await inviteePage.reload();
    await expect(inviteePage).not.toHaveURL(/\/login/);

    await inviteePage.getByRole('button', { name: /user menu/i }).click();
    await inviteePage.getByRole('menuitem', { name: /log out|sign out/i }).click();
    await expect(inviteePage).toHaveURL(/\/login/);

    await inviteePage.goto('/home');
    await expect(inviteePage).toHaveURL(/\/login/);
  } finally {
    await inviteeContext.close();
  }
});
