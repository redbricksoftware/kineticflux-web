import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CancelButton, PrimaryButton, Input } from '@/components/ui';
import type {
  CostEstimateVertexDTO,
  CostEstimateSampleSizesDTO,
} from '@kineticflux/shared-dto/cost/cost-estimate.dto';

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

  // web-17-F5: raw string state per-field so the user can type intermediate
  // values (empty / partial) without the input snapping back to the last valid
  // number. Committed numeric overrides are only written on blur or when valid.
  const [sampleRaw, setSampleRaw] = useState<Record<string, string>>({});
  const [loopRaw, setLoopRaw] = useState<Record<string, string>>({});
  const [agentRaw, setAgentRaw] = useState<Record<string, string>>({});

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
    setSampleRaw({});
    setLoopRaw({});
    setAgentRaw({});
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

  // web-17-F5: onChange echoes the raw string so the user can type intermediate
  // values (empty / partial) without the input snapping back. When the value is
  // a valid integer we also commit it immediately so the dirty-flag and submit
  // payload are up to date. On blur we clear the raw buffer so the input falls
  // back to the committed value (or prefill default).
  const handleSampleChange = useCallback((vertexId: string, rawValue: string) => {
    setSampleRaw((prev) => ({ ...prev, [vertexId]: rawValue }));
    const parsed = parseInt(rawValue, 10);
    if (!isNaN(parsed) && parsed >= 0) {
      setSampleOverrides((prev) => ({ ...prev, [vertexId]: parsed }));
    }
  }, []);

  const handleSampleBlur = useCallback((vertexId: string) => {
    // Clear the raw buffer so the field snaps back to the committed/prefill value
    setSampleRaw((prev) => { const n = { ...prev }; delete n[vertexId]; return n; });
  }, []);

  const handleLoopChange = useCallback((vertexId: string, rawValue: string) => {
    setLoopRaw((prev) => ({ ...prev, [vertexId]: rawValue }));
    const parsed = parseInt(rawValue, 10);
    if (!isNaN(parsed) && parsed >= 0) {
      setLoopOverrides((prev) => ({ ...prev, [vertexId]: parsed }));
    }
  }, []);

  const handleLoopBlur = useCallback((vertexId: string) => {
    setLoopRaw((prev) => { const n = { ...prev }; delete n[vertexId]; return n; });
  }, []);

  const handleAgentChange = useCallback((vertexId: string, rawValue: string) => {
    setAgentRaw((prev) => ({ ...prev, [vertexId]: rawValue }));
    const parsed = parseInt(rawValue, 10);
    // web-17-F5: align lower bound with the min={1} attribute shown in the UI
    if (!isNaN(parsed) && parsed >= 1) {
      setAgentOverrides((prev) => ({ ...prev, [vertexId]: parsed }));
    }
  }, []);

  const handleAgentBlur = useCallback((vertexId: string) => {
    setAgentRaw((prev) => { const n = { ...prev }; delete n[vertexId]; return n; });
  }, []);

  function sourceHint(source: CostEstimateVertexDTO['loopIterationsSource']): string | null {
    if (source === 'sample') return t('costEstimate.form.sampledHint');
    if (source === 'default') return t('costEstimate.form.defaultHint');
    return null;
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
                const committedValue = sampleOverrides[v.vertexId] ?? prefillValue ?? 0;
                const displayValue = sampleRaw[v.vertexId] ?? String(committedValue);
                return (
                  <div key={v.vertexId} className="flex items-center gap-2">
                    <label
                      htmlFor={`sample-${v.vertexId}`}
                      className="min-w-0 flex-1 truncate text-sm"
                    >
                      {vertexLabelById[v.vertexId] ?? v.componentName}
                    </label>
                    <div className="flex flex-col items-end">
                      <Input
                        id={`sample-${v.vertexId}`}
                        type="number"
                        min={0}
                        value={displayValue}
                        onChange={(e) => handleSampleChange(v.vertexId, e.target.value)}
                        onBlur={() => handleSampleBlur(v.vertexId)}
                        className="w-24 text-right"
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
                const committedLoop = loopOverrides[v.vertexId] ?? prefillCount;
                const displayLoop = loopRaw[v.vertexId] ?? String(committedLoop);
                return (
                  <div key={v.vertexId} className="flex items-center gap-2">
                    <label
                      htmlFor={`loop-${v.vertexId}`}
                      className="min-w-0 flex-1 truncate text-sm"
                    >
                      {vertexLabelById[v.vertexId] ?? v.componentName}
                    </label>
                    <div className="flex flex-col items-end">
                      <Input
                        id={`loop-${v.vertexId}`}
                        type="number"
                        min={0}
                        value={displayLoop}
                        onChange={(e) => handleLoopChange(v.vertexId, e.target.value)}
                        onBlur={() => handleLoopBlur(v.vertexId)}
                        className="w-24 text-right"
                        aria-label={t('costEstimate.form.loopIterations')}
                      />
                      {v.loopIterationsSource != null &&
                        sourceHint(v.loopIterationsSource) != null && (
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
              {t('costEstimate.form.agentIterations')}
            </div>
            <div className="space-y-1">
              {agentVertices.map((v) => {
                const prefillIterations = v.agentExpectedIterations ?? 1;
                const committedAgent = agentOverrides[v.vertexId] ?? prefillIterations;
                const displayAgent = agentRaw[v.vertexId] ?? String(committedAgent);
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
                      <Input
                        id={`agent-${v.vertexId}`}
                        type="number"
                        min={1}
                        max={maxIterations ?? undefined}
                        value={displayAgent}
                        onChange={(e) => handleAgentChange(v.vertexId, e.target.value)}
                        onBlur={() => handleAgentBlur(v.vertexId)}
                        className="w-24 text-right"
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
          <CancelButton type="button" onClick={handleReset}>
            {t('costEstimate.form.reset')}
          </CancelButton>
          <PrimaryButton type="button" onClick={handleSubmit} disabled={!dirty}>
            {t('costEstimate.form.reestimate')}
          </PrimaryButton>
        </div>
      </div>
    </details>
  );
}
