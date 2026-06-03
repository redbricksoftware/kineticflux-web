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
 * Returns 15 s while any run in the list is non-terminal, `false` once all
 * have settled (or when the list is not yet loaded).
 */
export function runsRefetchInterval(data: FlowRun[] | undefined): number | false {
  return (data?.some((r) => !isTerminalRunStatus(r.status)) ?? false) ? 15_000 : false;
}
