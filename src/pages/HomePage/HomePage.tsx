import { useMemo } from 'react';
import { Link } from 'react-router';
import { Activity, AlertCircle, CheckCircle2, Workflow, ArrowRight, Send } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/dist/runs/flowRun.entity';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useListRuns } from '@/api/runs/useListRuns';
import { useListFlows } from '@/api/flows/useListFlows';
import { cn } from '@/lib/utils';

// ── Helpers ───────────────────────────────────────────────────────────────────

function relativeTime(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  const diffMs = Date.now() - d.getTime();
  const diffS = Math.floor(diffMs / 1000);
  if (diffS < 60) return `${diffS}s ago`;
  const diffM = Math.floor(diffS / 60);
  if (diffM < 60) return `${diffM}m ago`;
  const diffH = Math.floor(diffM / 60);
  if (diffH < 24) return `${diffH}h ago`;
  return d.toLocaleDateString();
}

function durationLabel(run: FlowRun): string {
  if (!run.startedAt) return '—';
  const end = run.finishedAt ? new Date(run.finishedAt) : new Date();
  const s = (end.getTime() - new Date(run.startedAt).getTime()) / 1000;
  return `${s.toFixed(1)}s`;
}

// ── Status badge ──────────────────────────────────────────────────────────────

const STATUS_STYLES: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'bg-amber-100  text-amber-700  dark:bg-amber-900/40  dark:text-amber-300',
  [RunStatusENUM.QUEUED]:    'bg-blue-100   text-blue-700   dark:bg-blue-900/40   dark:text-blue-300',
  [RunStatusENUM.SUCCEEDED]: 'bg-green-100  text-green-700  dark:bg-green-900/40  dark:text-green-300',
  [RunStatusENUM.FAILED]:    'bg-red-100    text-red-700    dark:bg-red-900/40    dark:text-red-300',
  [RunStatusENUM.TIMED_OUT]: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  [RunStatusENUM.CANCELLED]: 'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
};

function StatusBadge({ status }: { status: RunStatusENUM }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS_STYLES[status])}>
      {status.charAt(0) + status.slice(1).toLowerCase().replace('_', ' ')}
    </span>
  );
}

// ── Trigger badge ─────────────────────────────────────────────────────────────

const TRIGGER_STYLES: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:      'bg-cyan-100  text-cyan-700  dark:bg-cyan-900/40  dark:text-cyan-300',
  [RunTriggerENUM.API]:          'bg-blue-100  text-blue-700  dark:bg-blue-900/40  dark:text-blue-300',
  [RunTriggerENUM.SCHEDULE]:     'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  [RunTriggerENUM.MANUAL_UI]:    'bg-zinc-100  text-zinc-600  dark:bg-zinc-800     dark:text-zinc-400',
  [RunTriggerENUM.MANUAL_RERUN]: 'bg-zinc-100  text-zinc-600  dark:bg-zinc-800     dark:text-zinc-400',
  [RunTriggerENUM.MCP]:          'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
};

const TRIGGER_LABELS: Record<RunTriggerENUM, string> = {
  [RunTriggerENUM.WEBHOOK]:      'Webhook',
  [RunTriggerENUM.API]:          'API',
  [RunTriggerENUM.SCHEDULE]:     'Schedule',
  [RunTriggerENUM.MANUAL_UI]:    'Manual',
  [RunTriggerENUM.MANUAL_RERUN]: 'Rerun',
  [RunTriggerENUM.MCP]:          'MCP',
};

