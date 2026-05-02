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
}

export interface PaginatedEnvelope<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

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
}

export interface UpdateOrgPayload {
  name?: string;
  slug?: string;
  isActive?: boolean;
}
