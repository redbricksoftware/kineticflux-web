import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useFlowComponentDrift } from '@/api/flows/useFlowComponentDrift';
import { UpdateComponentsModal } from '../updateComponents/UpdateComponentsModal';
import { SecondaryButton } from '@/components/ui';

interface Props {
  onUpgraded?: () => void;
  /** Canvas dirty state — forwarded to the modal's inline Publish gating. */
  dirty?: boolean;
}

export function UpdateComponentsButton({ onUpgraded, dirty }: Props) {
  const { t } = useTranslation('canvas');
  const orgId = useActiveOrgId() ?? '';
  const { id: flowId = '' } = useParams<{ id: string }>();
  const [open, setOpen] = useState(false);
  const { data } = useFlowComponentDrift(orgId, flowId, Boolean(orgId && flowId));
  if (!data) return null;

  const draftCount = data.draft.drift.length;
  const publishedCount = data.published.drift.length;
  const publishedBreaking = data.published.drift.some((r) => r.hasBreaking);
  if (draftCount === 0 && publishedCount === 0) return null;

  const severity: 'breaking' | 'updates' | 'publish-pending' = publishedBreaking
    ? 'breaking'
    : draftCount > 0
      ? 'updates'
      : 'publish-pending';

  const chipClass =
    severity === 'breaking'
      ? 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
      : severity === 'updates'
        ? 'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300'
        : 'bg-muted text-muted-foreground';

  const title =
    severity === 'breaking'
      ? t('updateComponents.runningBehindBreaking', { count: publishedCount })
      : severity === 'updates'
        ? t(
            draftCount === 1
              ? 'updateComponents.updatesAvailable_one'
              : 'updateComponents.updatesAvailable_other',
            { count: draftCount },
          )
        : t('updateComponents.publishPendingTooltip');

  return (
    <>
      <SecondaryButton
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('updateComponents.title')}
        title={title}
        data-testid="update-components-button"
        data-severity={severity}
      >
        {severity === 'breaking' ? (
          <AlertTriangle size={14} className="text-red-600" />
        ) : (
          <RefreshCw size={14} />
        )}
        {severity === 'publish-pending'
          ? t('updateComponents.publishPending')
          : t('updateComponents.updates')}
        {severity !== 'publish-pending' && (
          <span className={`ml-0.5 rounded px-1 text-xs ${chipClass}`}>
            {severity === 'breaking' ? publishedCount : draftCount}
          </span>
        )}
      </SecondaryButton>
      {open && (
        <UpdateComponentsModal
          report={data}
          onClose={() => setOpen(false)}
          onUpgraded={onUpgraded}
          dirty={dirty ?? false}
        />
      )}
    </>
  );
}
