import { useState } from 'react';
import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useFlowComponentDrift } from '@/api/flows/useFlowComponentDrift';
import { UpdateComponentsModal } from '../updateComponents/UpdateComponentsModal';
import { SecondaryButton } from '@/components/ui';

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

  if (!data || count === 0) return null;

  const titleKey =
    count === 1
      ? 'updateComponents.updatesAvailable_one'
      : 'updateComponents.updatesAvailable_other';

  return (
    <>
      <SecondaryButton
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('updateComponents.title')}
        title={t(titleKey, { count })}
        data-testid="update-components-button"
      >
        <RefreshCw size={14} />
        {t('updateComponents.updates')}
        <span className="ml-0.5 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 px-1 text-xs">
          {count}
        </span>
      </SecondaryButton>
      {open && (
        <UpdateComponentsModal
          drift={data}
          onClose={() => setOpen(false)}
          onUpgraded={onUpgraded}
        />
      )}
    </>
  );
}
