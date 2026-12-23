import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { PendingConsentNoticeDTO } from '@kineticflux/shared-dto/consent/consentNotice.dto';
import { ConsentFeatureKeyENUM } from '@kineticflux/shared-dto/enums/consent.enum';

vi.mock('@/api/consent/usePendingConsents', () => ({
  usePendingConsents: vi.fn(),
}));
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: vi.fn(),
}));

import { usePendingConsents } from '@/api/consent/usePendingConsents';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useConsentGate } from './useConsentGate';

const mockPending = vi.mocked(usePendingConsents);
const mockOrgId = vi.mocked(useActiveOrgId);

function makeNotice(overrides: Partial<PendingConsentNoticeDTO> = {}): PendingConsentNoticeDTO {
  return {
    noticeId: 'n1',
    key: 'community-templates-disclaimer',
    title: 'Community Templates',
    body: 'body',
    version: 1,
    gateType: 'FEATURE',
    featureKey: ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES,
    minAckRole: null,
    ackMode: 'PER_USER',
    frequency: 'ONCE',
    canSign: true,
    satisfied: false,
    ...overrides,
  } as unknown as PendingConsentNoticeDTO;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockOrgId.mockReturnValue('org-1');
});

describe('useConsentGate', () => {
  it('fails closed while the pending-consents query is loading', () => {
    mockPending.mockReturnValue({ data: undefined, isLoading: true } as never);

    const { result } = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));

    expect(result.current.loading).toBe(true);
    expect(result.current.blocked).toBe(true);
    expect(result.current.notice).toBeNull();
    expect(result.current.orgId).toBe('org-1');
  });

  // WEB-BUG-022: the hook's own doc-comment claims "fail-closed" but only
  // handled isLoading — a fetch error left blocked:false, silently rendering
  // the gated surface.
  it('fails closed on a pending-consents fetch error', () => {
    mockPending.mockReturnValue({ data: undefined, isLoading: false, isError: true } as never);

    const { result } = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));

    expect(result.current.loading).toBe(false);
    expect(result.current.blocked).toBe(true);
    expect(result.current.notice).toBeNull();
    expect(result.current.orgId).toBe('org-1');
  });

  it('is not blocked when no pending notice matches the feature key', () => {
    mockPending.mockReturnValue({ data: [], isLoading: false } as never);

    const { result } = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));

    expect(result.current.loading).toBe(false);
    expect(result.current.blocked).toBe(false);
    expect(result.current.notice).toBeNull();
  });

  it('selects the notice matching the given feature key out of several pending', () => {
    const mine = makeNotice({ featureKey: ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES });
    const other = makeNotice({ noticeId: 'n2', featureKey: ConsentFeatureKeyENUM.COMMUNITY_FORUM });
    mockPending.mockReturnValue({ data: [other, mine], isLoading: false } as never);

    const { result } = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));

    expect(result.current.notice).toEqual(mine);
  });

  it('blocks on a matching ONCE notice until markAcknowledged is called', () => {
    const notice = makeNotice({ frequency: 'ONCE' as never });
    mockPending.mockReturnValue({ data: [notice], isLoading: false } as never);

    const { result } = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));

    expect(result.current.blocked).toBe(true);
    expect(result.current.notice).toEqual(notice);

    act(() => result.current.markAcknowledged(notice));

    expect(result.current.blocked).toBe(false);
    expect(result.current.notice).toBeNull();
  });

  it('blocks on a matching EVERY_TIME notice even when satisfied is true, until acked this mount', () => {
    const notice = makeNotice({ frequency: 'EVERY_TIME' as never, satisfied: true });
    mockPending.mockReturnValue({ data: [notice], isLoading: false } as never);

    const { result } = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));

    expect(result.current.blocked).toBe(true);

    act(() => result.current.markAcknowledged(notice));

    expect(result.current.blocked).toBe(false);
  });

  it('re-blocks an EVERY_TIME notice on a fresh mount even after a prior ack', () => {
    const notice = makeNotice({ frequency: 'EVERY_TIME' as never, satisfied: true });
    mockPending.mockReturnValue({ data: [notice], isLoading: false } as never);

    const first = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));
    act(() => first.result.current.markAcknowledged(notice));
    expect(first.result.current.blocked).toBe(false);
    first.unmount();

    const second = renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES));
    expect(second.result.current.blocked).toBe(true);
  });

  describe('two notices for the same feature (web-013-04)', () => {
    const gateFor = (...notices: PendingConsentNoticeDTO[]) => {
      mockPending.mockReturnValue({ data: notices, isLoading: false } as never);
      return renderHook(() => useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES)).result;
    };

    it('stays shut until both are acknowledged, one after the other', () => {
      const [a, b] = [makeNotice(), makeNotice({ noticeId: 'n2' })];
      const gate = gateFor(a, b);

      expect(gate.current.notice).toEqual(a);
      act(() => gate.current.markAcknowledged(a));
      expect(gate.current).toMatchObject({ blocked: true, notice: b });
      act(() => gate.current.markAcknowledged(b));
      expect(gate.current).toMatchObject({ blocked: false, notice: null });
    });

    it('offers the one that svc still refuses for before one that is only shown again', () => {
      const again = makeNotice({ frequency: 'EVERY_TIME' as never, satisfied: true });
      const missing = makeNotice({ noticeId: 'n2' });

      expect(gateFor(again, missing).current.notice).toEqual(missing);
    });

    it('asks again for a new version', () => {
      const old = makeNotice();
      const gate = gateFor(old, makeNotice({ version: 2 }));

      act(() => gate.current.markAcknowledged(old));

      expect(gate.current.notice).toMatchObject({ version: 2 });
    });
  });
});
