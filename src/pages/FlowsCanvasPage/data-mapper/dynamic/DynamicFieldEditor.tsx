import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { TemplateTab } from './TemplateTab.js';
import { LlmTab } from './LlmTab.js';

type DynamicKind = 'template' | 'js' | 'llm';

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
  model: 'claude-sonnet-4-6',
  temperature: 0.2,
};

export function DynamicFieldEditor({
  field,
  sourceSchema,
  onChange,
  onClose,
}: DynamicFieldEditorProps) {
  const { t } = useTranslation('canvas');
  const [activeTab, setActiveTab] = useState<DynamicKind>(field.kind);

  function handleKindChange(kind: DynamicKind) {
    setActiveTab(kind);
    onChange(field.id, { kind });
  }

  const tabClass = (tab: DynamicKind) =>
    [
      'px-3 py-1.5 text-sm font-medium border-b-2 transition-colors',
      activeTab === tab
        ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
        : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200',
    ].join(' ');

  return (
    <div className="flex flex-col border-t border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-700">
        <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
          {t('dataMapper.dynamicBadge')} — {field.name || '…'}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 text-lg leading-none"
          aria-label="Close"
        >
          ×
        </button>
      </div>

      {/* Name + type row */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-zinc-100 dark:border-zinc-800">
        <input
          type="text"
          value={field.name}
          onChange={(e) => onChange(field.id, { name: e.target.value })}
          placeholder="fieldName"
          className="flex-1 rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <select
          value={field.outputType}
          onChange={(e) => onChange(field.id, { outputType: e.target.value as DynamicFieldDTO['outputType'] })}
          className="rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          {OUTPUT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-zinc-200 dark:border-zinc-700 px-4">
        <button type="button" className={tabClass('template')} onClick={() => handleKindChange('template')}>
          {t('dataMapper.dynamicField.tabTemplate')}
        </button>
        <button type="button" className={tabClass('js')} onClick={() => handleKindChange('js')}>
          {t('dataMapper.dynamicField.tabJavaScript')}
        </button>
        <button type="button" className={tabClass('llm')} onClick={() => handleKindChange('llm')}>
          {t('dataMapper.dynamicAiBadge')}
        </button>
      </div>

      {/* Tab content */}
      <div className="p-4 overflow-auto max-h-72">
        {activeTab === 'template' && (
          <TemplateTab
            config={field.template ?? EMPTY_TEMPLATE}
            sourceSchema={sourceSchema}
            onChange={(cfg) => onChange(field.id, { template: cfg })}
          />
        )}
        {activeTab === 'js' && (
          <div className="flex flex-col gap-2">
            <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-900 rounded p-2 text-xs text-amber-900 dark:text-amber-200">
              {t('dataMapper.transform.js.warning')}
            </div>
            <textarea
              value={field.js?.source ?? 'return value;'}
              onChange={(e) => onChange(field.id, { js: { source: e.target.value } })}
              rows={6}
              spellCheck={false}
              placeholder="return value;"
              className="w-full rounded border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 px-3 py-2 text-xs font-mono resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}
        {activeTab === 'llm' && (
          <LlmTab
            config={field.llm ?? EMPTY_LLM}
            onChange={(cfg) => onChange(field.id, { llm: cfg })}
          />
        )}
      </div>
    </div>
  );
}