function TriggerBadge({ trigger }: { trigger: RunTriggerENUM }) {
  return (
    <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium', TRIGGER_STYLES[trigger])}>
      {TRIGGER_LABELS[trigger]}
    </span>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  accent?: 'default' | 'green' | 'red' | 'amber';
  to?: string;
}

function StatCard({ icon, label, value, accent = 'default', to }: StatCardProps) {
  const valueColor = {
    default: 'text-fg',
    green: 'text-green-600 dark:text-green-400',
    red: 'text-red-600 dark:text-red-400',
    amber: 'text-amber-600 dark:text-amber-400',
  }[accent];

  const body = (
    <>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-fg">
        {icon}
      </div>
      <div>
        <p className="text-xs text-muted-fg">{label}</p>
        <p className={cn('text-2xl font-semibold tabular-nums leading-none mt-0.5', valueColor)}>
          {value}
        </p>
      </div>
    </>
  );

  const baseCls = 'flex items-center gap-3 rounded-lg border border-border bg-card-bg p-4';

  if (to) {
    return (
      <Link
        to={to}
        className={cn(baseCls, 'transition-colors hover:border-primary/40 hover:bg-muted')}
      >
        {body}
      </Link>
    );
  }

  return <div className={baseCls}>{body}</div>;
}

// ── HomePage ──────────────────────────────────────────────────────────────────

export function HomePage() {
  const orgId = useActiveOrgId() ?? '';
  const { data: runs, isLoading: runsLoading } = useListRuns(orgId, 50);
  const { data: flows } = useListFlows(orgId);

  const stats = useMemo(() => {
    if (!runs) return { running: 0, failed: 0, succeeded: 0 };
    return {
      running:   runs.filter((r) => r.status === RunStatusENUM.RUNNING || r.status === RunStatusENUM.QUEUED).length,
      failed:    runs.filter((r) => r.status === RunStatusENUM.FAILED || r.status === RunStatusENUM.TIMED_OUT).length,
      succeeded: runs.filter((r) => r.status === RunStatusENUM.SUCCEEDED).length,
    };
  }, [runs]);

  const flowsById = useMemo(
    () => new Map((flows ?? []).map((f) => [f.flowId, f])),
    [flows],
  );

  const recentRuns = runs?.slice(0, 10) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8">

      {/* ── Stats row ── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard
          icon={<Activity size={18} />}
          label="Active runs"
          value={stats.running}
          accent={stats.running > 0 ? 'amber' : 'default'}
          to={`/logs?status=${RunStatusENUM.RUNNING},${RunStatusENUM.QUEUED}`}
        />
        <StatCard
          icon={<AlertCircle size={18} />}
          label="Errors"
          value={stats.failed}
          accent={stats.failed > 0 ? 'red' : 'default'}
          to={`/logs?status=${RunStatusENUM.FAILED},${RunStatusENUM.TIMED_OUT}`}
        />
        <StatCard
          icon={<CheckCircle2 size={18} />}
          label="Completed"
          value={stats.succeeded}
          accent={stats.succeeded > 0 ? 'green' : 'default'}
          to={`/logs?status=${RunStatusENUM.SUCCEEDED}`}
        />
        <StatCard
          icon={<Workflow size={18} />}
          label="Flows"
          value={flows?.length ?? '—'}
          to="/flows"
        />
      </div>

      {/* ── Agent chat placeholder ── */}
      <section>
        <div className="rounded-lg border border-border bg-card-bg p-6">
          <h2 className="mb-1 text-lg font-semibold text-fg">What should we get done?</h2>
          <p className="mb-4 text-sm text-muted-fg">
            A home-page agent will live here — ask it to create flows, run diagnostics, or summarise recent errors.
          </p>
          <div className="flex items-end gap-2 rounded-lg border border-border bg-muted p-3">
            <textarea
              disabled
              placeholder="Coming soon…"
              rows={2}
              className="flex-1 resize-none bg-transparent text-sm text-muted-fg placeholder:text-muted-fg focus:outline-none disabled:cursor-not-allowed"
            />
            <button
              disabled
              type="button"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg opacity-40 disabled:cursor-not-allowed"
            >
              <Send size={14} />
            </button>
          </div>
        </div>
      </section>

      {/* ── Recent runs ── */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-fg">Recent runs</h2>
          <Link
            to="/logs"
            className="flex items-center gap-1 text-xs text-muted-fg hover:text-fg"
          >
            View all <ArrowRight size={12} />
          </Link>
        </div>

        <div className="overflow-hidden rounded-lg border border-border bg-card-bg">
          {runsLoading && (
            <p className="px-4 py-6 text-sm text-muted-fg">Loading…</p>
          )}
          {!runsLoading && recentRuns.length === 0 && (
            <p className="px-4 py-6 text-sm text-muted-fg">No runs yet.</p>
          )}
          {!runsLoading && recentRuns.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted text-left text-xs font-medium text-muted-fg">
                  <th className="px-4 py-2.5">Flow</th>
                  <th className="px-4 py-2.5">Started</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Trigger</th>
                  <th className="px-4 py-2.5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((run, i) => {
                  const flow = flowsById.get(run.flowId);
                  return (
                    <tr
                      key={run.flowRunId}
                      className={cn(
                        'border-b border-border last:border-0 transition-colors hover:bg-muted',
                        i % 2 === 1 ? 'bg-muted/40' : '',
                      )}
                    >
                      <td className="px-4 py-2.5 font-medium text-fg">
                        {flow ? (
                          <Link to={`/flows/${flow.flowId}`} className="hover:underline">
                            {flow.name}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs text-muted-fg">{run.flowId.slice(0, 8)}…</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-muted-fg">{relativeTime(run.enqueuedAt)}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={run.status} /></td>
                      <td className="px-4 py-2.5"><TriggerBadge trigger={run.triggeredBy} /></td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-muted-fg">{durationLabel(run)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

    </div>
  );
}
