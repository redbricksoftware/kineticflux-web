interface SectionLike {
  profiles: ReadonlyArray<{ fields?: Record<string, string> }>;
  authFields: ReadonlyArray<{ fieldKey: string }>;
}

/**
 * Returns true if any section either has zero profiles, or has a profile
 * with at least one authField that's missing or empty. Drives the smart
 * default for the auth panel toggle — if there's work to do, open the
 * panel; otherwise leave it collapsed.
 */
export function hasUnconfiguredAuth(sections: ReadonlyArray<SectionLike>): boolean {
  for (const section of sections) {
    if (section.profiles.length === 0) return true;
    for (const profile of section.profiles) {
      for (const field of section.authFields) {
        const value = profile.fields?.[field.fieldKey];
        if (value === undefined || value === '') return true;
      }
    }
  }
  return false;
}
