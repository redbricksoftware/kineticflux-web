import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ConnectWithVendorButton } from './ConnectWithVendorButton';

it('starts one sign-in for two clicks, and another one afterwards', async () => {
  let starts = 0;
  const open = vi.spyOn(window, 'open').mockImplementation(() => ({ closed: false }) as Window);
  server.use(
    http.get('*/connectors/docusign/oauth/status', () => HttpResponse.json({ configured: true })),
    http.post('*/connectors/docusign/oauth/start', () => {
      starts += 1;
      return HttpResponse.json({ authorizeUrl: 'https://account-d.docusign.invalid/oauth/auth' });
    }),
  );
  renderWithProviders(<ConnectWithVendorButton vendor="docusign" orgId="o-1" onConnected={() => {}} />);
  const button = await screen.findByTestId('connect-with-docusign-button');
  act(() => { button.click(); button.click(); });
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(button).toBeEnabled());
  expect(starts).toBe(1);
  act(() => button.click());
  await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
  open.mockRestore();
});
