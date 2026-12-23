import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { TemplateReviewStatusENUM } from '@kineticflux/shared-dto/enums/templateReviewStatus.enum';
import { TemplateAttributionENUM } from '@kineticflux/shared-dto/enums/templateAttribution.enum';
import type { AdminCommunityTemplateRowDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  DeleteButton,
  Badge,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  LoadingState,
  EmptyState,
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';
import {
  useCommunityReviewQueue,
  useSuspendCommunityTemplate,
  useReinstateCommunityTemplate,
} from '@/api/adminCommunity/useCommunityReview';
import { useAlertStore } from '@/stores/alertStore';
import { showHiddenCharacters } from '@/lib/hiddenCharacters';
import { messageFor } from '@/lib/httpError';
import { ReportsDialog, type ReportsDialogTarget } from './ReportsDialog';
import { ScanFindings } from './ScanFindings';
import { isUpdateAwaitingReview, STATUS_BADGE_COLOR, STATUS_LABEL_KEY, verdictUnderReview } from './reviewState';

function ScanFindingsRegion({ row, expanded, onToggle }: {
  row: AdminCommunityTemplateRowDTO;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <div className="mt-1">
      {/* eslint-disable-next-line no-restricted-syntax -- aria-expanded disclosure toggle for the per-row scan-findings region; no Catalyst intent equivalent */}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="text-xs font-medium text-muted-fg underline decoration-dotted hover:text-fg"
      >
        {t('communityReview.findings')}
      </button>
      {expanded && (
        <div className="mt-1 max-w-xs rounded border border-dashed border-border p-2 text-xs">
          <ScanFindings verdict={verdictUnderReview(row)} />
        </div>
      )}
    </div>
  );
}

export function CommunityReviewPage() {
  const { t } = useTranslation(['admin', 'flows', 'common', 'errors']);
  const push = useAlertStore((s) => s.push);
  const navigate = useNavigate();

  const queueQuery = useCommunityReviewQueue();
  const suspend = useSuspendCommunityTemplate();
  const reinstate = useReinstateCommunityTemplate();

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [reportsTarget, setReportsTarget] = useState<ReportsDialogTarget | null>(null);

  const toggleExpanded = (templateId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(templateId)) next.delete(templateId);
      else next.add(templateId);
      return next;
    });
  };

  const handleSuspend = (row: AdminCommunityTemplateRowDTO) => {
    if (!window.confirm(t('communityReview.suspendConfirm'))) return;
    suspend.mutate(row.templateId, {
      onError: (err) => push({ variant: 'error', title: messageFor(err, t) }),
    });
  };

  const handleReinstate = (row: AdminCommunityTemplateRowDTO) => {
    if (!window.confirm(t('communityReview.reinstateConfirm'))) return;
    reinstate.mutate(row.templateId, {
      onError: (err) => push({ variant: 'error', title: messageFor(err, t) }),
    });
  };

  const rows = queueQuery.data ?? [];

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader title={t('communityReview.title')} />

      <RefreshFailed query={queueQuery} />
      {queueQuery.isLoading ? (
        <LoadingState label={t('common:status.loading')} />
      ) : queueQuery.isError && !queueQuery.data ? (
        <LoadFailed query={queueQuery} title={messageFor(queueQuery.error, t)} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('communityReview.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('communityReview.col.template')}</TableHeader>
                <TableHeader>{t('communityReview.col.publisher')}</TableHeader>
                <TableHeader>{t('communityReview.col.status')}</TableHeader>
                <TableHeader>{t('communityReview.col.reports')}</TableHeader>
                <TableHeader>{t('communityReview.col.actions')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => {
                return (
                  <TableRow key={row.templateId}>
                    <TableCell className="max-w-[220px]">
                      <div className="font-medium">{showHiddenCharacters(row.name)}</div>
                      {isUpdateAwaitingReview(row) && (
                        <Badge color="sky" className="mt-1">
                          {t('communityReview.updatePending')}
                        </Badge>
                      )}
                      <ScanFindingsRegion
                        row={row}
                        expanded={expandedIds.has(row.templateId)}
                        onToggle={() => toggleExpanded(row.templateId)}
                      />
                    </TableCell>
                    <TableCell>
                      <div>{showHiddenCharacters(row.organizationName)}</div>
                      {row.attribution === TemplateAttributionENUM.ANONYMOUS && (
                        <div className="text-xs text-muted-fg">{t('communityReview.anonymous')}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge color={STATUS_BADGE_COLOR[row.reviewStatus]}>
                        {t(STATUS_LABEL_KEY[row.reviewStatus])}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-fg">{row.openReportOrgCount}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {/* Approving and rejecting are on that page, next to the content they are about. */}
                        <PrimaryButton
                          onClick={() => void navigate(`/admin/community-review/${encodeURIComponent(row.templateId)}`)}
                        >
                          {t('communityReview.review')}
                        </PrimaryButton>
                        {row.reviewStatus === TemplateReviewStatusENUM.LIVE && (
                          <DeleteButton onClick={() => handleSuspend(row)} disabled={suspend.isPending}>
                            {t('communityReview.suspend')}
                          </DeleteButton>
                        )}
                        {row.reviewStatus === TemplateReviewStatusENUM.SUSPENDED && (
                          <PrimaryButton onClick={() => handleReinstate(row)} disabled={reinstate.isPending}>
                            {t('communityReview.reinstate')}
                          </PrimaryButton>
                        )}
                        <SecondaryButton
                          onClick={() => setReportsTarget({ templateId: row.templateId, name: row.name })}
                        >
                          {t('communityReview.reports')}
                        </SecondaryButton>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <ReportsDialog open={reportsTarget !== null} onClose={() => setReportsTarget(null)} target={reportsTarget} />
    </div>
  );
}
