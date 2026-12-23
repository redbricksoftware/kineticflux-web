import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SecondaryButton } from '@/components/ui';
import { useComponentManifests } from '@/hooks/useComponentManifests';
import { messageFor } from '@/lib/httpError';

/**
 * Shows `children` only once the components are known. Which fields of a template hold a
 * secret is read from them, so before that nothing may be offered to be stored.
 */
export function ManifestsGate({ orgId, children }: { orgId: string | null; children: ReactNode }) {
  const { t } = useTranslation('common');
  const { data, isError, error, refetch } = useComponentManifests(orgId);
  if (data) return children;
  if (!isError) return <p role="status" className="text-sm text-muted-fg">{t('status.loading')}</p>;
  return (
    <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
      <span>{t('status.componentsFailed', { reason: messageFor(error, t) })}</span>
      <SecondaryButton type="button" onClick={() => void refetch()}>{t('actions.retry')}</SecondaryButton>
    </div>
  );
}
