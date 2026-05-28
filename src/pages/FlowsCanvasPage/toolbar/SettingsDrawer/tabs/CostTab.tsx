import { CostEstimateView } from '@/modals/CostEstimateModal';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';

export interface CostTabProps {
  orgId: string;
  flowId: string;
  flowData: FlowGraph;
}

export function CostTab(props: CostTabProps) {
  return <CostEstimateView {...props} />;
}
