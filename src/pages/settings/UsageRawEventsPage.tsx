import { QueryClientProvider } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { packagePagesQueryClient } from '@/api/queryClient';
import { useParams } from 'react-router';
import { OrgUsageHistory } from '@redbricksoftware/token-svc-ui';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';
import { AppLink, PageHeader } from '@/components/ui';

/**
 * FLUX-UX-1 C3: the `OrgBudgetStatus` card that used to sit above the history
 * is gone with the cents dimension. It is not replaced here — `CreditMeter` on
 * the Usage tab already shows the balance, against the real billing period,
 * and this page is the raw-event drill-down rather than a second dashboard.
 */
export function UsageRawEventsPage() {
  const { t } = useTranslation('settings');
  const { orgId } = useParams<{ orgId: string }>();
  if (!orgId) return null;
  return (
    <RequireAuthReady>
      <div className="flex flex-col gap-6 p-4">
        <AppLink
          href={`/organizations/${orgId}/settings/usage`}
          className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-fg hover:text-fg"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          {t('usage.rawEvents.backToUsage')}
        </AppLink>
        <PageHeader title={t('usage.rawEvents.title')} />
        <QueryClientProvider client={packagePagesQueryClient}>
          <OrgUsageHistory orgId={orgId} pageSize={50} allowExport />
        </QueryClientProvider>
      </div>
    </RequireAuthReady>
  );
}
