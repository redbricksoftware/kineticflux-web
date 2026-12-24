import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Loader2, RotateCcw } from 'lucide-react';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { rerunRun } from '@/api/runs';
import { useRun } from '@/api/runs/useRun';
import { deriveRerunActions } from '@/api/runs/deriveRerunActions';
import { reportError } from '@/lib/reportError';
import { IconButton } from '@/components/ui';
import { tellRerunRefused } from '@/components/runs/rerunRefused';
import { RerunMenu, type RerunRequestBody } from '@/components/runs/RerunMenu';

export interface RowRerunButtonProps {
  run: FlowRun;
  orgId: string;
}

/**
 * Row-level rerun trigger for LogsPage (spec 2026-07-18-rerun-ux §web "Logs
 * page"). Unlike RunInspectHeader (which already has the run detail loaded),
 * list rows only carry the summary FlowRun — `rerunOptions` is a run-detail-only
 * projection (WEB-ARCH-003) — so this defers the run-detail fetch until the
 * user actually clicks, instead of eagerly loading it for every row on the page.
 */
export function RowRerunButton({ run, orgId }: RowRerunButtonProps) {
  const { t } = useTranslation(['runs', 'common']);
  const navigate = useNavigate();
  const [triggered, setTriggered] = useState(false);
  const [rerunning, setRerunning] = useState(false);

  // Query is disabled (no fetch) until `triggered` — passing '' as the id
  // keeps useRun's own `enabled` gate off without needing a second flag.
  const { data: detail, isFetching, isError } = useRun(orgId, triggered ? run.flowRunId : '');
  const actions = detail ? deriveRerunActions(detail.rerunOptions) : null;

  useEffect(() => {
    if (!triggered || isFetching) return;
    if (isError) {
      // Synthetic (not an API error) — summaryOverride so the toast is
      // localized instead of leaking summarizeError's raw-message fallback.
      reportError({
        id: 'rerun-row-preflight',
        boundary: 'run',
        error: new Error('Failed to load rerun options'),
        summaryOverride: t('runs:rerun.preflightError'),
      });
      // Reverts the icon so the user can retry — this is reacting to the
      // query settling (an external system), not deriving render-time state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTriggered(false);
      return;
    }
    if (detail && !actions) {
      // Preflight resolved but the run is no longer rerunnable (e.g. the flow
      // was deleted after the list loaded) — deterministic ineligibility, NOT
      // a fetch failure, so it gets its own copy: "Please try again" is
      // misleading when a retry would resolve to the exact same answer.
      reportError({
        id: 'rerun-row-ineligible',
        boundary: 'run',
        error: new Error('Run is no longer eligible for rerun'),
        summaryOverride: t('runs:rerun.notRerunnable'),
      });
      setTriggered(false);
    }
  }, [triggered, isFetching, isError, detail, actions, t]);

  async function handleRerun(body: RerunRequestBody) {
    setRerunning(true);
    try {
      const { flowRunId } = await rerunRun(orgId, run.flowRunId, body);
      navigate(`/organizations/${orgId}/runs/${flowRunId}/inspect`);
    } catch (err) {
      tellRerunRefused('rerun-row-fire', err, body, t, (again) => void handleRerun(again));
      setRerunning(false);
    }
  }

  if (triggered && actions) {
    return (
      // Wrapper only exists to absorb the click before it reaches the row's
      // own onClick (row navigation) — mirrors the other action-cell siblings.
      <span onClick={(e) => e.stopPropagation()}>
        <RerunMenu actions={actions} busy={rerunning} onRerun={(body) => void handleRerun(body)} />
      </span>
    );
  }

  const loading = triggered && (isFetching || !detail);

  return (
    <IconButton
      aria-label={t('runs:rerun.rowAction')}
      title={t('runs:rerun.rowAction')}
      disabled={loading}
      onClick={(e) => {
        e.stopPropagation();
        setTriggered(true);
      }}
    >
      {loading ? (
        <Loader2 data-slot="icon" size={14} className="animate-spin" />
      ) : (
        <RotateCcw data-slot="icon" size={14} />
      )}
    </IconButton>
  );
}
