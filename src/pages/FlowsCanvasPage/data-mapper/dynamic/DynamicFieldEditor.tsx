import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton, Input, Select, Textarea, Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/ui';
import { X } from 'lucide-react';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { DEFAULT_LLM_MODEL } from '../defaults.js';
import { TemplateTab } from './TemplateTab.js';
import { LlmTab } from './LlmTab.js';

type DynamicKind = 'template' | 'js' | 'llm';

const KIND_TABS: DynamicKind[] = ['template', 'js', 'llm'];

const OUTPUT_TYPES = ['string', 'number', 'boolean'] as const satisfies ReadonlyArray<DynamicFieldDTO['outputType']>;

interface DynamicFieldEditorProps {
  field: DynamicFieldDTO;
  sourceSchema: SchemaTreeDTO;
  onChange: (id: string, patch: Partial<DynamicFieldDTO>) => void;
  onClose: () => void;
}

const EMPTY_TEMPLATE = { tokens: [] };
const EMPTY_LLM = {
  prompt: '',
  bindings: [] as string[],
  model: DEFAULT_LLM_MODEL,
};

export function DynamicFieldEditor({
  field,
  sourceSchema,
  onChange,
  onClose,
}: DynamicFieldEditorProps) {
  const { t } = useTranslation('canvas');

  // R3 finding #11 (W8/PATTERN-RENDERSYNC): the tab index must stay in sync
  // with `field.kind` whenever the parent changes the field (e.g. when the
  // editor is reused for a different field). Seeding once at mount
  // (`useState(KIND_TABS.indexOf(field.kind))`) never resyncs on prop change.
  //
  // Apply PATTERN-RENDERSYNC: sentinel starts as `undefined` so even a
  // cache-hit or mount-with-data path triggers the sync on first render.
  const [selectedTab, setSelectedTab] = useState<number | undefined>(undefined);
  const [lastFieldId, setLastFieldId] = useState<string | undefined>(undefined);

  // Render-time sync: when `field` changes (different id), reset the tab to
  // match the new field's kind. Start sentinel as undefined so the first render
  // always applies the sync.
  let resolvedTab = selectedTab;
  if (lastFieldId !== field.id) {
    resolvedTab = KIND_TABS.indexOf(field.kind);
  }

  // Commit the sync on the same render pass (render-time setState is safe in React).
  if (lastFieldId !== field.id) {
    setLastFieldId(field.id);
    setSelectedTab(resolvedTab);
  }

  const activeTab = resolvedTab ?? 0;

  function handleTabChange(index: number) {
    setSelectedTab(index);
    const kind = KIND_TABS[index] ?? 'template';
    onChange(field.id, { kind });
  }

  return (
    <div className="flex flex-col border-t border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-700">
        <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
          {t('dataMapper.dynamicBadge')} — {field.name || '…'}
        </span>
        <IconButton
          type="button"
          onClick={onClose}
          aria-label={t('dataMapper.bottomSheet.close')}
        >
          <X data-slot="icon" size={16} />
        </IconButton>
      </div>

      {/* Name + type row */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-zinc-100 dark:border-zinc-800">
        <Input
          type="text"
          value={field.name}
          onChange={(e) => onChange(field.id, { name: e.target.value })}
          placeholder="fieldName"
          className="flex-1"
        />
        <Select
          value={field.outputType}
          onChange={(e) => onChange(field.id, { outputType: e.target.value as DynamicFieldDTO['outputType'] })}
        >
          {OUTPUT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>

      {/* Tabs */}
      <Tabs selectedIndex={activeTab} onChange={handleTabChange}>
        <TabList className="px-4">
          <Tab>{t('dataMapper.dynamicField.tabTemplate')}</Tab>
          <Tab>{t('dataMapper.dynamicField.tabJavaScript')}</Tab>
          <Tab>{t('dataMapper.dynamicAiBadge')}</Tab>
        </TabList>

        {/* Tab content */}
        <TabPanels className="p-4 overflow-auto max-h-72 mt-0">
          <TabPanel>
            <TemplateTab
              config={field.template ?? EMPTY_TEMPLATE}
              sourceSchema={sourceSchema}
              onChange={(cfg) => onChange(field.id, { template: cfg })}
            />
          </TabPanel>
          <TabPanel>
            <div className="flex flex-col gap-2">
              <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 rounded p-2 text-xs text-amber-900 dark:text-amber-200">
                {t('dataMapper.transform.js.warning')}
              </div>
              <Textarea
                value={field.js?.source ?? 'return value;'}
                onChange={(e) =>
                  // R3 finding #12: update immutably/narrowly — merge into existing
                  // js object so unrelated fields (e.g. future metadata) aren't churned.
                  onChange(field.id, { js: { ...field.js, source: e.target.value } })
                }
                rows={6}
                spellCheck={false}
                placeholder="return value;"
                className="font-mono text-xs"
              />
            </div>
          </TabPanel>
          <TabPanel>
            <LlmTab
              config={field.llm ?? EMPTY_LLM}
              onChange={(cfg) => onChange(field.id, { llm: cfg })}
            />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}
