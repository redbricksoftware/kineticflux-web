import { TemplateReviewStatusENUM } from '@kineticflux/shared-dto/enums/templateReviewStatus.enum';
import type { TemplateScanVerdict } from '@kineticflux/shared-dto/templates/templateScanVerdict';
import type { AdminCommunityTemplateRowDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';

// Reuses the review-status labels/colors already shipped for the org-facing
// community catalog (CommunityContent.tsx, 'flows' namespace) rather than
// duplicating the copy in 'admin' — the label text is identical for admins.
export const STATUS_BADGE_COLOR: Record<TemplateReviewStatusENUM, 'emerald' | 'zinc' | 'amber' | 'red'> = {
  [TemplateReviewStatusENUM.LIVE]: 'emerald',
  [TemplateReviewStatusENUM.SCANNING]: 'zinc',
  [TemplateReviewStatusENUM.PENDING_REVIEW]: 'amber',
  [TemplateReviewStatusENUM.REJECTED]: 'red',
  [TemplateReviewStatusENUM.SUSPENDED]: 'red',
};

export const STATUS_LABEL_KEY: Record<TemplateReviewStatusENUM, string> = {
  [TemplateReviewStatusENUM.LIVE]: 'flows:templates.community.status.LIVE',
  [TemplateReviewStatusENUM.SCANNING]: 'flows:templates.community.status.SCANNING',
  [TemplateReviewStatusENUM.PENDING_REVIEW]: 'flows:templates.community.status.PENDING_REVIEW',
  [TemplateReviewStatusENUM.REJECTED]: 'flows:templates.community.status.REJECTED',
  [TemplateReviewStatusENUM.SUSPENDED]: 'flows:templates.community.status.SUSPENDED',
};

/** Approving then promotes the staged update, and rejecting discards it. svc refuses both while the template is suspended. */
export function isUpdateAwaitingReview(row: AdminCommunityTemplateRowDTO): boolean {
  return (
    row.reviewStatus === TemplateReviewStatusENUM.LIVE &&
    row.pendingReviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW
  );
}

export function isAwaitingReview(row: AdminCommunityTemplateRowDTO): boolean {
  return row.reviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW || isUpdateAwaitingReview(row);
}

/** Of the staged update if there is one. Never that of the live content in its place: it says nothing about the update. */
export function verdictUnderReview(row: AdminCommunityTemplateRowDTO): TemplateScanVerdict | null {
  return row.pendingReviewStatus === TemplateReviewStatusENUM.PENDING_REVIEW ? row.pendingScanVerdict : row.scanVerdict;
}
