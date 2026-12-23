import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AxiosError } from 'axios';
import {
  AppLink,
  Badge,
  Banner,
  DeleteButton,
  ErrorState,
  LoadingState,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui';
import {
  useApproveCommunityTemplate,
  useCommunityTemplateReview,
  useRejectCommunityTemplate,
  type CommunityTemplateReviewDTO,
} from '@/api/adminCommunity/useCommunityReview';
import { useAlertStore } from '@/stores/alertStore';
import { hasHiddenCharacters, showHiddenCharacters } from '@/lib/hiddenCharacters';
import { messageFor } from '@/lib/httpError';
import { RejectDialog } from './RejectDialog';
import { ScanFindings } from './ScanFindings';
import { TemplateGraphView } from './TemplateGraphView';
import { isAwaitingReview, STATUS_BADGE_COLOR, STATUS_LABEL_KEY, verdictUnderReview } from './reviewState';

const QUEUE = '/admin/community-review';
const TEXTS = ['name', 'description', 'icon', 'gradient', 'attribution'] as const;
type Texts = Partial<Record<(typeof TEXTS)[number], string | null>>;

/** The name and the other texts of the catalog entry, next to those it has now if this is an update. */
function CatalogTexts({ review }: { review: CommunityTemplateReviewDTO }) {
  const { t } = useTranslation('admin');
  const live: Texts = review;
  const proposed: Texts = review.pendingMetadata ?? live;
  const isUpdate = review.staged !== null;
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeader>{t('communityReview.text.field')}</TableHeader>
            <TableHeader>{isUpdate ? t('communityReview.text.proposed') : t('communityReview.text.value')}</TableHeader>
            {isUpdate && <TableHeader>{t('communityReview.text.live')}</TableHeader>}
          </TableRow>
        </TableHead>
        <TableBody>
          {TEXTS.filter((field) => proposed[field] !== undefined).map((field) => (
            <TableRow key={field}>
              <TableCell>{t(`communityReview.text.${field}`)}</TableCell>
              <TableCell className="whitespace-pre-wrap wrap-anywhere">{showHiddenCharacters(proposed[field] ?? '—')}</TableCell>
              {isUpdate && <TableCell className="whitespace-pre-wrap wrap-anywhere">{showHiddenCharacters(live[field] ?? '—')}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function HiddenCharactersNotice({ review }: { review: CommunityTemplateReviewDTO }) {
  const { t } = useTranslation('admin');
  const found = useMemo(() => hasHiddenCharacters(JSON.stringify(review)), [review]);
  return found && <Banner intent="warning">{t('communityReview.hiddenCharacters')}</Banner>;
}

/** Where a moderator decides on a community template: beside everything that his approval puts into the catalog. */
export function CommunityTemplateReviewPage() {
  const { t } = useTranslation(['admin', 'flows', 'common', 'errors']);
  const { templateId = '' } = useParams();
  const navigate = useNavigate();
  const push = useAlertStore((s) => s.push);
  const query = useCommunityTemplateReview(templateId);
  const approve = useApproveCommunityTemplate();
  const reject = useRejectCommunityTemplate();
  const [rejecting, setRejecting] = useState(false);
  const [notice, setNotice] = useState<'contentChanged' | 'stateChanged' | null>(null);

  const back = <AppLink href={QUEUE}>{t('communityReview.backToQueue')}</AppLink>;
  if (query.isPending) return <LoadingState label={t('common:status.loading')} />;
  // Also when reading it again failed: what is there then is known to be out of date. Not while the reason for a rejection is typed.
  if (!query.data || (query.isError && !rejecting)) {
    return (
      <div className="flex flex-col gap-4 p-6">
        {back}
        <ErrorState
          title={messageFor(query.error, t)}
          action={<SecondaryButton onClick={() => void query.refetch()}>{t('common:actions.retry')}</SecondaryButton>}
        />
      </div>
    );
  }

  const review = query.data;
  const verdict = verdictUnderReview(review);
  const busy = query.isFetching || approve.isPending || reject.isPending;

  const decided = (title: string) => {
    push({ variant: 'success', title });
    void navigate(QUEUE);
  };
  /** Whether svc refused because the page is out of date. Then it is read again, and says so. */
  const wasOutOfDate = (err: AxiosError<unknown>): boolean => {
    setRejecting(false);
    if (err.response?.status !== 409) return false;
    const { code } = (err.response.data ?? {}) as { code?: unknown };
    setNotice(code === 'TEMPLATE_CONTENT_CHANGED' ? 'contentChanged' : 'stateChanged');
    void query.refetch();
    return true;
  };

  const handleApprove = () => {
    if (!window.confirm(t('communityReview.approveConfirm'))) return;
    setNotice(null);
    approve.mutate(
      { templateId, contentVersion: review.contentVersion },
      {
        onSuccess: () => decided(t('communityReview.approved')),
        onError: (err) => {
          if (!wasOutOfDate(err)) push({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };
  const handleReject = (reason: string) => {
    setNotice(null);
    reject.mutate(
      { templateId, body: { reason, contentVersion: review.contentVersion } },
      {
        onSuccess: () => decided(t('communityReview.rejected')),
        onError: (err) => {
          if (!wasOutOfDate(err)) push({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      {back}
      <PageHeader
        title={<span className="line-clamp-3">{showHiddenCharacters(review.name)}</span>} // in full below
        description={showHiddenCharacters(review.organizationName)}
        actions={
          <>
            <Badge color={STATUS_BADGE_COLOR[review.reviewStatus]}>{t(STATUS_LABEL_KEY[review.reviewStatus])}</Badge>
            {isAwaitingReview(review) && (
              <>
                <PrimaryButton onClick={handleApprove} disabled={busy}>{t('communityReview.approve')}</PrimaryButton>
                <DeleteButton onClick={() => setRejecting(true)} disabled={busy}>{t('communityReview.reject')}</DeleteButton>
              </>
            )}
          </>
        }
      />
      {notice && !query.isFetching && (
        <Banner intent="warning" role="alert">{t(`communityReview.${notice}`)}</Banner>
      )}

      <HiddenCharactersNotice review={review} />

      <section className="flex flex-col gap-2 text-sm">
        <h2 className="text-base font-semibold">{t('communityReview.findings')}</h2>
        <ScanFindings verdict={verdict} />
        <p className="text-muted-fg">{t('communityReview.secretsBlanked')}</p>
      </section>
      <CatalogTexts review={review} />
      {review.staged ? (
        <>
          <TemplateGraphView
            key={`staged ${review.contentVersion}`}
            title={t('communityReview.graph.staged')}
            graph={review.staged}
            before={review.current}
            findings={verdict?.findings}
          />
          <TemplateGraphView key={`live ${review.contentVersion}`} title={t('communityReview.graph.live')} graph={review.current} />
        </>
      ) : (
        <TemplateGraphView key={review.contentVersion} title={t('communityReview.graph.only')} graph={review.current} findings={verdict?.findings} />
      )}

      <RejectDialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        onSubmit={handleReject}
        isSubmitting={reject.isPending}
      />
    </div>
  );
}
