import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import {
  mockOrganizations,
  findOrgById,
  findOrgBySlug,
  type MockOrganization,
} from '../fixtures/organizations';
import { mockMemberships } from '../fixtures/memberships';
import {
  authError,
  callerHasPermissionForOrg,
  callerHasPlatformAdmin,
  callerHasSuperAdmin,
  requireBearer,
} from './_auth';

interface OrganizationSummaryResponse {
  organizationId: string;
  name: string;
  slug: string;
  isActive: boolean;
  memberCount: number;
  createdAt: string;
}

interface OrganizationDetailResponse extends OrganizationSummaryResponse {
  updatedAt: string;
}

function memberCountForOrg(orgId: string): number {
  return mockMemberships.filter((m) => m.organizationId === orgId && m.isActive).length;
}

function toOrgSummary(o: MockOrganization): OrganizationSummaryResponse {
  return {
    organizationId: o.organizationId,
    name: o.name,
    slug: o.slug,
    isActive: o.isActive,
    memberCount: memberCountForOrg(o.organizationId),
    createdAt: o.createdAt,
  };
}

function toOrgDetail(o: MockOrganization): OrganizationDetailResponse {
  return { ...toOrgSummary(o), updatedAt: o.updatedAt };
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return base || 'org';
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const organizationsHandlers = [
  http.get('/organizations', ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);

    const url = new URL(request.url);
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const isActiveParam = url.searchParams.get('isActive'); // 'true' | 'false' | null
    const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1);
    const pageSize = Math.max(
      1,
      Math.min(100, Number(url.searchParams.get('pageSize') ?? '20') || 20),
    );

    let filtered = mockOrganizations.slice();
    if (search) {
      filtered = filtered.filter(
        (o) => o.name.toLowerCase().includes(search) || o.slug.toLowerCase().includes(search),
      );
    }
    if (isActiveParam === 'true') filtered = filtered.filter((o) => o.isActive);
    else if (isActiveParam === 'false') filtered = filtered.filter((o) => !o.isActive);

    filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const total = filtered.length;
    const start = (page - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize).map(toOrgSummary);

    return HttpResponse.json({ items, total, page, pageSize });
  }),

  http.post('/organizations', async ({ request }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    if (!callerHasSuperAdmin(auth.sub)) {
      return HttpResponse.json(
        { message: 'Only SUPER_ADMIN can create organizations' },
        { status: 403 },
      );
    }
    const body = (await request.json()) as { name?: string; slug?: string };
    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      return HttpResponse.json({ message: 'Name is required' }, { status: 400 });
    }
    const slug = (body.slug?.trim() || slugify(body.name)).toLowerCase();
    if (findOrgBySlug(slug)) {
      return HttpResponse.json({ message: 'Slug already in use' }, { status: 409 });
    }
    const now = new Date().toISOString();
    const newOrg: MockOrganization = {
      organizationId: genId('o'),
      name: body.name.trim(),
      slug,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    mockOrganizations.push(newOrg);
    return HttpResponse.json(toOrgDetail(newOrg), { status: 201 });
  }),

  http.get('/organizations/:orgId', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    const org = findOrgById(orgId);
    if (!org) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const canRead =
      callerHasPlatformAdmin(auth.sub) ||
      callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.ORGANIZATION_READ);
    if (!canRead) return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    return HttpResponse.json(toOrgDetail(org));
  }),

  http.patch('/organizations/:orgId', async ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    const org = findOrgById(orgId);
    if (!org) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const canUpdate =
      callerHasPlatformAdmin(auth.sub) ||
      callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.ORGANIZATION_UPDATE);
    if (!canUpdate) return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });

    const body = (await request.json()) as {
      name?: string;
      slug?: string;
      isActive?: boolean;
    };
    if (typeof body.slug === 'string') {
      const nextSlug = body.slug.trim().toLowerCase();
      if (!nextSlug) {
        return HttpResponse.json({ message: 'Slug cannot be empty' }, { status: 400 });
      }
      const conflict = findOrgBySlug(nextSlug);
      if (conflict && conflict.organizationId !== orgId) {
        return HttpResponse.json({ message: 'Slug already in use' }, { status: 409 });
      }
      org.slug = nextSlug;
    }
    if (typeof body.name === 'string' && body.name.trim()) org.name = body.name.trim();
    if (typeof body.isActive === 'boolean') org.isActive = body.isActive;
    org.updatedAt = new Date().toISOString();
    return HttpResponse.json(toOrgDetail(org));
  }),

  http.delete('/organizations/:orgId', ({ request, params }) => {
    const auth = requireBearer(request);
    if (!auth.ok) return authError(auth);
    const orgId = String(params.orgId);
    const org = findOrgById(orgId);
    if (!org) return HttpResponse.json({ message: 'Not found' }, { status: 404 });
    const canDelete =
      callerHasSuperAdmin(auth.sub) ||
      callerHasPermissionForOrg(auth.sub, orgId, PermissionENUM.ORGANIZATION_DELETE);
    if (!canDelete) return HttpResponse.json({ message: 'Forbidden' }, { status: 403 });
    org.isActive = false;
    org.updatedAt = new Date().toISOString();
    return HttpResponse.json(toOrgDetail(org));
  }),
];
