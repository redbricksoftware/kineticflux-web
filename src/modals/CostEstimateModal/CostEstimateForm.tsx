import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CostEstimateVertexDTO,
  CostEstimateSampleSizesDTO,
} from '@kineticflux/shared-dto/dist/cost/cost-estimate.dto';

export interface CostEstimateFormSubmitArgs {
  sampleSizesByVertexId: Record<string, number>;
  iterationsByLoopVertexId: Record<string, number>;
  expectedIterationsByAgentVertexId: Record<string, number>;
}

export interface CostEstimateFormProps {
  perVertex: CostEstimateVertexDTO[];
  prefill: CostEstimateSampleSizesDTO | undefined;
  vertexLabelById: Record<string, string>;
  onSubmit: (args: CostEstimateFormSubmitArgs) => void;
}

export function CostEstimateForm({
  perVertex,
  prefill,
  vertexLabelById,
  onSubmit,
}: CostEstimateFormProps) {
  const { t } = useTranslation('common');

  // Override state maps — only entries explicitly set by the user
  const [sampleOverrides, setSampleOverrides] = useState<Record<string, number>>({});
  const [loopOverrides, setLoopOverrides] = useState<Record<string, number>>({});
  const [agentOverrides, setAgentOverrides] = useState<Record<string, number>>({});

  const dirty =
    Object.keys(sampleOverrides).length > 0 ||
    Object.keys(loopOverrides).length > 0 ||
    Object.keys(agentOverrides).length > 0;

  // Vertices that have a sample-size field (all vertices that appear in perVertex
  // and have an entry in prefill.sampleSizesByVertexId or a llmVendor)
  const sampleSizeVertices = useMemo(
    () =>
      perVertex.filter(
        (v) =>
          prefill?.sampleSizesByVertexId[v.vertexId] != null || v.llmVendor != null,
      ),
    [perVertex, prefill],
  );

  // Loop vertices: those with loopIterationsUsed defined
  const loopVertices = useMemo(
    () => perVertex.filter((v) => v.loopIterationsUsed != null || v.loopIterationsSource != null),
    [perVertex],
  );

  // Agent vertices: those with agentExpectedIterations or agentMaxIterations
  const agentVertices = useMemo(
    () =>
      perVertex.filter(
        (v) => v.agentExpectedIterations != null || v.agentMaxIterations != null,
      ),
    [perVertex],
  );

  const totalFieldCount =
    sampleSizeVertices.length + loopVertices.length + agentVertices.length;

  const handleReset = useCallback(() => {
    setSampleOverrides({});
    setLoopOverrides({});
    setAgentOverrides({});
  }, []);

  const handleSubmit = useCallback(() => {
    const mergedSampleSizes: Record<string, number> = {
      ...(prefill?.sampleSizesByVertexId ?? {}),
      ...sampleOverrides,
    };
    onSubmit({
      sampleSizesByVertexId: mergedSampleSizes,
      iterationsByLoopVertexId: loopOverrides,
      expectedIterationsByAgentVertexId: agentOverrides,
    });
  }, [prefill, sampleOverrides, loopOverrides, agentOverrides, onSubmit]);

  const handleSampleChange = useCallback(
    (vertexId: string, rawValue: string) => {
      const parsed = parseInt(rawValue, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        setSampleOverrides((prev) => ({ ...prev, [vertexId]: parsed }));
      }
    },
    [],
  );

  const handleLoopChange = useCallback(
    (vertexId: string, rawValue: string) => {
      const parsed = parseInt(rawValue, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        setLoopOverrides((prev) => ({ ...prev, [vertexId]: parsed }));
      }
    },
    [],
  );

  const handleAgentChange = useCallback(
    (vertexId: string, rawValue: string) => {
      const parsed = parseInt(rawValue, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        setAgentOverrides((prev) => ({ ...prev, [vertexId]: parsed }));
      }
    },
    [],
  );

  function sourceHint(source: CostEstimateVertexDTO['loopIterationsSource']): string {
    if (source === 'override') return t('costEstimate.form.prefillHint', { value: '' }).trim();
    if (source === 'sample') return t('costEstimate.form.sampledHint');
    if (source === 'default') return t('costEstimate.form.defaultHint');
    return '';
  }

  return (
    <details className="mt-3">
      <summary className="cursor-pointer select-none text-xs text-muted-foreground hover:text-foreground">
        {t('costEstimate.form.adjustInputs')}
        {totalFieldCount > 0 && (
          <span className="ml-1 text-[10px] opacity-60">
            ({t('costEstimate.form.fieldCount', { count: totalFieldCount })})
          </span>
        )}
      </summary>

      <div className="mt-3 space-y-4">
        {/* Sample size overrides */}
        {sampleSizeVertices.length > 0 && (
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              {t('costEstimate.form.sampleSizeChars')}
            </div>
            <div className="space-y-1">
              {sampleSizeVertices.map((v) => {
                const prefillValue = prefill?.sampleSizesByVertexId[v.vertexId];
                const currentValue = sampleOverrides[v.vertexId] ?? prefillValue ?? 0;
                return (
                  <div key={v.vertexId} className="flex items-center gap-2">
                    <label
                      htmlFor={`sample-${v.vertexId}`}
                      className="min-w-0 flex-1 truncate text-sm"
                    >
                      {vertexLabelById[v.vertexId] ?? v.componentName}
                    </label>
                    <div className="flex flex-col items-end">
                      <input
                        id={`sample-${v.vertexId}`}
                        type="number"
                        min={0}
                        value={currentValue}
                        onChange={(e) => handleSampleChange(v.vertexId, e.target.value)}
                        className="w-24 rounded border border-border bg-background px-2 py-1 text-right text-sm"
                        aria-label={t('costEstimate.form.sampleSizeChars')}
                      />
                      {prefillValue != null && (
                        <span className="text-[10px] text-muted-foreground">
                          {t('costEstimate.form.prefillHint', { value: prefillValue })}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Loop iteration overrides */}
        {loopVertices.length > 0 && (
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              {t('costEstimate.form.loopIterations')}
            </div>
            <div className="space-y-1">
              {loopVertices.map((v) => {
                const prefillCount =
                  prefill?.sampleArrayLengthsByLoopVertexId?.[v.vertexId] ??
                  v.loopIterationsUsed ??
                  1;
                const currentValue = loopOverrides[v.vertexId] ?? prefillCount;
                return (
                  <div key={v.vertexId} className="flex items-center gap-2">
                    <label
                      htmlFor={`loop-${v.vertexId}`}
                      className="min-w-0 flex-1 truncate text-sm"
                    >
                      {vertexLabelById[v.vertexId] ?? v.componentName}
                    </label>
                    <div className="flex flex-col items-end">
                      <input
                        id={`loop-${v.vertexId}`}
                        type="number"
                        min={0}
                        value={currentValue}
                        onChange={(e) => handleLoopChange(v.vertexId, e.target.value)}
                        className="w-24 rounded border border-border bg-background px-2 py-1 text-right text-sm"
                        aria-label={t('costEstimate.form.loopIterations')}
                      />
                      {v.loopIterationsSource != null && (
                        <span className="text-[10px] text-muted-foreground">
                          {sourceHint(v.loopIterationsSource)}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Agent iteration overrides */}
        {agentVertices.length > 0 && (
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">
              {agentVertices.some((v) => v.agentMaxIterations != null)
                ? t('costEstimate.form.agentIterationsMax', {
                    max: agentVertices.find((v) => v.agentMaxIterations != null)
                      ?.agentMaxIterations,
                  })
                : t('costEstimate.form.agentIterations')}
            </div>
            <div className="space-y-1">
              {agentVertices.map((v) => {
                const prefillIterations = v.agentExpectedIterations ?? 1;
                const currentValue = agentOverrides[v.vertexId] ?? prefillIterations;
                const maxIterations = v.agentMaxIterations;
                return (
                  <div key={v.vertexId} className="flex items-center gap-2">
                    <label
                      htmlFor={`agent-${v.vertexId}`}
                      className="min-w-0 flex-1 truncate text-sm"
                    >
                      {vertexLabelById[v.vertexId] ?? v.componentName}
                    </label>
                    <div className="flex flex-col items-end">
                      <input
                        id={`agent-${v.vertexId}`}
                        type="number"
                        min={1}
                        max={maxIterations ?? undefined}
                        value={currentValue}
                        onChange={(e) => handleAgentChange(v.vertexId, e.target.value)}
                        className="w-24 rounded border border-border bg-background px-2 py-1 text-right text-sm"
                        aria-label={
                          maxIterations != null
                            ? t('costEstimate.form.agentIterationsMax', { max: maxIterations })
                            : t('costEstimate.form.agentIterations')
                        }
                      />
                      {v.agentExpectedIterations != null && (
                        <span className="text-[10px] text-muted-foreground">
                          {t('costEstimate.form.prefillHint', {
                            value: v.agentExpectedIterations,
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleReset}
            className="rounded px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
          >
            {t('costEstimate.form.reset')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!dirty}
            className="rounded bg-primary px-3 py-1 text-xs text-primary-foreground disabled:opacity-40"
          >
            {t('costEstimate.form.reestimate')}
          </button>
        </div>
      </div>
    </details>
  );
}
