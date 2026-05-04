import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Palette } from './Palette';

const fixture = [{
  componentId: 'adp.adp_auth', vendor: 'adp', name: 'adp_auth',
  displayName: 'ADP Auth', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION,
  version: 1, inputs: [], outputs: [],
}];

vi.mock('@/api/components', () => ({ getComponents: vi.fn(async () => fixture) }));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: { userPermissions: { organizationId: string | null }[] }) => T) =>
    sel({ userPermissions: [{ organizationId: 'org-1' }] }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('Palette', () => {
  it('rail visible, drawer hidden by default', () => {
    render(<Palette />, { wrapper });
    expect(screen.getByRole('button', { name: /add component/i })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/search/i)).not.toBeInTheDocument();
  });

  it('toggles drawer open and closed on rail + click', async () => {
    render(<Palette />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    expect(await screen.findByPlaceholderText(/search/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    expect(screen.queryByPlaceholderText(/search/i)).not.toBeInTheDocument();
  });
});
