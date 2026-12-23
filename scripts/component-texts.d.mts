interface Texts {
  displayName?: string;
  description?: string;
  info?: string;
}
export function textsOf(manifests: readonly (Texts & { inputs?: readonly Texts[]; outputs?: readonly Texts[] })[]): string[];
export function readManifests(source: string): Parameters<typeof textsOf>[0];
