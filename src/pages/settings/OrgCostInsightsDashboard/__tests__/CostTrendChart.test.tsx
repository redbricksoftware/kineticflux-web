import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/api/cost/useDailyUsageRollups', () => ({ useDailyUsageRollups: vi.fn() }));
vi.mock('@/api/credits/useCreditPolicy', () => ({ useCreditPolicy: vi.fn() }));

import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { createChartScene } from '@tanstack/charts';
import { renderChartSvg } from '@tanstack/charts/svg';
import { CostTrendChart } from '../CostTrendChart';
import * as trend from '../costTrendDefinition';
import { buildCostTrendDefinition, type CostTrendInput } from '../costTrendDefinition';

const rollupsMock = () => useDailyUsageRollups as unknown as ReturnType<typeof vi.fn>;
const policyMock = () => useCreditPolicy as unknown as ReturnType<typeof vi.fn>;

/** One day of the credit-denominated series. `micro` values are micro-credits. */
function day(date: string, llmMicro: string, flowComputeMicro: string) {
  return {
    date,
    totalCostCents: '0',
    eventCount: '0',
    llmCreditsMicro: llmMicro,
    flowComputeCreditsMicro: flowComputeMicro,
    totalCreditsMicro: String(BigInt(llmMicro) + BigInt(flowComputeMicro)),
  };
}

describe('CostTrendChart', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    policyMock().mockReturnValue({ data: undefined });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-02T12:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('counts the days without usage, and projects only days that are still to come (web-059-03)', () => {
    vi.setSystemTime(new Date('2026-05-20T12:00:00Z'));
    const build = vi.spyOn(trend, 'buildCostTrendDefinition');
    rollupsMock().mockReturnValue({
      data: { items: [day('2026-05-01', '100000000', '0'), day('2026-05-04', '100000000', '0')], from: '2026-05-01', to: '2026-06-01' },
      isLoading: false,
    });
    render(<CostTrendChart orgId="orgA" from="2026-05-01T00:00:00.000Z" to="2026-06-01T00:00:00.000Z" />);
    const input = build.mock.lastCall![0];
    expect(input.projectedRate).toBe(10);
    expect(input.projectedDates).toHaveLength(11);
    expect(input.projectedDates[0]).toBe('2026-05-21');
    expect(input.daily).toHaveLength(20);
    expect(input.daily[1]).toEqual({ date: '2026-05-02', llmCredits: 0, flowComputeCredits: 0 });
  });

  it('renders empty state when no rollups', () => {
    rollupsMock().mockReturnValue({ data: { items: [], from: 'F', to: 'T' }, isLoading: false });
    render(<CostTrendChart orgId="orgA" from="F" to="T" />);
    expect(screen.getByText(/no usage data/i)).toBeInTheDocument();
  });

  it('draws the chart, with a legend naming every series', () => {
    rollupsMock().mockReturnValue({
      data: {
        items: [day('2026-05-01', '1000000', '500000'), day('2026-05-02', '2000000', '250000')],
        from: '2026-05-01',
        to: '2026-06-01',
      },
      isLoading: false,
    });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    expect(screen.queryByText(/no usage data/i)).not.toBeInTheDocument();
    expect(screen.getByText('LLM')).toBeInTheDocument();
    expect(screen.getByText('Flow compute')).toBeInTheDocument();
    expect(screen.getByText('Projected')).toBeInTheDocument();
  });

  it('passes the daily velocity cap through to the chart, in credits', () => {
    rollupsMock().mockReturnValue({
      data: { items: [day('2026-05-01', '300000000', '0')], from: '2026-05-01', to: '2026-06-01' },
      isLoading: false,
    });
    policyMock().mockReturnValue({ data: { dailyCutoffCredits: '250' } });
    render(<CostTrendChart orgId="orgA" from="2026-05-01" to="2026-06-01" />);
    expect(screen.getByText('Daily cap')).toBeInTheDocument();
  });
});

describe('buildCostTrendDefinition', () => {
  const labels = { llm: 'LLM', flowCompute: 'Flow compute', projected: 'Projected', dailyCap: 'Daily cap', anomaly: 'Unusual day' };
  const input = (over: Partial<CostTrendInput> = {}): CostTrendInput => ({
    daily: [
      { date: '2026-05-01', llmCredits: 1, flowComputeCredits: 3 },
      { date: '2026-05-02', llmCredits: 2, flowComputeCredits: 4 },
    ],
    projectedDates: ['2026-05-03'],
    projectedRate: 5,
    anomalyDates: [],
    dailyCapCredits: null,
    labels,
    ...over,
  });
  const sceneOf = (over?: Partial<CostTrendInput>) =>
    createChartScene(buildCostTrendDefinition(input(over)), { width: 640, height: 256 });
  const svgOf = (over?: Partial<CostTrendInput>) =>
    renderChartSvg(sceneOf(over), { ariaLabel: 'chart', idPrefix: 't' });

  it('stacks flow compute on top of LLM so the two sum to the day', () => {
    const at = (series: string) => {
      const p = sceneOf().points.find((q) => q.groupLabel === series && q.xValue === '2026-05-02');
      if (!p) throw new Error(`no point for ${series}`);
      return p.y;
    };
    const y = sceneOf().scales.y;
    expect(at('LLM')).toBeCloseTo(y?.map(2) ?? NaN, 1);
    expect(at('Flow compute')).toBeCloseTo(y?.map(6) ?? NaN, 1);
  });

  it('keeps the projection outside the stack, only on future days', () => {
    const projected = sceneOf().points.filter((p) => p.groupLabel === 'Projected');
    expect(projected.map((p) => [p.xValue, p.yValue])).toEqual([['2026-05-03', 5]]);
  });

  // An org running pure-integration flows charges credits every day and zero
  // cents. It used to render a flat "$0.00" series.
  it('plots a flow-compute-only org', () => {
    const scene = sceneOf({ daily: [{ date: '2026-05-01', llmCredits: 0, flowComputeCredits: 3 }], projectedRate: 3 });
    expect(scene.points.find((p) => p.groupLabel === 'Flow compute')?.y).toBeCloseTo(scene.scales.y?.map(3) ?? NaN, 1);
  });

  it('draws the cap in red when it falls inside the usage axis', () => {
    const svg = svgOf({ dailyCapCredits: 5 });
    expect(svg).toContain('Daily cap');
    expect(svg).toContain('stroke="#dc2626"');
  });

  it('omits the cap when unset, or so high it would flatten the usage', () => {
    expect(svgOf()).not.toContain('Daily cap');
    expect(svgOf({ dailyCapCredits: 250 })).not.toContain('Daily cap');
  });

  it('labels anomalous days only', () => {
    expect(svgOf()).not.toContain('Unusual day');
    expect(svgOf({ anomalyDates: ['2026-05-02'] }).match(/Unusual day/g)).toHaveLength(1);
  });
});
