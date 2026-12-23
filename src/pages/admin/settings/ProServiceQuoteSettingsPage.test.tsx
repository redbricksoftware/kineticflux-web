import { expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ProServiceQuoteSettingsPage } from './ProServiceQuoteSettingsPage';

// svc leaves out what is undefined, so that quotes went on to the old address (web-034-12).
it('clears the values that are emptied, and leaves the secret alone', async () => {
  let settings: Record<string, unknown> = {
    defaultRateLowPerHour: '100.00', defaultRateHighPerHour: '200.00', webhookUrl: 'https://old.example.com', hasWebhookSecret: true, updatedAt: '2026-12-01T00:00:00Z',
  };
  let sent: Record<string, unknown> | undefined;
  server.use(
    http.get('*/admin/pro-service-quotes/settings', () => HttpResponse.json(settings)),
    http.get('*/admin/pro-service-quotes/component-minutes', () => HttpResponse.json({ items: [], nextCursor: null })),
    http.put('*/admin/pro-service-quotes/settings', async ({ request }) => {
      sent = (await request.json()) as Record<string, unknown>;
      settings = { ...settings, ...sent };
      return HttpResponse.json(settings);
    }),
  );
  renderWithProviders(<ProServiceQuoteSettingsPage />);

  const url = await screen.findByDisplayValue('https://old.example.com');
  fireEvent.change(url, { target: { value: '' } });
  fireEvent.change(screen.getByDisplayValue('100.00'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));

  await waitFor(() => expect(sent).toEqual({ defaultRateLowPerHour: null, defaultRateHighPerHour: '200.00', webhookUrl: null }));
  await waitFor(() => expect(screen.getByRole('button', { name: /^save/i })).toBeEnabled());
  expect(url).toHaveValue('');
});
