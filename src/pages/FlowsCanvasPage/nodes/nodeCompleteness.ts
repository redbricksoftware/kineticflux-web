import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { isInputActive } from '../canvasHelpers';

export interface MissingInput {
  name: string;
  displayName: string;
}

/**
 * Returns the manifest inputs that are required, non-HANDLE, non-SECRET,
 * non-SECRET_FILE, active (per activeWhen), and whose value in `data` is
 * undefined or the empty string. Mirrors the server-side
 * validateInputCompleteness rule for MISSING_REQUIRED_INPUT so the
 * client-side amber badge agrees with the 422 that publish would return.
 */
export function computeMissingRequiredInputs(
  manifest: ComponentManifestDTO,
  data: Record<string, unknown>,
): MissingInput[] {
  const out: MissingInput[] = [];
  for (const input of manifest.inputs) {
    if (!('required' in input) || input.required !== true) continue;
    if (input.type === InputTypeENUM.HANDLE) continue;
    if (input.type === InputTypeENUM.SECRET || input.type === InputTypeENUM.SECRET_FILE) continue;
    if (!isInputActive(input, data)) continue;
    const value = data[input.name];
    if (value === undefined || value === '') {
      out.push({ name: input.name, displayName: input.displayName ?? input.name });
    }
  }
  return out;
}
