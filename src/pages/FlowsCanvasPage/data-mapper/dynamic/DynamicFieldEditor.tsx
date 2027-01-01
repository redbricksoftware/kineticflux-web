import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DeleteButton, IconButton, Input, Select, Tabs, TabList, Tab, TabPanels, TabPanel } from '@/components/ui';
import { Trash2, X } from 'lucide-react';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { isDynamicName } from '../dmUtils.js';
import { JsCode } from '../transforms/JsCode.js';
import type { JsScope } from '../transforms/jsCompletion.js';
import { jsSyntaxErrorOf } from '../../preRunValidation.js';
import { TemplateTab } from './TemplateTab.js';
import { LlmTab } from './LlmTab.js';

type DynamicKind = 'template' | 'js' | 'llm';

const KIND_TABS: DynamicKind[] = ['template', 'js', 'llm'];

const OUTPUT_TYPES = ['string', 'number', 'boolean'] as const satisfies ReadonlyArray<DynamicFieldDTO['outputType']>;

interface DynamicFieldEditorProps {
  field: DynamicFieldDTO;
  sourceSchema: SchemaTreeDTO;
  jsScope: JsScope;
  /** The names of the other dynamic fields. */
  otherNames: string[];
  onChange: (id: string, patch: Partial<DynamicFieldDTO>) => void;
  onRemove: () => void;
  onClose: () => void;
}

const EMPTY_TEMPLATE = { tokens: [] };
const EMPTY_LLM = {
  prompt: '',
  bindings: [] as string[],
  model: '',
};
const EMPTY_JS = { source: 'return value;' };

/** The kind with what its tab shows before anything was typed: svc refuses a kind without settings. */
function withSettings(field: DynamicFieldDTO, kind: DynamicKind): Partial<DynamicFieldDTO> {
  if (kind === 'js') return { kind, js: field.js ?? EMPTY_JS };
  if (kind === 'llm') return { kind, llm: field.llm ?? EMPTY_LLM };
  return { kind, template: field.template ?? EMPTY_TEMPLATE };
}

export function DynamicFieldEditor({
  field,
  sourceSchema,
  jsScope,
  otherNames,
  onChange,
  onRemove,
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
  const jsSyntaxError = field.kind === 'js' ? jsSyntaxErrorOf((field.js ?? EMPTY_JS).source) : undefined;

  function handleTabChange(index: number) {
    setSelectedTab(index);
    onChange(field.id, withSettings(field, KIND_TABS[index] ?? 'template'));
  }

  return (
    <div className="flex flex-col border-t border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-700">
        <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
          {t('dataMapper.dynamicBadge')} — {field.name || '…'}
        </span>
        <div className="flex items-center gap-2">
          <DeleteButton type="button" onClick={onRemove} aria-label={t('dataMapper.schema.removeField', { name: field.name })}>
            <Trash2 data-slot="icon" size={14} />
          </DeleteButton>
          <IconButton
            type="button"
            onClick={onClose}
            aria-label={t('dataMapper.bottomSheet.close')}
          >
            <X data-slot="icon" size={16} />
          </IconButton>
        </div>
      </div>

      {/* Name + type row */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-zinc-100 dark:border-zinc-800">
        <NameInput
          key={field.id}
          name={field.name}
          isValid={(name) => isDynamicName(name) && !otherNames.includes(name)}
          onChange={(name) => onChange(field.id, { name })}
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
              <JsCode
                value={(field.js ?? EMPTY_JS).source}
                // R3 finding #12: update immutably/narrowly — merge into existing
                // js object so unrelated fields (e.g. future metadata) aren't churned.
                onChange={(source) => onChange(field.id, { js: { ...field.js, source } })}
                scope={jsScope}
                label={t('dataMapper.dynamicField.tabJavaScript')}
                placeholder="return $source;"
              />
              {jsSyntaxError && (
                <p
                  role="status"
                  data-testid="dynamic-js-syntax-warning"
                  className="rounded border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/60 px-2 py-1 text-xs text-amber-800 dark:text-amber-300"
                >
                  {t('dataMapper.transform.js.syntaxWarning', { line: jsSyntaxError.line })}
                </p>
              )}
            </div>
          </TabPanel>
          <TabPanel>
            <LlmTab
              config={field.llm ?? EMPTY_LLM}
              sourceSchema={sourceSchema}
              onChange={(cfg) => onChange(field.id, { llm: cfg })}
            />
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
}

/** Hands on a finished name only: each one in between would be a path of its own, and might be that of another field. */
function NameInput({ name, isValid, onChange }: { name: string; isValid: (name: string) => boolean; onChange: (name: string) => void }) {
  const { t } = useTranslation('canvas');
  const [draft, setDraft] = useState(name);
  const wrong = draft !== name && !isValid(draft);
  return (
    <div className="flex-1">
      <Input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (wrong) setDraft(name);
          else if (draft !== name) onChange(draft);
        }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        placeholder="fieldName"
        invalid={wrong}
      />
      {wrong && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{t('dataMapper.dynamicField.nameRule')}</p>}
    </div>
  );
}
