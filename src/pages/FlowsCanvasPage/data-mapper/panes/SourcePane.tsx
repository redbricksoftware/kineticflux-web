import * as Tabs from '@radix-ui/react-tabs';
import { useTranslation } from 'react-i18next';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';
import { SchemaTree } from './SchemaTree';
import { SampleJson } from './SampleJson';

interface Props {
  source: SchemaConfigDTO;
  recordIndex: number;
  onOpenPasteSample: () => void;
  onOpenSwagger: () => void;
}

export function SourcePane({ source, recordIndex, onOpenPasteSample, onOpenSwagger }: Props) {
  const { t } = useTranslation('canvas');
  const sampleData = source.kind === 'sample' ? source.data : undefined;
  const currentRecord =
    Array.isArray(sampleData) ? (sampleData[recordIndex] ?? null) : sampleData ?? null;

  const fieldCount = source.inferred.kind === 'object' ? Object.keys(source.inferred.fields).length : 0;

  return (
    <Tabs.Root defaultValue="schema" className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center justify-between px-2 py-1.5 bg-white border-b border-zinc-200">
        <Tabs.List className="flex gap-1">
          <Tabs.Trigger
            value="schema"
            className="text-[10px] px-2 py-1 rounded data-[state=active]:bg-zinc-900 data-[state=active]:text-white text-zinc-500"
          >{t('dataMapper.source.schema')}</Tabs.Trigger>
          <Tabs.Trigger
            value="sample"
            className="text-[10px] px-2 py-1 rounded data-[state=active]:bg-zinc-900 data-[state=active]:text-white text-zinc-500"
          >{t('dataMapper.source.sample')}</Tabs.Trigger>
        </Tabs.List>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onOpenPasteSample}
            className="text-[10px] px-2 py-1 border border-zinc-300 rounded hover:bg-zinc-50"
            data-testid="source-paste-sample"
          >
            {t('dataMapper.source.pasteSample')}
          </button>
          <button
            type="button"
            onClick={onOpenSwagger}
            className="text-[10px] px-2 py-1 border border-zinc-300 rounded hover:bg-zinc-50"
            data-testid="source-import-swagger"
          >
            {t('dataMapper.source.importOpenapi')}
          </button>
        </div>
      </div>
      <div className="text-[10px] text-zinc-500 px-2.5 py-1 bg-zinc-50 border-b border-zinc-100">
        {t('dataMapper.source.fieldCount', { count: fieldCount })} · {source.kind === 'sample' ? 'paste-sample inferred' : source.kind}
      </div>
      <Tabs.Content value="schema" className="flex-1 overflow-auto">
        <SchemaTree schema={source.inferred} side="source" values={asValueRecord(currentRecord)} />
      </Tabs.Content>
      <Tabs.Content value="sample" className="flex-1 overflow-auto">
        <SampleJson data={currentRecord} side="source" />
      </Tabs.Content>
    </Tabs.Root>
  );
}

function asValueRecord(v: unknown): Record<string, unknown> | undefined {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  return undefined;
}
