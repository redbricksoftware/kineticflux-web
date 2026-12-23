interface Texts {
  displayName?: string;
  description?: string;
  info?: string;
}
type Manifest = Texts & { vendor?: string; inputs?: readonly Texts[]; outputs?: readonly Texts[] };
export function textsOf(manifests: readonly Manifest[]): string[];
export function variantKeysOf(variants: Readonly<Record<string, readonly string[]>>, manifests: readonly Manifest[]): string[];
export function readManifests(source: string): readonly Manifest[];
