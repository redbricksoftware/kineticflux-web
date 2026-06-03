import { describe, it, expect } from 'vitest';
import { resolveIcon } from './resolveIcon';

describe('resolveIcon', () => {
  it('resolves a real Lucide icon by name', () => {
    expect(resolveIcon('Bot')).not.toBeNull();
  });

  it('returns null for a falsy name', () => {
    expect(resolveIcon(null)).toBeNull();
    expect(resolveIcon(undefined)).toBeNull();
    expect(resolveIcon('')).toBeNull();
  });

  it('returns null for an unknown icon name', () => {
    expect(resolveIcon('NotARealIconName')).toBeNull();
  });

  // SECURITY (NIT, R15): icon names can be server-/attacker-controlled (manifest
  // metadata, template cards). The old `typeof` check passed for inherited
  // Object.prototype members — `constructor` (a function) and `__proto__`
  // (an object) returned junk instead of null. Reject anything that isn't an
  // OWN enumerable property of the icon module.
  it('rejects inherited prototype members', () => {
    expect(resolveIcon('__proto__')).toBeNull();
    expect(resolveIcon('constructor')).toBeNull();
    expect(resolveIcon('prototype')).toBeNull();
    expect(resolveIcon('hasOwnProperty')).toBeNull();
    expect(resolveIcon('toString')).toBeNull();
  });
});
