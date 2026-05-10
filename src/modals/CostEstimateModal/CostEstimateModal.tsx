import { useEffect, useMemo, useRef } from 'react';
// Note: `data.perVertex` arrives pre-sorted by `highUsd` descending from the
// server (see svc/src/cost/cost-estimator.service.ts). We render in the order
// the server provided so we don't pay for a redundant client-side sort.
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { formatCostCeil2 } from '@kineticflux/shared-dto/dist/shared/utils/formatCost';
import { CostEstimator } from '@kineticflux/token-svc-ui';
import { useEstimateFlowCost } from '@/api/cost/useEstimateFlowCost';
import { useFlowSampleSizes } from '@/api/cost/useFlowSampleSizes';

export interface CostEstimateModalProps {
  orgId: string;
  flowId: string;
  flowData: FlowGraph;
  onClose: () => void;
}

export function CostEstimateModal({ orgId, flowId, flowData, onClose }: CostEstimateModalProps) {
  const { data: prefill, isLoading: prefillLoading } = useFlowSampleSizes(orgId, flowId, true);
  const { mutate, data, missingSampleVertexIds, isPending, error } = useEstimateFlowCost();

  // Auto-fire estimate once prefill finishes loading. `mutate` is a stable
  // reference per TanStack Query (`useMutation().mutate` is the same fn
  // identity across renders), so listing it in deps doesn't retrigger. We
  // refire on (prefillLoading, orgId, flowId, mutate); flowData and prefill
  // are read through a ref so live canvas edits don't re-estimate while the
  // modal is open — the user can dismiss + reopen for a fresh estimate.
  const latestRef = useRef({ flowData, prefill });
  useEffect(() => {
    latestRef.current = { flowData, prefill };
  }, [flowData, prefill]);
  useEffect(() => {
    if (prefillLoading) return;
    const { flowData: fd, prefill: pf } = latestRef.current;
    mutate({
      orgId,
      flowId,
      body: { flowData: fd, sampleSizesByVertexId: pf?.sampleSizesByVertexId ?? {} },
    });
  }, [prefillLoading, orgId, flowId, mutate]);

  /** Map node id → display label (falls back to data.title then node.id). */
  const vertexLabelById = useMemo(() => {
    const m: Record<string, string> = {};
    for (const node of flowData.nodes ?? []) {
      const nodeData = node.data as Record<string, unknown> | null;
      const label =
        (typeof nodeData?.label === 'string' && nodeData.label) ||
        (typeof nodeData?.title === 'string' && nodeData.title) ||
        node.id;
      m[node.id] = String(label);
    }
    return m;
  }, [flowData]);

  const perVertex = data?.perVertex ?? [];
  const total = data?.total;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cost-estimate-modal-title"
    >
      <div className="w-[640px] rounded-lg bg-background p-5 shadow-lg">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <h2 id="cost-estimate-modal-title" className="text-lg font-semibold">
            Cost estimate
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {/* Loading state */}
        {(prefillLoading || isPending) && (
          <p className="text-sm text-muted-foreground">Estimating…</p>
        )}

        {/* Missing sample data warning */}
        {!isPending && missingSampleVertexIds.length > 0 && (
          <div
            role="alert"
            className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
          >
            Provide sample data for:{' '}
            {missingSampleVertexIds.map((id) => vertexLabelById[id] ?? id).join(', ')}
          </div>
        )}

        {/* Generic error */}
        {!isPending && error != null && missingSampleVertexIds.length === 0 && (
          <div role="alert" className="rounded border border-red-500/40 bg-red-500/10 p-3 text-sm">
            Could not compute estimate.
          </div>
        )}

        {/* Results */}
        {!isPending && total != null && (
          <div className="grid grid-cols-2 gap-4">
            {/* Left column: totals + per-vertex breakdown */}
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Per run
              </div>
              <div className="mt-1 rounded bg-muted px-3 py-2">
                <div className="text-lg font-semibold">
                  {formatCostCeil2(total.lowUsd)} – {formatCostCeil2(total.highUsd)}
                </div>
                <div className="text-xs text-muted-foreground">
                  expected ~{formatCostCeil2(total.expectedUsd)}
                </div>
              </div>

              <div className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">
                Per vertex
              </div>
              <ul aria-label="Per vertex" className="mt-1 space-y-1">
                {perVertex.map((v) => {
                  const hasBudgetCheckable =
                    v.llmVendor != null &&
                    v.resolvedModelId != null &&
                    v.inputTokens != null &&
                    v.outputTokens != null;
                  return (
                    <li key={v.vertexId} className="rounded bg-muted px-3 py-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span>{vertexLabelById[v.vertexId] ?? v.componentName}</span>
                        <span className="text-muted-foreground">{formatCostCeil2(v.highUsd)}</span>
                      </div>
                      {v.resolvedModelId != null && (
                        <div className="text-[10px] text-muted-foreground">{v.resolvedModelId}</div>
                      )}
                      {hasBudgetCheckable && (
                        <div className="mt-2">
                          <CostEstimator
                            orgId={orgId}
                            llm={v.llmVendor!}
                            model={v.resolvedModelId!}
                            estimate={{
                              inputTokens: BigInt(v.inputTokens!),
                              outputTokens: BigInt(v.outputTokens!),
                            }}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {(data?.warnings.length ?? 0) > 0 && (
                <div className="mt-3 rounded border border-border bg-muted p-2 text-xs text-muted-foreground">
                  {data?.warnings.map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                </div>
              )}
            </div>

            {/* Right column: sample data provenance */}
            <div>
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                Sample data
              </div>
              <div className="mt-1 rounded bg-muted px-3 py-2 text-xs">
                {prefill?.sourcedFromRunId != null ? (
                  <>
                    From run{' '}
                    <span className="font-mono">{prefill.sourcedFromRunId.slice(0, 8)}</span>
                  </>
                ) : (
                  'Not provided yet'
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
