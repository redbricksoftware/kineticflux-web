import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConnectorCategoryENUM, ConnectorStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

const CATEGORY_KEYS: Record<ConnectorCategoryENUM, string> = {
  [ConnectorCategoryENUM.CRM_SALES]: 'connectors.category.crmSales',
  [ConnectorCategoryENUM.COMMUNICATIONS]: 'connectors.category.communications',
  [ConnectorCategoryENUM.ECOMMERCE]: 'connectors.category.ecommerce',
  [ConnectorCategoryENUM.PROJECT_MANAGEMENT]: 'connectors.category.projectManagement',
  [ConnectorCategoryENUM.HRIS]: 'connectors.category.hris',
  [ConnectorCategoryENUM.FINANCE]: 'connectors.category.finance',
  [ConnectorCategoryENUM.LLM]: 'connectors.category.llm',
  [ConnectorCategoryENUM.DATA]: 'connectors.category.data',
  [ConnectorCategoryENUM.STORAGE]: 'connectors.category.storage',
  [ConnectorCategoryENUM.DEVTOOLS]: 'connectors.category.devtools',
  [ConnectorCategoryENUM.SUPPORT]: 'connectors.category.support',
  [ConnectorCategoryENUM.AMAZON]: 'connectors.category.amazon',
  [ConnectorCategoryENUM.MICROSOFT]: 'connectors.category.microsoft',
  [ConnectorCategoryENUM.GOOGLE]: 'connectors.category.google',
  [ConnectorCategoryENUM.OTHER]: 'connectors.category.other',
};

const CATEGORY_ORDER: ReadonlyArray<ConnectorCategoryENUM> = [
  ConnectorCategoryENUM.CRM_SALES,
  ConnectorCategoryENUM.COMMUNICATIONS,
  ConnectorCategoryENUM.ECOMMERCE,
  ConnectorCategoryENUM.PROJECT_MANAGEMENT,
  ConnectorCategoryENUM.HRIS,
  ConnectorCategoryENUM.FINANCE,
  ConnectorCategoryENUM.STORAGE,
  ConnectorCategoryENUM.AMAZON,
  ConnectorCategoryENUM.MICROSOFT,
  ConnectorCategoryENUM.GOOGLE,
  ConnectorCategoryENUM.DATA,
  ConnectorCategoryENUM.LLM,
  ConnectorCategoryENUM.DEVTOOLS,
  ConnectorCategoryENUM.SUPPORT,
  ConnectorCategoryENUM.OTHER,
];

interface ConnectorPickerStepProps {
  catalog: ReadonlyArray<CatalogConnectorDTO>;
  value: string;
  onChange: (connectorId: string) => void;
}

export function ConnectorPickerStep({ catalog, value, onChange }: ConnectorPickerStepProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [search, setSearch] = useState('');

  const grouped = useMemo(() => groupByCategory(catalog, search), [catalog, search]);
  const isEmpty = grouped.every((g) => g.items.length === 0);

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search
            size={14}
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg"
          />
          <input
            type="search"
            role="searchbox"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('settings:connectors.form.searchPlaceholder')}
            aria-label={t('settings:connectors.form.searchPlaceholder')}
            className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {isEmpty && (
          <p className="text-sm text-muted-fg py-6 text-center">
            {t('settings:connectors.form.searchNoResults')}
          </p>
        )}

        {grouped.map(({ category, items }) =>
          items.length === 0 ? null : (
            <section key={category} className="flex flex-col gap-2">
              <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">
                {t(`settings:${CATEGORY_KEYS[category]}`)}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {items.map((c) => (
                  <ConnectorCard
                    key={c.connectorId}
                    connector={c}
                    selected={c.connectorId === value}
                    onSelect={onChange}
                  />
                ))}
              </div>
            </section>
          ),
        )}
      </div>
    </TooltipProvider>
  );
}

interface ConnectorCardProps {
  connector: CatalogConnectorDTO;
  selected: boolean;
  onSelect: (connectorId: string) => void;
}

function ConnectorCard({ connector, selected, onSelect }: ConnectorCardProps) {
  const isDeprecated = connector.status === ConnectorStatusENUM.DEPRECATED;
  const initial = connector.displayName.charAt(0).toUpperCase();

  const card = (
    <button
      type="button"
      aria-label={connector.displayName}
      aria-pressed={selected}
      disabled={isDeprecated}
      onClick={() => !isDeprecated && onSelect(connector.connectorId)}
      className={cn(
        'group flex flex-col items-start gap-1.5 rounded-md border bg-background p-3 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected
          ? 'border-primary ring-2 ring-primary/30'
          : 'border-border hover:border-input hover:bg-muted/40',
        isDeprecated && 'opacity-50 cursor-not-allowed hover:border-border hover:bg-background',
      )}
    >
      <div className="flex w-full items-center gap-2">
        <span
          aria-hidden="true"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded bg-muted text-xs font-medium text-muted-fg"
        >
          {initial}
        </span>
        <span className="flex-1 truncate text-sm font-medium text-fg">
          {connector.displayName}
        </span>
        <StatusBadge status={connector.status} />
      </div>
    </button>
  );

  if (isDeprecated && connector.deprecationNote) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0}>{card}</span>
        </TooltipTrigger>
        <TooltipContent>{connector.deprecationNote}</TooltipContent>
      </Tooltip>
    );
  }

  return card;
}

function StatusBadge({ status }: { status: ConnectorStatusENUM }) {
  const { t } = useTranslation('settings');
  if (status === ConnectorStatusENUM.DEPRECATED) {
    return (
      <span className="inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
        {t('connectors.status.deprecated')}
      </span>
    );
  }
  if (status === ConnectorStatusENUM.ALPHA || status === ConnectorStatusENUM.BETA) {
    return (
      <span className="inline-flex items-center rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-blue-800 dark:bg-blue-900/30 dark:text-blue-400">
        {status}
      </span>
    );
  }
  return null;
}

function groupByCategory(
  catalog: ReadonlyArray<CatalogConnectorDTO>,
  search: string,
): Array<{ category: ConnectorCategoryENUM; items: CatalogConnectorDTO[] }> {
  const q = search.trim().toLowerCase();
  const visible = catalog.filter((c) => {
    if (c.vendor === 'system') return false;
    if (!q) return true;
    return (
      c.displayName.toLowerCase().includes(q) ||
      c.vendor.toLowerCase().includes(q)
    );
  });
  const map = new Map<ConnectorCategoryENUM, CatalogConnectorDTO[]>();
  for (const c of visible) {
    const bucket = map.get(c.category) ?? [];
    bucket.push(c);
    map.set(c.category, bucket);
  }
  return CATEGORY_ORDER.filter((cat) => map.has(cat)).map((category) => ({
    category,
    items: map.get(category) ?? [],
  }));
}
