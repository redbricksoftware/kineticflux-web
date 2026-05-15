import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useFlowComponentDrift } from '@/api/flows/useFlowComponentDrift';
import { UpdateComponentsModal } from '../updateComponents/UpdateComponentsModal';

interface Props {
  onUpgraded?: () => void;
}

export function UpdateComponentsButton({ onUpgraded }: Props) {
  const { t } = useTranslation('canvas');
  const orgId = useActiveOrgId() ?? '';
  const { id: flowId = '' } = useParams<{ id: string }>();
  const [open, setOpen] = useState(false);
  const { data } = useFlowComponentDrift(orgId, flowId, Boolean(orgId && flowId));
  const count = data?.drift.length ?? 0;

  // Don't render until we have a drift response (avoids flash of disabled button on load)
  if (!data) return null;

  const titleKey =
    count === 0
      ? 'updateComponents.noUpdates'
      : count === 1
      ? 'updateComponents.updatesAvailable_one'
      : 'updateComponents.updatesAvailable_other';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={count === 0}
        aria-label={t('updateComponents.title')}
        title={t(titleKey, { count })}
        data-testid="update-components-button"
        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
      >
        <RefreshCw size={14} />
        {t('updateComponents.updates')}
        {count > 0 && (
          <span className="ml-0.5 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 px-1 text-xs">
            {count}
          </span>
        )}
      </button>
      {open && data && (
        <UpdateComponentsModal
          drift={data}
          onClose={() => setOpen(false)}
          onUpgraded={onUpgraded}
        />
      )}
    </>
  );
}
