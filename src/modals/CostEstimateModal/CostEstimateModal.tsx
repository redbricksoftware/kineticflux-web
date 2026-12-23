import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CostEstimateVertexDTO } from '@kineticflux/shared-dto/cost/cost-estimate.dto';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { useEstimateFlowCost } from '@/api/cost/useEstimateFlowCost';
import { useManifests } from '@/hooks/useComponentManifests';
import type { ComponentCostContractDTO } from '@kineticflux/shared-dto/cost/component-cost-contract.dto';
import { useFlowSampleSizes } from '@/api/cost/useFlowSampleSizes';
import { Banner } from '@/components/ui';
import { CostEstimateForm } from './CostEstimateForm';
import type { CostEstimateFormSubmitArgs } from './CostEstimateForm';
import { CostEstimateResults } from './CostEstimateResults';

export interface CostEstimateViewProps {
  orgId: string;
  flowId: string;
  flowData: FlowGraph;
}

const NO_VERTICES: CostEstimateVertexDTO[] = [];

/** Whether svc reads a sample size of such a step. It knows the output size of all others. */
function takesSampleSize(contract: ComponentCostContractDTO | undefined): boolean {
  if (contract === undefined || contract.kind === 'llmHandle' || contract.kind === 'loop') return false;
  return contract.kind === 'agent' || contract.kind === 'llmCall' || contract.outputSize.kind === 'unknown';
}

export function CostEstimateView({ orgId, flowId, flowData }: CostEstimateViewProps) {
  const { t } = useTranslation('common');
  const { data: prefill, isLoading: prefillLoading } = useFlowSampleSizes(orgId, flowId, true);
  const { mutate, data, missingSampleVertexIds, isPending, error } = useEstimateFlowCost();
  // While another estimate is made, and when it fails, `data` is undefined. The form stays, with what was typed in it.
  const [lastData, setLastData] = useState(data);
  if (data !== undefined && data !== lastData) setLastData(data);
  const [answered, setAnswered] = useState(false);
  if (!answered && (data !== undefined || error != null)) setAnswered(true);
  const results = isPending ? lastData : data;

  const manifests = useManifests(orgId);
  const sampleVertexIds = useMemo(() => {
    const isMissing = new Set(missingSampleVertexIds);
    return (flowData.nodes ?? []).flatMap(({ id, data: nodeData }) => {
      const componentId = (nodeData as { componentId?: unknown } | null)?.componentId;
      const contract = typeof componentId === 'string' ? manifests.get(componentId)?.costContract : undefined;
      return isMissing.has(id) || takesSampleSize(contract) ? [id] : [];
    });
  }, [flowData, manifests, missingSampleVertexIds]);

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
        <Banner intent="warning" role="alert">
          {t('costEstimate.missingSampleData', {
            vertices: missingSampleVertexIds
              .map((id) => vertexLabelById[id] ?? id)
              .join(', '),
          })}
        </Banner>
      )}

      {!isPending && error != null && missingSampleVertexIds.length === 0 && (
        <Banner intent="danger" role="alert">
          {t('costEstimate.estimateError')}
        </Banner>
      )}

      {results != null && (
        <div aria-busy={isPending}>
          <CostEstimateResults
            orgId={orgId}
            data={results}
            prefill={prefill}
            vertexLabelById={vertexLabelById}
          />
        </div>
      )}
      {answered && (
        <CostEstimateForm
          perVertex={lastData?.perVertex ?? NO_VERTICES}
          sampleVertexIds={sampleVertexIds}
          needsSample={missingSampleVertexIds.length > 0}
          failed={error != null}
          busy={isPending}
          prefill={prefill}
          vertexLabelById={vertexLabelById}
          onSubmit={handleFormSubmit}
        />
      )}
    </div>
  );
}
