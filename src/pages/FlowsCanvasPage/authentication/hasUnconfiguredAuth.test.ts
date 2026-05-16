import { describe, it, expect } from 'vitest';
import { hasUnconfiguredAuth } from './hasUnconfiguredAuth';

interface FakeSection {
  vendor: string;
  profiles: ReadonlyArray<{ profileId: string; fields?: Record<string, string> }>;
  authFields: ReadonlyArray<{ fieldKey: string; label: string }>;
}

const sec = (fields: Record<string, string>, authFields: string[] = ['token']): FakeSection => ({
  vendor: 'v',
  profiles: [{ profileId: 'p1', fields }],
  authFields: authFields.map((fieldKey) => ({ fieldKey, label: fieldKey })),
});

describe('hasUnconfiguredAuth', () => {
  it('returns false for an empty sections array', () => {
    expect(hasUnconfiguredAuth([])).toBe(false);
  });

  it('returns true when a section has no profiles', () => {
    expect(hasUnconfiguredAuth([{ vendor: 'v', profiles: [], authFields: [{ fieldKey: 'token', label: 'Token' }] }])).toBe(true);
  });

  it('returns true when a profile has a required field with empty value', () => {
    expect(hasUnconfiguredAuth([sec({ token: '' })])).toBe(true);
  });

  it('returns true when a profile is missing a required field entirely', () => {
    expect(hasUnconfiguredAuth([sec({ /* token absent */ })])).toBe(true);
  });

  it('returns false when every profile has every authField filled', () => {
    expect(hasUnconfiguredAuth([sec({ token: 'sec_123' })])).toBe(false);
  });

  it('returns true if ANY section has an unconfigured profile', () => {
    expect(hasUnconfiguredAuth([sec({ token: 'sec_123' }), sec({ token: '' })])).toBe(true);
  });
});
