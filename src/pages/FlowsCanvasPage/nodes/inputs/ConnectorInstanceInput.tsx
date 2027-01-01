import { AlertTriangle, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { cn } from '@/lib/utils';
import { noConnectionLabelFor } from '../../connectorInstance/noConnectionLabel';
import { useCanvasRunControls } from '../CanvasRunControlsContext';

interface ConnectorInstanceInputProps {
  orgId: string;
  vendor: string;
  value: string;
  nodeId?: string;
  inputName?: string;
  optional?: boolean;
}

// Node-card badge for CONNECTOR_INSTANCE inputs. Surfaces the current
// binding inline on the node so users know which connection a vertex
// resolves to. Clicking it on the canvas opens the step panel focused
// on the editable connection picker.
export function ConnectorInstanceInput({ orgId, vendor, value, nodeId, inputName, optional = false }: ConnectorInstanceInputProps) {
  const { t } = useTranslation('canvas');
  const { onOpenAuthPanel, onOpenNodeConnection } = useCanvasRunControls();
  const { data: instances, isLoading } = useConnectorInstances(orgId);
  const hasValue = value !== '';
  const loading = Boolean(isLoading) || instances === undefined;
  const match = hasValue
    ? instances?.find((i) => i.connectorInstanceId === value && i.connectorVendor === vendor)
    : undefined;

  let displayLabel: string;
  let toneClass: string;
  let isWarning = false;

  if (!hasValue) {
    displayLabel = optional ? noConnectionLabelFor(vendor, t) : t('connectorInstanceInput.notSet');
    toneClass = 'border-border bg-muted/30 text-muted-fg';
  } else if (loading) {
    displayLabel = t('auth.instances.loading');
    toneClass = 'border-border bg-muted/30 text-muted-fg';
  } else if (match && match.enabled) {
    displayLabel = match.name;
    toneClass = 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-200';
  } else if (match && !match.enabled) {
    displayLabel = t('auth.instances.connectionDisabled', { name: match.name });
    toneClass = 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200';
    isWarning = true;
  } else {
    displayLabel = t('auth.instances.connectionNotFound');
    toneClass = 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200';
    isWarning = true;
  }

  const icon = isWarning
    ? <AlertTriangle size={12} aria-hidden="true" className="shrink-0" />
    : <ShieldCheck size={12} aria-hidden="true" className="shrink-0" />;

  if (onOpenNodeConnection && nodeId && inputName) {
    return (
      // eslint-disable-next-line no-restricted-syntax -- full-width clickable card display badge matching node input styling
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenNodeConnection(nodeId, inputName);
        }}
        className={cn(
          'nodrag nopan flex w-full cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-left text-[11px] hover:brightness-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          toneClass,
        )}
        data-testid={`connector-instance-card-${inputName}`}
        data-status={!hasValue ? 'empty' : loading ? 'loading' : match?.enabled ? 'connected' : match ? 'disabled' : 'missing'}
      >
        {icon}
        <span className="flex-1 truncate">{displayLabel}</span>
      </button>
    );
  }

  return (
    <div
      className={cn('flex items-center gap-1.5 rounded border px-2 py-1 text-[11px]', toneClass)}
      data-status={!hasValue ? 'empty' : loading ? 'loading' : match?.enabled ? 'connected' : match ? 'disabled' : 'missing'}
    >
      {icon}
      <span className="flex-1 truncate">{displayLabel}</span>
      {onOpenAuthPanel ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenAuthPanel();
          }}
          className="nodrag nopan whitespace-nowrap text-[10px] text-indigo-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring dark:text-indigo-400"
        >
          {t('connectorInstanceInput.boundVia')}
        </button>
      ) : (
        <span className="text-[10px] text-muted-fg whitespace-nowrap">
          {t('connectorInstanceInput.boundVia')}
        </span>
      )}
    </div>
  );
}
