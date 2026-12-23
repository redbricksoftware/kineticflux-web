import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { isTerminalVertexResultStatus, type FlowRunVertexResultRow } from '@/api/runs/useVertexResults';
import { loopItemOf } from './useRunSnapshot';

const FAILED: ReadonlySet<VertexResultStatusENUM> = new Set([
  VertexResultStatusENUM.FAILED,
  VertexResultStatusENUM.FAILED_HANDLED,
  VertexResultStatusENUM.TIMED_OUT,
]);

/**
 * How many items a loop had, and of how many there are rows. A nested loop runs once
 * for each item around it: its rows tell the items of one pass, so these are added up.
 */
export function loopItemsOf(rows: readonly FlowRunVertexResultRow[]): { total: number; seen: number } {
  const seen = new Set<string>();
  const totalOfPass = new Map<string, number>();
  for (const r of rows) {
    const item = loopItemOf(r);
    if (item === null) continue;
    seen.add(item);
    const pass = item.split('.').slice(0, -1).join('.');
    totalOfPass.set(pass, Math.max(totalOfPass.get(pass) ?? 0, r.iterationTotal ?? 0));
  }
  const total = [...totalOfPass.values()].reduce((sum, n) => sum + n, 0);
  return { total: Math.max(total, seen.size), seen: seen.size };
}

/** 'incomplete': nothing has failed, but not everything is known to have passed. */
export type LoopStatus = 'passed' | 'failed' | 'cancelled' | 'incomplete';

/**
 * @param own - the rows of the loop step itself: more than one if it is inside another loop
 * @param capped - there are rows that svc did not send
 */
export function loopStatusOf(
  body: readonly FlowRunVertexResultRow[],
  own: readonly FlowRunVertexResultRow[],
  capped: boolean,
): { status: LoopStatus; failedCount: number } {
  const failedCount = body.filter((r) => FAILED.has(r.status)).length;
  const all = [...body, ...own];
  const { total, seen } = loopItemsOf(body);
  const status = all.some((r) => FAILED.has(r.status))
    ? 'failed'
    : all.some((r) => r.status === VertexResultStatusENUM.CANCELLED)
      ? 'cancelled'
      : capped || seen < total || all.some((r) => !isTerminalVertexResultStatus(r.status))
        ? 'incomplete'
        : 'passed';
  return { status, failedCount };
}
