import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';

/** The settings of the Data Mapper are part of its `config`, which is not an advanced input itself. */
export const isDataMapper = (manifest: ComponentManifestDTO) => manifest.name === 'data-mapper';

/** The inputs behind the Advanced tab, whether they apply at the moment or not. */
export const advancedInputs = (manifest: ComponentManifestDTO) =>
  manifest.inputs.filter((i) => i.type !== InputTypeENUM.HANDLE && 'advanced' in i && i.advanced === true);

export const hasAdvancedSettings = (manifest: ComponentManifestDTO): boolean =>
  isDataMapper(manifest) || advancedInputs(manifest).length > 0;
