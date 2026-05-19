import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/field-mapping.dto';
import type { TransformStepDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/transform-step.dto';
import { BottomSheet } from './BottomSheet';
import { BuiltinTab } from './BuiltinTab';
import { JsTab } from './JsTab';

interface Props {
  open: boolean;
  onClose: () => void;
  mapping: FieldMappingDTO | null;
  initialValue: unknown;
  recordSource: unknown;
  onChangeTransforms: (mappingId: string, transforms: TransformStepDTO[]) => void;
}

export function TransformEditor({ open, onClose, mapping, initialValue, recordSource, onChangeTransforms }: Props) {
  const { t } = useTranslation('canvas');
  if (!mapping) return null;
  const sub = `${mapping.sourcePath} → ${mapping.targetPath}`;
  return (
    <BottomSheet open={open} onClose={onClose} title={t('dataMapper.transform.title')} subtitle={sub} height={300}>
      <Tabs.Root defaultValue="builtin" className="flex flex-col h-full">
        <Tabs.List className="flex border-b border-border bg-muted px-3">
          <Tabs.Trigger value="builtin" className="text-[11px] py-2 px-3 text-muted-fg data-[state=active]:bg-card-bg data-[state=active]:text-fg data-[state=active]:border-b-2 data-[state=active]:border-indigo-500">{t('dataMapper.transform.tab.builtin')}</Tabs.Trigger>
          <Tabs.Trigger value="js" className="text-[11px] py-2 px-3 text-muted-fg data-[state=active]:bg-card-bg data-[state=active]:text-fg data-[state=active]:border-b-2 data-[state=active]:border-indigo-500">{t('dataMapper.transform.tab.js')}</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="builtin" className="flex-1 overflow-auto">
          <BuiltinTab
            initialValue={initialValue}
            recordSource={recordSource}
            steps={mapping.transforms}
            onChange={(s) => onChangeTransforms(mapping.id, s)}
          />
        </Tabs.Content>
        <Tabs.Content value="js" className="flex-1 overflow-auto">
          <JsTab
            steps={mapping.transforms}
            onChange={(s) => onChangeTransforms(mapping.id, s)}
          />
        </Tabs.Content>
      </Tabs.Root>
    </BottomSheet>
  );
}
