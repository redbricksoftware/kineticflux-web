import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { PAGE_HEADINGS, pageHeadingOf } from '../../e2e/live/helpers/pageHeadings';

/** The live RBAC suite is not part of this run, so a renamed title would only show there (web-024-02). */
const TITLES = {
  '/home': 'common:nav.home',
  '/flows': 'flows:page.title',
  '/logs': 'runs:page.title',
  '/quotes': 'runs:quotes.page.title',
  '/secrets': 'settings:secrets.page.title',
  '/organizations/o/settings/usage': 'settings:credits.meter.title',
  '/organizations/o/settings/agents': 'settings:agents.title',
  '/organizations/o/settings/vault': 'vault:page.title',
  '/organizations/o/settings/connectors': 'settings:connectors.page.title',
  '/organizations/o/settings/assist': 'settings:assist.orgConfig.page.title',
  '/organizations/o/admin/dependency-graph': 'admin:dependencyGraph.title',
  '/admin/users': 'admin:users.page.title',
  '/admin/organizations': 'admin:organizations.page.title',
  '/platform': 'platform:dashboard.title',
};

describe('the headings by which the live RBAC suite knows a page', () => {
  it('has a title here for each of them', () => {
    expect(Object.keys(TITLES)).toHaveLength(PAGE_HEADINGS.length);
  });

  it.each(Object.entries(TITLES))('%s has the title of the page', async (route, key) => {
    const [namespace, ...name] = key.split(':') as [string, string];
    await i18n.loadNamespaces(namespace);
    expect(pageHeadingOf(route)).toBe(i18n.t(name.join(':'), { ns: namespace, lng: 'en' }));
  });

  it('knows no page by accident', () => {
    expect(() => pageHeadingOf('/unknown')).toThrow(/PAGE_HEADINGS/);
  });
});
