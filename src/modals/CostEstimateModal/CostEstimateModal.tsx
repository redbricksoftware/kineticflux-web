import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { useEstimateFlowCost } from '@/api/cost/useEstimateFlowCost';
import { useFlowSampleSizes } from '@/api/cost/useFlowSampleSizes';
import { CostEstimateForm } from './CostEstimateForm';
import type { CostEstimateFormSubmitArgs } from './CostEstimateForm';
import { CostEstimateResults } from './CostEstimateResults';

export interface CostEstimateViewProps {
  orgId: string;
  flowId: string;
  flowData: FlowGraph;
}

export function CostEstimateView({ orgId, flowId, flowData }: CostEstimateViewProps) {
  const { t } = useTranslation('common');
  const { data: prefill, isLoading: prefillLoading } = useFlowSampleSizes(orgId, flowId, true);
  const { mutate, data, missingSampleVertexIds, isPending, error } = useEstimateFlowCost();

  // Fire once on mount (after prefill resolves)
  const fired = useRef(false);
  const latestRef = useRef({ flowData, prefill });
  useEffect(() => {
    latestRef.current = { flowData, prefill };
  }, [flowData, prefill]);
  useEffect(() => {
    if (prefillLoading) return;
    if (fired.current) return;
    fired.current = true;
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

  function handleFormSubmit(args: CostEstimateFormSubmitArgs) {
    mutate({
      orgId,
      flowId,
      body: {
        flowData,
        sampleSizesByVertexId: args.sampleSizesByVertexId,
        iterationsByLoopVertexId: args.iterationsByLoopVertexId,
        expectedIterationsByAgentVertexId: args.expectedIterationsByAgentVertexId,
      },
    });
  }

  return (
    <div>
      {(prefillLoading || isPending) && (
        <p className="text-sm text-muted-foreground">{t('costEstimate.estimating')}</p>
      )}

      {!isPending && missingSampleVertexIds.length > 0 && (
        <div role="alert" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          {t('costEstimate.missingSampleData', {
            vertices: missingSampleVertexIds
              .map((id) => vertexLabelById[id] ?? id)
              .join(', '),
          })}
        </div>
      )}

      {!isPending && error != null && missingSampleVertexIds.length === 0 && (
        <div role="alert" className="rounded border border-red-500/40 bg-red-500/10 p-3 text-sm">
          {t('costEstimate.estimateError')}
        </div>
      )}

      {!isPending && data != null && (
        <>
          <CostEstimateResults
            orgId={orgId}
            data={data}
            prefill={prefill}
            vertexLabelById={vertexLabelById}
          />
          <CostEstimateForm
            perVertex={data.perVertex}
            prefill={prefill}
            vertexLabelById={vertexLabelById}
            onSubmit={handleFormSubmit}
          />
        </>
      )}
    </div>
  );
}
