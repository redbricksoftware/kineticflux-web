import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConsentFeatureKeyENUM } from '@kineticflux/shared-dto/enums/consent.enum';
import { TemplateReviewStatusENUM } from '@kineticflux/shared-dto/enums/templateReviewStatus.enum';
import { PermissionENUM, TemplateStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { useConsentGate } from '@/hooks/useConsentGate';
import { ConsentModal } from '@/modals/ConsentModal/ConsentModal';
import { useCommunityTemplates } from '@/api/communityTemplates/useCommunityTemplates';
import { useMyCommunityTemplates } from '@/api/communityTemplates/useMyCommunityTemplates';
import { useArchiveCommunityTemplate } from '@/api/communityTemplates/useCommunityTemplateActions';
import type { MyCommunityTemplateRowDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { cn } from '@/lib/utils';
import {
  Badge,
  DangerConfirmDialog,
  SecondaryButton,
  LoadMore,
  RefreshFailed,
  LoadingState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/ui';
import { CommunityTemplateCard } from './CommunityTemplateCard';
import { TemplatesGridSection } from './TemplatesGridSection';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CommunityContentProps {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
  onExitCommunity: () => void;
}

type ViewMode = 'browse' | 'mine';

// ── Status badge/label maps ──────────────────────────────────────────────────

const STATUS_BADGE_COLOR: Record<TemplateReviewStatusENUM, 'emerald' | 'zinc' | 'amber' | 'red'> = {
  [TemplateReviewStatusENUM.LIVE]: 'emerald',
  [TemplateReviewStatusENUM.SCANNING]: 'zinc',
  [TemplateReviewStatusENUM.PENDING_REVIEW]: 'amber',
  [TemplateReviewStatusENUM.REJECTED]: 'red',
  [TemplateReviewStatusENUM.SUSPENDED]: 'red',
};

const STATUS_LABEL_KEY: Record<TemplateReviewStatusENUM, string> = {
  [TemplateReviewStatusENUM.LIVE]: 'templates.community.status.LIVE',
  [TemplateReviewStatusENUM.SCANNING]: 'templates.community.status.SCANNING',
  [TemplateReviewStatusENUM.PENDING_REVIEW]: 'templates.community.status.PENDING_REVIEW',
  [TemplateReviewStatusENUM.REJECTED]: 'templates.community.status.REJECTED',
  [TemplateReviewStatusENUM.SUSPENDED]: 'templates.community.status.SUSPENDED',
};

/** The verdict of the review stays as it was when a template is unpublished. */
const isUnpublished = (row: MyCommunityTemplateRowDTO) => row.status === TemplateStatusENUM.ARCHIVED;

// ── "My organization's" table ────────────────────────────────────────────────

function MineTable({
  rows,
  isPending,
  isError,
  onArchive,
  archivePending,
}: {
  rows: MyCommunityTemplateRowDTO[];
  isPending: boolean;
  isError: boolean;
  onArchive: (row: MyCommunityTemplateRowDTO) => void;
  archivePending: boolean;
}) {
  const { t } = useTranslation('flows');

  if (isPending) {
    return <LoadingState label={t('templates.modal.loadingTemplates')} />;
  }
  if (isError) {
    return <p className="text-sm text-destructive">{t('templates.modal.errorLoad')}</p>;
  }
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('templates.community.empty')}</p>;
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeader>{t('templates.community.column.name')}</TableHeader>
            <TableHeader>{t('templates.community.column.status')}</TableHeader>
            <TableHeader>{t('templates.community.column.installs')}</TableHeader>
            <TableHeader>{t('templates.community.column.actions')}</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.templateId}>
              <TableCell>
                <div className="flex max-w-md flex-col gap-0.5 whitespace-normal break-words">
                  <span className="font-medium">{row.name}</span>
                  {row.reviewNote && (
                    <span className="text-xs text-muted-foreground">
                      {t('templates.community.reviewNote', { note: row.reviewNote })}
                    </span>
                  )}
                </div>
              </TableCell>
              <TableCell>
                {isUnpublished(row) ? (
                  <Badge color="zinc">{t('templates.community.status.ARCHIVED')}</Badge>
                ) : (
                  <Badge color={STATUS_BADGE_COLOR[row.reviewStatus]}>{t(STATUS_LABEL_KEY[row.reviewStatus])}</Badge>
                )}
              </TableCell>
              <TableCell>{row.installCount}</TableCell>
              <TableCell>
                {!isUnpublished(row) && (
                  <SecondaryButton
                    type="button"
                    onClick={() => onArchive(row)}
                    disabled={archivePending}
                  >
                    {t('templates.community.archive')}
                  </SecondaryButton>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

// Consent-gate-then-grid: the FEATURE consent gate (COMMUNITY_TEMPLATES) blocks
// this entire surface until acknowledged. useConsentGate owns the EVERY_TIME
// re-prompt sentinel — this component only reacts to `blocked`/`notice`, it
// never reimplements the ack-tracking logic.
export function CommunityContent({ selectedKey, onSelect, onExitCommunity }: CommunityContentProps) {
  const { t } = useTranslation('flows');
  const gate = useConsentGate(ConsentFeatureKeyENUM.COMMUNITY_TEMPLATES);
  const [view, setView] = useState<ViewMode>('browse');
  const [toArchive, setToArchive] = useState<MyCommunityTemplateRowDTO | null>(null);
  // svc gives the list of the own organization to its publishers only.
  const mayPublish = useAuthStore((s) => s.hasPermission(gate.orgId, PermissionENUM.TEMPLATE_CREATE_ORG));

  const activeOrgId = gate.blocked || gate.loading ? null : gate.orgId;
  const list = useCommunityTemplates(activeOrgId);
  const mine = useMyCommunityTemplates(view === 'mine' ? activeOrgId : null);
  const archiveMutation = useArchiveCommunityTemplate();

  if (gate.loading) {
    return <LoadingState label={t('templates.modal.loadingTemplates')} />;
  }

  if (gate.blocked) {
    if (!gate.notice || !gate.orgId) {
      // Fail-closed edge case (loading just flipped false but notice/orgId not
      // yet settled) — show a loading state rather than a broken modal.
      return <LoadingState label={t('templates.modal.loadingTemplates')} />;
    }
    return (
      <ConsentModal
        notice={gate.notice}
        orgId={gate.orgId}
        open
        onAcknowledged={gate.markAcknowledged}
        onCancel={onExitCommunity}
      />
    );
  }

  const items = (list.data?.pages ?? []).flatMap((page) => page.items);

  function handleArchive() {
    if (!gate.orgId || !toArchive) return;
    archiveMutation.mutate({ orgId: gate.orgId, templateId: toArchive.templateId }, { onSuccess: () => setToArchive(null) });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-foreground">{t('templates.modal.nav.community')}</h2>
        {mayPublish && <div
          className="flex gap-1"
          role="group"
          aria-label={t('templates.community.viewToggleAriaLabel')}
        >
          {(['browse', 'mine'] as ViewMode[]).map((v) => (
            // eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control; no Catalyst intent equivalent
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                view === v
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground',
              )}
            >
              {t(v === 'browse' ? 'templates.community.browse' : 'templates.community.mine')}
            </button>
          ))}
        </div>}
      </div>

      {view === 'browse' ? (
        <>
          <RefreshFailed query={list} />
          <TemplatesGridSection
            header={null}
            isPending={list.isPending}
            isError={list.isError && !list.data}
            onRetry={() => void list.refetch()}
            isEmpty={items.length === 0}
            emptyState={<p className="text-sm text-muted-foreground">{t('templates.community.empty')}</p>}
            gridAriaLabel={t('templates.community.gridAriaLabel')}
          >
            {items.map((tpl) => (
              <CommunityTemplateCard
                key={tpl.templateId}
                template={tpl}
                orgId={activeOrgId}
                selected={selectedKey === `ctpl:${tpl.templateId}`}
                onSelect={() => {
                  const key = `ctpl:${tpl.templateId}`;
                  onSelect(selectedKey === key ? null : key);
                }}
              />
            ))}
          </TemplatesGridSection>
          <LoadMore query={list} />
        </>
      ) : (
        <>
          <RefreshFailed query={mine} />
          <MineTable
            rows={mine.data ?? []}
            isPending={mine.isPending}
            isError={mine.isError && !mine.data}
            onArchive={setToArchive}
            archivePending={archiveMutation.isPending}
          />
        </>
      )}
      <DangerConfirmDialog
        open={toArchive !== null}
        onClose={() => setToArchive(null)}
        onConfirm={handleArchive}
        title={t('templates.community.archiveTitle', { name: toArchive?.name })}
        description={t('templates.community.archiveBody')}
        confirmLabel={t('templates.community.archive')}
        cancelLabel={t('common:actions.cancel')}
        busy={archiveMutation.isPending}
      />
    </div>
  );
}
