import { describe, it, expect } from 'vitest';
import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import { deriveLlmTierBadge } from './tierBadge';

describe('deriveLlmTierBadge', () => {
  it('returns undefined for non-llm components', () => {
    expect(deriveLlmTierBadge('http_request', { modelSource: ModelSourceENUM.KF_TIER })).toBeUndefined();
  });

  it('returns undefined when the manifest name is unknown/absent', () => {
    expect(deriveLlmTierBadge(undefined, {})).toBeUndefined();
  });

  it('returns undefined for BYO llm vertices', () => {
    expect(deriveLlmTierBadge('llm', { modelSource: ModelSourceENUM.BYO })).toBeUndefined();
  });

  it('defaults an unconfigured llm vertex to KF_TIER/FOCUS (mirrors LlmModelSourceConfigPanel defaults)', () => {
    expect(deriveLlmTierBadge('llm', {})).toEqual({ tier: TierKeyENUM.FOCUS, versionPin: undefined });
  });

  it('reads the explicit tier and omits versionPin when unset', () => {
    expect(deriveLlmTierBadge('llm', { modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.DEEP })).toEqual({
      tier: TierKeyENUM.DEEP,
      versionPin: undefined,
    });
  });

  it('reads a pinned version', () => {
    expect(
      deriveLlmTierBadge('llm', { modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.SWIFT, versionPin: '2' }),
    ).toEqual({ tier: TierKeyENUM.SWIFT, versionPin: '2' });
  });

  it('treats an empty-string versionPin as unpinned', () => {
    expect(
      deriveLlmTierBadge('llm', { modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' }),
    ).toEqual({ tier: TierKeyENUM.FOCUS, versionPin: undefined });
  });
});
