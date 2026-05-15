import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { formatCostCeil2 } from '@kineticflux/shared-dto/dist/shared/utils/formatCost';
import { CostEstimator } from '@kineticflux/token-svc-ui';
import { useEstimateFlowCost } from '@/api/cost/useEstimateFlowCost';
import { useFlowSampleSizes } from '@/api/cost/useFlowSampleSizes';

export interface CostEstimateViewProps {
  orgId: string;
  flowId: string;
  flowData: FlowGraph;
}

export function CostEstimateView({ orgId, flowId, flowData }: CostEstimateViewProps) {
  const { t } = useTranslation('common');
  const { data: prefill, isLoading: prefillLoading } = useFlowSampleSizes(orgId, flowId, true);
  const { mutate, data, missingSampleVertexIds, isPending, error } = useEstimateFlowCost();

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
    <div>
      {(prefillLoading || isPending) && (
        <p className="text-sm text-muted-foreground">{t('costEstimate.estimating')}</p>
      )}

      {!isPending && missingSampleVertexIds.length > 0 && (
        <div role="alert" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t('costEstimate.missingSampleData', { vertices: missingSampleVertexIds.map((id) => vertexLabelById[id] ?? id).join(', ') })}
        </div>
      )}

      {!isPending && error != null && missingSampleVertexIds.length === 0 && (
        <div role="alert" className="rounded border border-red-500/40 bg-red-500/10 p-3 text-sm">
          {t('costEstimate.estimateError')}
        </div>
      )}

      {!isPending && total != null && (
        <div className="grid grid-cols-1 gap-4">
          <div>
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('costEstimate.perRun')}</div>
            <div className="mt-1 rounded bg-muted px-3 py-2">
              <div className="text-lg font-semibold">
                {formatCostCeil2(total.lowUsd)} – {formatCostCeil2(total.highUsd)}
              </div>
              <div className="text-xs text-muted-foreground">
                {t('costEstimate.expectedRange', { expected: formatCostCeil2(total.expectedUsd) })}
              </div>
            </div>

            <div className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">
              {t('costEstimate.perVertex')}
            </div>
            <ul aria-label={t('costEstimate.perVertex')} className="mt-1 space-y-1">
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

            <div className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">
              {t('costEstimate.sampleData')}
            </div>
            <div className="mt-1 rounded bg-muted px-3 py-2 text-xs">
              {prefill?.sourcedFromRunId != null ? (
                t('costEstimate.sampleFromRun', { runId: prefill.sourcedFromRunId.slice(0, 8) })
              ) : (
                t('costEstimate.noSampleData')
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
