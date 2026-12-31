import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/ui';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';
import { BottomSheet } from './BottomSheet';
import { BuiltinTab } from './BuiltinTab';
import type { JsScope } from './jsCompletion';
import { JsTab } from './JsTab';

interface Props {
  open: boolean;
  onClose: () => void;
  mapping: FieldMappingDTO | null;
  initialValue: unknown;
  recordSource: unknown;
  jsScope: JsScope;
  onChangeTransforms: (mappingId: string, transforms: TransformStepDTO[]) => void;
}

export function TransformEditor({ open, onClose, mapping, initialValue, recordSource, jsScope, onChangeTransforms }: Props) {
  const { t } = useTranslation('canvas');
  const [selectedTab, setSelectedTab] = useState(0);
  if (!mapping) return null;
  const sub = `${mapping.sourcePath} → ${mapping.targetPath}`;
  return (
    <BottomSheet open={open} onClose={onClose} title={t('dataMapper.transform.title')} subtitle={sub} height={300}>
      <div className="flex flex-col h-full">
        <Tabs selectedIndex={selectedTab} onChange={setSelectedTab}>
          <TabList className="border-b border-border bg-muted px-3">
            <Tab>{t('dataMapper.transform.tab.builtin')}</Tab>
            <Tab>{t('dataMapper.transform.tab.js')}</Tab>
          </TabList>
          <TabPanels className="flex-1 overflow-auto mt-0">
            <TabPanel>
              <BuiltinTab
                initialValue={initialValue}
                recordSource={recordSource}
                steps={mapping.transforms}
                onChange={(s) => onChangeTransforms(mapping.id, s)}
              />
            </TabPanel>
            <TabPanel>
              <JsTab
                steps={mapping.transforms}
                scope={jsScope}
                onChange={(s) => onChangeTransforms(mapping.id, s)}
              />
            </TabPanel>
          </TabPanels>
        </Tabs>
      </div>
    </BottomSheet>
  );
}
