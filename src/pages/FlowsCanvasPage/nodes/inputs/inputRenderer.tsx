import type { ReactNode } from 'react';
import type { InputDefinitionDTO, DropdownInputDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { StringInput } from './StringInput';
import { MultilineStringInput } from './MultilineStringInput';
import { BooleanInput } from './BooleanInput';
import { IntegerInput } from './IntegerInput';
import { DropdownInput } from './DropdownInput';
import { MultiselectInput } from './MultiselectInput';
import { TabInput } from './TabInput';
import { DataInput } from './DataInput';
import { SecretInput } from './SecretInput';
import { SecretFileInput } from './SecretFileInput';
import { DataMapperConfigInput } from './DataMapperConfigInput';

export function renderInput(
  input: InputDefinitionDTO,
  value: unknown,
  onChange: (v: unknown) => void,
  organizationId: string,
  ctx?: { nodeData: Record<string, unknown>; componentName: string },
): ReactNode {
  switch (input.type) {
    case InputTypeENUM.STRING:
      return <StringInput value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.MULTILINE_STRING:
      return <MultilineStringInput value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.BOOLEAN:
      return <BooleanInput value={value} onChange={onChange as (v: boolean) => void} />;
    case InputTypeENUM.INTEGER:
      return <IntegerInput value={value} onChange={onChange as (v: number | undefined) => void} />;
    case InputTypeENUM.DROPDOWN: {
      const dropDef = input as DropdownInputDTO;
      return (
        <DropdownInput
          def={dropDef}
          value={typeof value === 'string' ? value : (dropDef.value ?? '')}
          onChange={(v) => onChange(v)}
          nodeData={ctx?.nodeData ?? {}}
          orgId={organizationId}
          componentName={ctx?.componentName ?? ''}
        />
      );
    }
    case InputTypeENUM.MULTISELECT:
      return <MultiselectInput options={input.options} value={value} onChange={onChange as (v: string[]) => void} />;
    case InputTypeENUM.TAB:
      return <TabInput options={input.options} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.DATA:
      return <DataInput value={value} onChange={onChange} />;
    case InputTypeENUM.DATA_MAPPER_CONFIG:
      return (
        <DataMapperConfigInput
          value={value as DataMapperConfigDTO | undefined}
          onChange={onChange as (v: DataMapperConfigDTO) => void}
        />
      );
    case InputTypeENUM.SECRET:
      return <SecretInput organizationId={organizationId} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.SECRET_FILE:
      return <SecretFileInput organizationId={organizationId} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.HANDLE:
      return null;
    default:
      // TABLE and any future types not yet handled → no form element
      return null;
  }
}
