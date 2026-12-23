import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { PlatformCostUsagePage } from './PlatformCostUsagePage';

const org = { organizationId: 'o-1', organizationName: 'Some', spend24hCents: '100', spend7dCents: '700', eventCount7d: '9', computeMs24h: '0', computeMs7d: '0', lastEventAt: null, unknownCostEventCount24h: '2', unknownCostEventCount7d: '3' };
const unpriced = { ...org, organizationId: 'o-2', organizationName: 'Unpriced', spend24hCents: '0', spend7dCents: '0', unknownCostEventCount24h: '1', unknownCostEventCount7d: '1' };
const { unknownCostEventCount24h: _a, unknownCostEventCount7d: _b, ...older } = { ...org, organizationId: 'o-3', organizationName: 'Older' };

it('names the events whose cost is unknown beside every amount, and shows no 0 for them (D100)', async () => {
  server.use(http.get('*/platform/cost-usage', () =>
    HttpResponse.json({ kpi: { totalSpend24hCents: '200', totalComputeMs24h: '0', activeOrgs24h: 3 }, orgs: [org, unpriced, older], topSpenders: [org], snapshotAt: '2026-12-23T10:00:00.000Z' })));
  renderWithProviders(<PlatformCostUsagePage />);
  const row = async (name: string) => [...(await screen.findByRole('row', { name: new RegExp(`^${name}`) })).querySelectorAll('td')].slice(1, 3).map((td) => td.textContent);
  expect(await row('Some')).toEqual(['$1.002 events with unknown cost', '$7.003 events with unknown cost']);
  expect(await row('Unpriced')).toEqual(['Cost unknown1 event with unknown cost', 'Cost unknown1 event with unknown cost']);
  expect(await row('Older')).toEqual(['$1.00', '$7.00']);
  expect(screen.getByText('Spend (24h)', { selector: 'p' }).parentElement).toHaveTextContent('$2.003 events with unknown cost');
  expect(screen.getByRole('list')).toHaveTextContent('$7.003 events with unknown cost');
});
