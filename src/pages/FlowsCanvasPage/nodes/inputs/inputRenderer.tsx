import type { ReactNode } from 'react';
import { InputTypeENUM, type InputDefinitionDTO } from '@integrationbuilder/shared-dto';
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

export function renderInput(
  input: InputDefinitionDTO,
  value: unknown,
  onChange: (v: unknown) => void,
  organizationId: string,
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
    case InputTypeENUM.DROPDOWN:
      return <DropdownInput options={input.options} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.MULTISELECT:
      return <MultiselectInput options={input.options} value={value} onChange={onChange as (v: string[]) => void} />;
    case InputTypeENUM.TAB:
      return <TabInput options={input.options} value={value} onChange={onChange as (v: string) => void} />;
    case InputTypeENUM.DATA:
      return <DataInput value={value} onChange={onChange} />;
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
