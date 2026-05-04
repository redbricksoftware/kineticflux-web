import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAssistAvailability } from './useAssistAvailability';

vi.mock('@/api/assistConfig', () => ({ useOrgAssistConfig: vi.fn() }));

import * as assistConfigApi from '@/api/assistConfig';
const useOrgAssistConfigMock = vi.mocked(assistConfigApi.useOrgAssistConfig);

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe('useAssistAvailability', () => {
  it('returns available=true when status OK', () => {
    useOrgAssistConfigMock.mockReturnValue({
      data: { mode: 'ORG_KEY', hasApiKey: true },
    } as ReturnType<typeof assistConfigApi.useOrgAssistConfig>);

    const { result } = renderHook(() => useAssistAvailability('org-1'), { wrapper: wrap() });
    expect(result.current).toEqual({ available: true, reason: null });
  });

  it('returns disabled when mode=DISABLED', () => {
    useOrgAssistConfigMock.mockReturnValue({
      data: { mode: 'DISABLED', hasApiKey: false },
    } as ReturnType<typeof assistConfigApi.useOrgAssistConfig>);

    const { result } = renderHook(() => useAssistAvailability('org-1'), { wrapper: wrap() });
    expect(result.current).toEqual({ available: false, reason: 'disabled' });
  });

  it('returns org_not_configured when ORG_KEY without key', () => {
    useOrgAssistConfigMock.mockReturnValue({
      data: { mode: 'ORG_KEY', hasApiKey: false },
    } as ReturnType<typeof assistConfigApi.useOrgAssistConfig>);

    const { result } = renderHook(() => useAssistAvailability('org-1'), { wrapper: wrap() });
    expect(result.current).toEqual({ available: false, reason: 'org_not_configured' });
  });

  it('returns available=true for PLATFORM_KEY (server determines availability at click-time via 503)', () => {
    // PLATFORM_KEY availability is determined server-side — `hasApiKey` is null
    // for org-side because we don't echo platform state. The hook treats
    // PLATFORM_KEY as available; the canvas only learns of "platform_not_configured"
    // when the runtime call returns 503.
    useOrgAssistConfigMock.mockReturnValue({
      data: { mode: 'PLATFORM_KEY', hasApiKey: false },
    } as ReturnType<typeof assistConfigApi.useOrgAssistConfig>);

    const { result } = renderHook(() => useAssistAvailability('org-1'), { wrapper: wrap() });
    expect(result.current).toEqual({ available: true, reason: null });
  });
});
