import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useFlowTriggers, useWebhookDeliveries } from '@/api/triggers';
import { AppLink, LoadFailed, LoadMore, RefreshFailed, SecondaryButton } from '@/components/ui';
import { dateTimeOrNull } from '@/lib/format/dateTime';
import { isRefusal } from '@/lib/httpError';

/** The results there are words for. A newer svc can have others. */
const RESULTS = ['ACCEPTED', 'EVENT_NOT_SELECTED', 'CHALLENGE', 'TRIGGER_DISABLED', 'TRIGGER_UNPUBLISHED', 'FLOW_DELETED', 'SIGNATURE_INVALID', 'REPLAY_WINDOW_EXPIRED', 'PAYLOAD_TOO_LARGE', 'BAD_REQUEST', 'NOT_FOUND', 'ERROR'];
const wordsOf = (result: string) => `input.deliveries.result.${RESULTS.includes(result) ? result : 'other'}` as const;

/** svc counts no further. */
const UNVERIFIED_MAX = 1000;

const EVENT_TYPE_MAX = 60;
const cut = (text: string): string => {
  const letters = [...text];
  return letters.length > EVENT_TYPE_MAX ? `${letters.slice(0, EVENT_TYPE_MAX).join('')}…` : text;
};

interface Props {
  orgId: string;
  flowId: string;
  vertexId: string;
}

/** What a vendor sent to a trigger last, and what became of it. Nothing before the flow is saved with the trigger in it. */
export function RecentDeliveries({ orgId, flowId, vertexId }: Props) {
  const trigger = useFlowTriggers(orgId, flowId).data?.find((row) => row.vertexId === vertexId);
  return trigger ? <Deliveries orgId={orgId} flowId={flowId} triggerId={trigger.triggerId} /> : null;
}

function Deliveries({ orgId, flowId, triggerId }: { orgId: string; flowId: string; triggerId: string }) {
  const { t } = useTranslation('canvas');
  const headingId = useId();
  const query = useWebhookDeliveries(orgId, flowId, triggerId);
  // An older svc does not have the route.
  if (!query.data && isRefusal(query.error)) return null;

  const rows = query.data?.pages.flatMap((page) => page.deliveries) ?? [];
  const unverified = query.data?.pages[0]?.unverified ?? [];
  const unverifiedCount = unverified.reduce((sum, { count }) => sum + count, 0);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <h4 id={headingId} className="font-medium text-fg">{t('input.deliveries.title')}</h4>
        <SecondaryButton type="button" disabled={query.isFetching} onClick={() => void query.refetch()}>
          {t('input.deliveries.refresh')}
        </SecondaryButton>
      </div>
      {!query.data ? (
        query.isError ? <LoadFailed query={query} /> : <p className="text-muted-fg">{t('status.loading', { ns: 'common' })}</p>
      ) : (
        <>
          <RefreshFailed query={query} />
          {rows.length === 0 ? (
            <p className="text-muted-fg">{t('input.deliveries.none')}</p>
          ) : (
            <ul className="divide-y divide-border rounded border border-border">
              {rows.map(({ webhookDeliveryId, receivedAt, result, eventType, flowRunId }) => (
                <li key={webhookDeliveryId} className="flex flex-col gap-0.5 px-2 py-1">
                  <span className="text-muted-fg">{dateTimeOrNull(receivedAt) ?? '—'}</span>
                  {/* Isolated: it is text of the sender, which can turn the direction of what follows. */}
                  {eventType && <bdi className="font-mono break-all text-fg">{cut(eventType)}</bdi>}
                  {result === 'ACCEPTED' && flowRunId ? (
                    <AppLink href={`/organizations/${encodeURIComponent(orgId)}/runs/${encodeURIComponent(flowRunId)}/inspect`}>{t('input.deliveries.openRun')}</AppLink>
                  ) : (
                    <span className="text-fg">{t(wordsOf(result))}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <LoadMore query={query} />
          {unverifiedCount > 0 && (
            <p className="text-amber-700 dark:text-amber-400">
              {unverifiedCount >= UNVERIFIED_MAX ? t('input.deliveries.unverifiedMany', { count: UNVERIFIED_MAX }) : t('input.deliveries.unverified', { count: unverifiedCount })}{' '}
              {t('input.deliveries.unverifiedHint')}{' '}
              ({unverified.map(({ result, count }) => `${count} × ${t(wordsOf(result))}`).join('; ')})
            </p>
          )}
        </>
      )}
    </section>
  );
}
