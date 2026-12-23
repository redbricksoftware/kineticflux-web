import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { isInputActive } from '../canvasHelpers';

export interface MissingInput {
  name: string;
  displayName: string;
}

/**
 * Returns the manifest inputs that are required, non-HANDLE, non-SECRET,
 * non-SECRET_FILE, active (per activeWhen), and whose value in `data` is
 * undefined or the empty string, unless an edge supplies it (`wired`): the run
 * takes the value of the edge. A choice that an edge supplies has no default,
 * as in svc: what it will be is not known (svc-940-01). Mirrors the server-side
 * validateInputCompleteness rule for MISSING_REQUIRED_INPUT so the
 * client-side amber badge agrees with the 422 that publish would return.
 */
export function computeMissingRequiredInputs(
  manifest: ComponentManifestDTO,
  data: Record<string, unknown>,
  wired: { has(name: string): boolean } = new Set<string>(),
): MissingInput[] {
  const out: MissingInput[] = [];
  for (const input of manifest.inputs) {
    if (!('required' in input) || input.required !== true) continue;
    if (input.type === InputTypeENUM.HANDLE) continue;
    if (input.type === InputTypeENUM.SECRET || input.type === InputTypeENUM.SECRET_FILE) continue;
    if (!isInputActive(input, data, manifest.inputs, wired)) continue;
    if (wired.has(input.name)) continue;
    const value = data[input.name];
    if (value === undefined || value === '') {
      out.push({ name: input.name, displayName: input.displayName ?? input.name });
    }
  }
  return out;
}
