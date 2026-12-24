import { useTranslation } from 'react-i18next';
import type {
  CostEstimateResponseDTO,
  CostEstimateSampleSizesDTO,
} from '@kineticflux/shared-dto/cost/cost-estimate.dto';
import { formatCostCeil2 } from '@kineticflux/shared-dto/utils/formatCost';
import { CostEstimator } from '@redbricksoftware/token-svc-ui';

export interface CostEstimateResultsProps {
  orgId: string;
  data: CostEstimateResponseDTO;
  prefill: CostEstimateSampleSizesDTO | undefined;
  vertexLabelById: Record<string, string>;
}

/**
 * Safely convert a server-supplied token count string to BigInt.
 * `BigInt()` throws a SyntaxError on any non-integer string (e.g. '1000.5',
 * scientific notation, or a garbled value). A bad value returns null so the
 * CostEstimator row is omitted rather than crashing the whole results panel.
 * See web-17-F1.
 */
function safeBigInt(value: string | null | undefined): bigint | null {
  if (value == null) return null;
  // Only accept strings that look like non-negative integers.
  if (!/^\d+$/.test(value.trim())) return null;
  try {
    return BigInt(value.trim());
  } catch {
    return null;
  }
}

/**
 * Safely format a cost value.  formatCostCeil2 throws on NaN/negative/non-finite
 * input; we guard here so a bad value from the server renders "—" instead of
 * crashing the entire results panel.
 */
function safeCost(value: number | string | null | undefined, unavailable: string): string {
  if (value === null || value === undefined) return unavailable;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return unavailable;
  try {
    return formatCostCeil2(n);
  } catch {
    return unavailable;
  }
}

export function CostEstimateResults({
  orgId,
  data,
  prefill,
  vertexLabelById,
}: CostEstimateResultsProps) {
  const { t } = useTranslation('common');

  const unavailable = t('costEstimate.unavailable');
  const perVertex = data.perVertex;
  const total = data.total;

  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('costEstimate.perRun')}</div>
        <div className="mt-1 rounded bg-muted px-3 py-2">
          <div className="text-lg font-semibold">
            {safeCost(total.lowUsd, unavailable)} – {safeCost(total.highUsd, unavailable)}
          </div>
          <div className="text-xs text-muted-foreground">
            {t('costEstimate.expectedRange', { expected: safeCost(total.expectedUsd, unavailable) })}
          </div>
        </div>

        <div className="mt-3 text-[10px] uppercase tracking-wide text-muted-foreground">
          {t('costEstimate.perVertex')}
        </div>
        <ul aria-label={t('costEstimate.perVertex')} className="mt-1 space-y-1">
          {perVertex.map((v) => {
            const inputTokensBigInt = safeBigInt(v.inputTokens ?? null);
            const outputTokensBigInt = safeBigInt(v.outputTokens ?? null);
            const hasBudgetCheckable =
              v.llmVendor != null &&
              v.resolvedModelId != null &&
              inputTokensBigInt != null &&
              outputTokensBigInt != null;
            return (
              <li key={v.vertexId} className="rounded bg-muted px-3 py-2 text-sm">
                <div className="flex items-center justify-between">
                  <span>{vertexLabelById[v.vertexId] ?? v.componentName}</span>
                  <span className="text-muted-foreground">{safeCost(v.highUsd, unavailable)}</span>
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
                        inputTokens: inputTokensBigInt,
                        outputTokens: outputTokensBigInt,
                      }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {(data.warnings.length ?? 0) > 0 && (
          <div className="mt-3 rounded border border-border bg-muted p-2 text-xs text-muted-foreground">
            {data.warnings.map((w) => (
              <div key={w}>{w}</div>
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
  );
}
