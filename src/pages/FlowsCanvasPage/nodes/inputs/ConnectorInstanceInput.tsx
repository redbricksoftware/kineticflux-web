import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { cn } from '@/lib/utils';

interface ConnectorInstanceInputProps {
  orgId: string;
  vendor: string;
  value: string;
}

// Node-card badge for CONNECTOR_INSTANCE inputs. The slide-out
// AuthenticationPanel is the single source of truth for assignment;
// this badge surfaces the current binding inline on the node so users
// know which connection a vertex resolves to.
export function ConnectorInstanceInput({ orgId, vendor, value }: ConnectorInstanceInputProps) {
  const { t } = useTranslation('canvas');
  const { data: instances } = useConnectorInstances(orgId);
  const match = (instances ?? []).find(
    (i) => i.connectorInstanceId === value && i.connectorVendor === vendor,
  );

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 rounded border px-2 py-1 text-[11px]',
        match
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-200'
          : 'border-border bg-muted/30 text-muted-fg',
      )}
    >
      <ShieldCheck size={12} aria-hidden="true" />
      <span className="flex-1 truncate">
        {match ? match.name : t('connectorInstanceInput.notSet')}
      </span>
      <span className="text-[10px] text-muted-fg whitespace-nowrap">
        {t('connectorInstanceInput.boundVia')}
      </span>
    </div>
  );
}
