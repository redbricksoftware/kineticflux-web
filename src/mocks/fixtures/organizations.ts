export interface MockOrganization {
  organizationId: string;
  name: string;
  slug: string;
  isActive: boolean;
  runsMinScheduleIntervalSeconds?: number;
  createdAt: string;
  updatedAt: string;
}

export const ACME_ORG_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
export const GLOBEX_ORG_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

export const mockOrganizations: MockOrganization[] = [
  {
    organizationId: ACME_ORG_ID,
    name: 'Acme Corp',
    slug: 'acme-corp',
    isActive: true,
    runsMinScheduleIntervalSeconds: 900,
    createdAt: '2026-04-01T00:00:00Z',
    updatedAt: '2026-04-01T00:00:00Z',
  },
  {
    organizationId: GLOBEX_ORG_ID,
    name: 'Globex Inc.',
    slug: 'globex',
    isActive: true,
    runsMinScheduleIntervalSeconds: 900,
    createdAt: '2026-04-10T00:00:00Z',
    updatedAt: '2026-04-10T00:00:00Z',
  },
];

export function findOrgById(id: string): MockOrganization | undefined {
  return mockOrganizations.find((o) => o.organizationId === id);
}

export function findOrgBySlug(slug: string): MockOrganization | undefined {
  return mockOrganizations.find((o) => o.slug === slug);
}
