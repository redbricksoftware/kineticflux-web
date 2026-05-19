import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';
import { TargetSchemaEditor } from './TargetSchemaEditor';
import { SampleJson } from './SampleJson';

interface Props {
  target: SchemaConfigDTO;
  computedOutput: unknown;
  onSchemaChange: (next: SchemaTreeDTO) => void;
}

export function TargetPane({ target, computedOutput, onSchemaChange }: Props) {
  const { t } = useTranslation('canvas');
  const fieldCount = target.inferred.kind === 'object' ? Object.keys(target.inferred.fields).length : 0;
  return (
    <Tabs.Root defaultValue="schema" className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center px-2 py-1.5 bg-card-bg border-b border-border">
        <Tabs.List className="flex gap-1">
          <Tabs.Trigger
            value="schema"
            className="text-[10px] px-2 py-1 rounded data-[state=active]:bg-fg data-[state=active]:text-bg text-muted-fg"
          >{t('dataMapper.target.schema')}</Tabs.Trigger>
          <Tabs.Trigger
            value="output"
            className="text-[10px] px-2 py-1 rounded data-[state=active]:bg-fg data-[state=active]:text-bg text-muted-fg"
          >{t('dataMapper.target.output')}</Tabs.Trigger>
        </Tabs.List>
      </div>
      <div className="text-[10px] text-muted-fg px-2.5 py-1 bg-muted border-b border-border">
        {t('dataMapper.source.fieldCount', { count: fieldCount })} · {t('dataMapper.target.userDefined')}
      </div>
      <Tabs.Content value="schema" className="flex-1 overflow-auto">
        <TargetSchemaEditor schema={target.inferred} onChange={onSchemaChange} />
      </Tabs.Content>
      <Tabs.Content value="output" className="flex-1 overflow-auto">
        <SampleJson data={computedOutput} side="target" />
      </Tabs.Content>
    </Tabs.Root>
  );
}
