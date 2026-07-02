import { describe, it, expect } from 'vitest';
import { resolveIcon } from './resolveIcon';

describe('resolveIcon', () => {
  it('resolves a real Lucide icon by PascalCase name', () => {
    expect(resolveIcon('Bot')).not.toBeNull();
  });

  it('resolves a real Lucide icon by already-kebab-case name (component manifest convention)', () => {
    expect(resolveIcon('git-branch')).not.toBeNull();
  });

  it('resolves a real Lucide icon by bare lowercase name (component manifest convention)', () => {
    expect(resolveIcon('table')).not.toBeNull();
  });

  it('resolves a real Lucide icon with a numeric suffix', () => {
    expect(resolveIcon('Plug2')).not.toBeNull();
  });

  it('returns the same component identity across repeated calls for the same name', () => {
    // Guards against a fresh forwardRef wrapper per call, which would make
    // React remount (and re-trigger the dynamic import effect for) the icon
    // on every render of a caller that re-resolves the same name.
    expect(resolveIcon('Bot')).toBe(resolveIcon('Bot'));
    expect(resolveIcon('Bot')).toBe(resolveIcon('bot'));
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
  // metadata, template cards). None of these coincide with a real Lucide
  // icon slug, so the `Set#has` membership check rejects them outright —
  // unlike a bracket/property lookup on an object, a Set never resolves
  // through the prototype chain in the first place.
  it('rejects inherited prototype members', () => {
    expect(resolveIcon('__proto__')).toBeNull();
    expect(resolveIcon('constructor')).toBeNull();
    expect(resolveIcon('prototype')).toBeNull();
    expect(resolveIcon('hasOwnProperty')).toBeNull();
    expect(resolveIcon('toString')).toBeNull();
  });
});
