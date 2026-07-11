import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TemplateReviewStatusENUM } from '@kineticflux/shared-dto/enums/templateReviewStatus.enum';
import { TemplateAttributionENUM } from '@kineticflux/shared-dto/enums/templateAttribution.enum';
import type { TemplateScanFinding } from '@kineticflux/shared-dto/templates/templateScanVerdict';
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
  ErrorState,
} from '@/components/ui';
import {
  useCommunityReviewQueue,
  useApproveCommunityTemplate,
  useRejectCommunityTemplate,
  useSuspendCommunityTemplate,
  useReinstateCommunityTemplate,
} from '@/api/adminCommunity/useCommunityReview';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { RejectDialog } from './RejectDialog';
import { ReportsDialog, type ReportsDialogTarget } from './ReportsDialog';

// Reuses the review-status labels/colors already shipped for the org-facing
// community catalog (CommunityContent.tsx, 'flows' namespace) rather than
// duplicating the copy in 'admin' — the label text is identical for admins.
const STATUS_BADGE_COLOR: Record<TemplateReviewStatusENUM, 'emerald' | 'zinc' | 'amber' | 'red'> = {
  [TemplateReviewStatusENUM.LIVE]: 'emerald',
  [TemplateReviewStatusENUM.SCANNING]: 'zinc',
  [TemplateReviewStatusENUM.PENDING_REVIEW]: 'amber',
  [TemplateReviewStatusENUM.REJECTED]: 'red',
  [TemplateReviewStatusENUM.SUSPENDED]: 'red',
};

const STATUS_LABEL_KEY: Record<TemplateReviewStatusENUM, string> = {
  [TemplateReviewStatusENUM.LIVE]: 'flows:templates.community.status.LIVE',
  [TemplateReviewStatusENUM.SCANNING]: 'flows:templates.community.status.SCANNING',
  [TemplateReviewStatusENUM.PENDING_REVIEW]: 'flows:templates.community.status.PENDING_REVIEW',
  [TemplateReviewStatusENUM.REJECTED]: 'flows:templates.community.status.REJECTED',
  [TemplateReviewStatusENUM.SUSPENDED]: 'flows:templates.community.status.SUSPENDED',
};

/**
 * A row is "awaiting review" (approve/reject apply) either in its initial
 * PENDING_REVIEW state, or when LIVE with a staged update flagged
 * PENDING_REVIEW (pendingReviewStatus). Approve/reject on the latter
 * promotes/discards the staged update rather than the initial publish.
 */
function isAwaitingReview(row: AdminCommunityTemplateRowDTO): boolean {
  return (
    row.reviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW ||
    row.pendingReviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW
  );
}

/** The scan verdict relevant to whatever is currently under review on this row. */
function relevantFindings(row: AdminCommunityTemplateRowDTO): TemplateScanFinding[] {
  const verdict = row.pendingReviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW
    ? (row.pendingScanVerdict ?? row.scanVerdict)
    : row.scanVerdict;
  return verdict?.findings ?? [];
}

function ScanFindingsRegion({ row, expanded, onToggle }: {
  row: AdminCommunityTemplateRowDTO;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('admin');
  const findings = relevantFindings(row);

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
          {findings.length === 0 ? (
            <p className="text-muted-fg">{t('communityReview.noFindings')}</p>
          ) : (
            <ul className="space-y-1">
              {findings.map((f, i) => (
                <li key={`${f.code}-${i}`}>
                  <span className="font-mono font-medium">{f.code}</span>: {f.detail}
                  {f.nodeId && (
                    <span className="text-muted-fg"> {t('communityReview.findingNode', { nodeId: f.nodeId })}</span>
                  )}
                  {f.field && (
                    <span className="text-muted-fg"> {t('communityReview.findingField', { field: f.field })}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function CommunityReviewPage() {
  const { t } = useTranslation(['admin', 'flows', 'common', 'errors']);
  const push = useAlertStore((s) => s.push);

  const queueQuery = useCommunityReviewQueue();
  const approve = useApproveCommunityTemplate();
  const reject = useRejectCommunityTemplate();
  const suspend = useSuspendCommunityTemplate();
  const reinstate = useReinstateCommunityTemplate();

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [rejectTarget, setRejectTarget] = useState<AdminCommunityTemplateRowDTO | null>(null);
  const [reportsTarget, setReportsTarget] = useState<ReportsDialogTarget | null>(null);

  const toggleExpanded = (templateId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(templateId)) next.delete(templateId);
      else next.add(templateId);
      return next;
    });
  };

  const handleApprove = (row: AdminCommunityTemplateRowDTO) => {
    if (!window.confirm(t('communityReview.approveConfirm'))) return;
    approve.mutate(row.templateId, {
      onError: (err) => push({ variant: 'error', title: messageFor(err, t) }),
    });
  };

  const handleRejectSubmit = (reason: string) => {
    if (!rejectTarget) return;
    reject.mutate(
      { templateId: rejectTarget.templateId, body: { reason } },
      {
        onSuccess: () => setRejectTarget(null),
        onError: (err) => push({ variant: 'error', title: messageFor(err, t) }),
      },
    );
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

      {queueQuery.isLoading ? (
        <LoadingState label={t('common:status.loading')} />
      ) : queueQuery.isError ? (
        <ErrorState title={messageFor(queueQuery.error, t)} />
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
                const showUpdatePending =
                  row.reviewStatus === TemplateReviewStatusENUM.LIVE &&
                  row.pendingReviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW;
                return (
                  <TableRow key={row.templateId}>
                    <TableCell className="max-w-[220px]">
                      <div className="font-medium">{row.name}</div>
                      {showUpdatePending && (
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
                      <div>{row.organizationName}</div>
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
                        {isAwaitingReview(row) && (
                          <>
                            <PrimaryButton onClick={() => handleApprove(row)} disabled={approve.isPending}>
                              {t('communityReview.approve')}
                            </PrimaryButton>
                            <DeleteButton onClick={() => setRejectTarget(row)} disabled={reject.isPending}>
                              {t('communityReview.reject')}
                            </DeleteButton>
                          </>
                        )}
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

      <RejectDialog
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        onSubmit={handleRejectSubmit}
        isSubmitting={reject.isPending}
      />

      <ReportsDialog open={reportsTarget !== null} onClose={() => setReportsTarget(null)} target={reportsTarget} />
    </div>
  );
}
