import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';

/**
 * The set of run statuses from which a run will never transition again.
 * Used to stop polling and gate terminal-only UI.
 */
export const TERMINAL_STATUSES: ReadonlySet<RunStatusENUM> = new Set([
  RunStatusENUM.SUCCEEDED,
  RunStatusENUM.FAILED,
  RunStatusENUM.CANCELLED,
  RunStatusENUM.TIMED_OUT,
]);

/** True when the run has reached a terminal state and will not change further. */
export function isTerminalRunStatus(status: RunStatusENUM | undefined): boolean {
  return status !== undefined && TERMINAL_STATUSES.has(status);
}

/**
 * TanStack Query `refetchInterval` decision for run-list queries.
 * Returns 15 s while any run in the list is non-terminal, and a minute once all
 * have settled: a schedule, a webhook or somebody else can start another one at
 * any time (web-005-08). `false` when the list is not yet loaded.
 *
 * Guards against an envelope-shaped response (e.g. {items, nextCursor}) in
 * case the svc route ever migrates away from a bare array (web-07-F3).
 */
export function runsRefetchInterval(data: FlowRun[] | undefined): number | false {
  if (!Array.isArray(data)) return false;
  return data.some((r) => !isTerminalRunStatus(r.status)) ? 15_000 : 60_000;
}
