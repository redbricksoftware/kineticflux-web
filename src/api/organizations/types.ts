/**
 * Frontend-only response shapes for the /organizations API. We mirror the
 * backend DTOs as plain interfaces because the shared-dto package exports
 * decorated classes (TypeORM/class-validator) we don't want at runtime in the
 * web bundle.
 */

export interface OrganizationSummary {
  organizationId: string;
  name: string;
  slug: string;
  isActive: boolean;
  /** Server-side count of active memberships. May be omitted by some endpoints. */
  memberCount: number;
  createdAt: string;
}

export interface OrganizationDetail extends OrganizationSummary {
  updatedAt: string;
  /** Phase 2 extension fields — UI accepts but doesn't surface yet. */
  runsMaxConcurrent?: number;
  runsPriorityTier?: string;
  /** Minimum gap in seconds between scheduled runs for this organization. */
  runsMinScheduleIntervalSeconds?: number;
  /** Emails notified when any flow in this org fails. Empty array = no recipients configured. */
  flowFailureContacts?: string[];
  /** Optional identifier linking this org to a record in an external system. */
  externalOrgId?: string | null;
}

// PaginatedEnvelope shared in @/api/lib/list-envelope (used by admin-users too).
export type { PaginatedEnvelope } from '@/api/lib/list-envelope';

export type OrgActiveFilter = 'true' | 'false' | undefined;

export interface ListOrgsParams {
  search?: string;
  page?: number;
  pageSize?: number;
  isActive?: OrgActiveFilter;
}

export interface CreateOrgPayload {
  name: string;
  slug?: string;
  /** An existing account. When it cannot be the owner, svc creates no organization (D12). */
  firstOwnerEmail?: string;
}

export interface UpdateOrgPayload {
  name?: string;
  slug?: string;
  isActive?: boolean;
  /** Emails notified when any flow in this org fails. Up to 20 addresses. */
  flowFailureContacts?: string[];
  /** Optional identifier linking this org to a record in an external system. Null clears the value. */
  externalOrgId?: string | null;
}
