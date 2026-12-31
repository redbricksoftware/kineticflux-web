import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/ui';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { TargetSchemaEditor } from './TargetSchemaEditor';
import { SampleJson } from './SampleJson';

interface Props {
  target: SchemaConfigDTO;
  computedOutput: unknown;
  onSchemaChange: (next: SchemaTreeDTO, moved?: { from: string; to: string | null }) => void;
  /** R3 finding #19: keyboard mapping callbacks. */
  onPipKeyboardActivate?: (path: string) => void;
  hasPickedSource?: boolean;
  onAddForPicked?: () => void;
  mappingByTargetPath?: ReadonlyMap<string, string>;
  onRemoveMapping?: (mappingId: string) => void;
}

export function TargetPane({ target, computedOutput, onSchemaChange, onPipKeyboardActivate, hasPickedSource, onAddForPicked, mappingByTargetPath, onRemoveMapping }: Props) {
  const { t } = useTranslation('canvas');
  const [selectedTab, setSelectedTab] = useState(0);
  const fieldCount = target.inferred.kind === 'object' ? Object.keys(target.inferred.fields).length : 0;
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <Tabs selectedIndex={selectedTab} onChange={setSelectedTab}>
        <div className="flex items-center px-2 py-1.5 bg-card-bg border-b border-border">
          <TabList className="flex gap-1">
            <Tab>{t('dataMapper.target.schema')}</Tab>
            <Tab>{t('dataMapper.target.output')}</Tab>
          </TabList>
        </div>
        <div className="text-[10px] text-muted-fg px-2.5 py-1 bg-muted border-b border-border">
          {t('dataMapper.source.fieldCount', { count: fieldCount })} · {t('dataMapper.target.userDefined')}
        </div>
        <TabPanels className="flex-1 overflow-auto mt-0">
          <TabPanel className="flex-1 overflow-auto">
            <TargetSchemaEditor
              schema={target.inferred}
              onChange={onSchemaChange}
              onPipKeyboardActivate={onPipKeyboardActivate}
              hasPickedSource={hasPickedSource}
              onAddForPicked={onAddForPicked}
              mappingByTargetPath={mappingByTargetPath}
              onRemoveMapping={onRemoveMapping}
            />
          </TabPanel>
          <TabPanel className="flex-1 overflow-auto">
            <SampleJson data={computedOutput} side="target" />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}
