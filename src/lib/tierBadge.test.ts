import { describe, it, expect } from 'vitest';
import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import { deriveLlmTierBadge, withModelSource } from './tierBadge';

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

  it.each([{}, { componentVersion: 3 }, { componentVersion: 8 }])('an older step that says nothing (%j) is on the tier that was the default', (data) => {
    expect(deriveLlmTierBadge('llm', data)).toEqual({ tier: TierKeyENUM.FOCUS, versionPin: undefined });
  });

  it('a new step that says nothing has no badge: it uses a provider of the organization', () => {
    expect(deriveLlmTierBadge('llm', { componentVersion: 9 })).toBeUndefined();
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

describe('withModelSource', () => {
  it.each([
    [{ componentVersion: 8 }, ModelSourceENUM.KF_TIER],
    [{}, ModelSourceENUM.KF_TIER],
    [{ componentVersion: 9 }, ModelSourceENUM.BYO],
  ])('says what an llm step with %j uses: %s', (data, modelSource) => {
    expect(withModelSource('llm', data)).toEqual({ ...data, modelSource });
  });

  it('leaves alone what says it already, and any other step', () => {
    const said = { modelSource: ModelSourceENUM.BYO };
    const other = {};
    expect(withModelSource('llm', said)).toBe(said);
    expect(withModelSource('rag', other)).toBe(other);
  });
});
