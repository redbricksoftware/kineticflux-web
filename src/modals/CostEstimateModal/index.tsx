import { CostEstimateView, type CostEstimateViewProps } from './CostEstimateModal';

export { CostEstimateView, type CostEstimateViewProps };

// Backward-compat wrapper so FlowsCanvasPage still compiles until Task 7
// strips the canvas mount. Deleted in Task 7.

export interface CostEstimateModalProps extends CostEstimateViewProps {
  onClose: () => void;
}

export function CostEstimateModal({ onClose, ...rest }: CostEstimateModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cost-estimate-modal-title"
    >
      <div className="w-[640px] rounded-lg bg-background p-5 shadow-lg">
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
        <CostEstimateView {...rest} />
      </div>
    </div>
  );
}
