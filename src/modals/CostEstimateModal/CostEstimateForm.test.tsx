import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { CostEstimateForm } from './CostEstimateForm';
import type { CostEstimateSampleSizesDTO, CostEstimateResponseDTO } from '@kineticflux/shared-dto/cost/cost-estimate.dto';

beforeAll(() => {
  setupI18nForTests();
});

const prefill: CostEstimateSampleSizesDTO = {
  sampleSizesByVertexId: { vertex1: 500, loop1: 50 },
  sourcedFromRunId: 'run-abc',
  sampleArrayLengthsByLoopVertexId: { loop1: 3 },
};

const perVertex: CostEstimateResponseDTO['perVertex'] = [
  {
    vertexId: 'vertex1',
    componentName: 'llm',
    lowUsd: '0.001000',
    expectedUsd: '0.005000',
    highUsd: '0.010000',
    resolvedModelId: 'claude-opus-4-7',
    llmVendor: 'anthropic',
    inputTokens: '1000',
    outputTokens: '500',
    loopIterationsUsed: null,
    loopIterationsSource: null,
    agentExpectedIterations: null,
    agentMaxIterations: null,
    cacheableInputTokens: null,
    freshInputTokens: null,
  },
  {
    vertexId: 'loop1',
    componentName: 'loop',
    lowUsd: '0.000100',
    expectedUsd: '0.000500',
    highUsd: '0.001000',
    resolvedModelId: null,
    loopIterationsUsed: 3,
    loopIterationsSource: 'sample',
    agentExpectedIterations: null,
    agentMaxIterations: null,
    cacheableInputTokens: null,
    freshInputTokens: null,
  },
  {
    vertexId: 'agent1',
    componentName: 'agent',
    lowUsd: '0.002000',
    expectedUsd: '0.010000',
    highUsd: '0.020000',
    resolvedModelId: 'claude-haiku',
    llmVendor: 'anthropic',
    inputTokens: '2000',
    outputTokens: '1000',
    loopIterationsUsed: null,
    loopIterationsSource: null,
    agentExpectedIterations: 5,
    agentMaxIterations: 10,
    cacheableInputTokens: null,
    freshInputTokens: null,
  },
];

const vertexLabelById: Record<string, string> = {
  vertex1: 'LLM Step',
  loop1: 'For Each Item',
  agent1: 'Agent',
};

function makeOnSubmit() {
  return vi.fn();
}

describe('CostEstimateForm', () => {
  it('renders a collapsed <details> disclosure with summary showing "Adjust inputs"', () => {
    const onSubmit = makeOnSubmit();
    render(
      <CostEstimateForm
        perVertex={perVertex}
        sampleVertexIds={['vertex1', 'agent1']}
        prefill={prefill}
        vertexLabelById={vertexLabelById}
        onSubmit={onSubmit}
      />,
    );

    const details = document.querySelector('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);

    const summary = screen.getByText(/Adjust inputs/i);
    expect(summary).toBeDefined();
  });

  it('"Re-estimate" button is disabled when no fields have been changed', () => {
    const onSubmit = makeOnSubmit();
    render(
      <CostEstimateForm
        perVertex={perVertex}
        sampleVertexIds={['vertex1', 'agent1']}
        prefill={prefill}
        vertexLabelById={vertexLabelById}
        onSubmit={onSubmit}
      />,
    );

    // Open the disclosure first
    fireEvent.click(screen.getByText(/Adjust inputs/i));

    const reestimateBtn = screen.getByRole('button', { name: /Re-estimate/i });
    expect((reestimateBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it('enables "Re-estimate" after changing a sample-size or loop-iterations field', () => {
    const onSubmit = makeOnSubmit();
    render(
      <CostEstimateForm
        perVertex={perVertex}
        sampleVertexIds={['vertex1', 'agent1']}
        prefill={prefill}
        vertexLabelById={vertexLabelById}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText(/Adjust inputs/i));

    // Change the sample size for vertex1
    const sampleSizeInputs = document.querySelectorAll('input[type="number"]');
    expect(sampleSizeInputs.length).toBeGreaterThan(0);
    fireEvent.change(sampleSizeInputs[0]!, { target: { value: '1000' } });

    const reestimateBtn = screen.getByRole('button', { name: /Re-estimate/i });
    expect((reestimateBtn as HTMLButtonElement).disabled).toBe(false);
  });

  it('calls onSubmit with the correct payload including overrides', () => {
    const onSubmit = makeOnSubmit();
    render(
      <CostEstimateForm
        perVertex={perVertex}
        sampleVertexIds={['vertex1', 'agent1']}
        prefill={prefill}
        vertexLabelById={vertexLabelById}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText(/Adjust inputs/i));

    const sampleSizeInputs = document.querySelectorAll('input[type="number"]');
    fireEvent.change(sampleSizeInputs[0]!, { target: { value: '999' } });

    const reestimateBtn = screen.getByRole('button', { name: /Re-estimate/i });
    fireEvent.click(reestimateBtn);

    expect(onSubmit).toHaveBeenCalledOnce();
    const callArg = onSubmit.mock.calls[0]![0];
    expect(callArg.sampleSizesByVertexId).toBeDefined();
    // The overridden vertex1 value should appear
    expect(callArg.sampleSizesByVertexId['vertex1']).toBe(999);
    // Non-overridden values come from prefill
    expect(callArg.sampleSizesByVertexId['loop1']).toBe(50);
  });

  it('"Reset to prefill" clears all overrides and re-disables Re-estimate', () => {
    const onSubmit = makeOnSubmit();
    render(
      <CostEstimateForm
        perVertex={perVertex}
        sampleVertexIds={['vertex1', 'agent1']}
        prefill={prefill}
        vertexLabelById={vertexLabelById}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText(/Adjust inputs/i));

    // Dirty a field
    const sampleSizeInputs = document.querySelectorAll('input[type="number"]');
    fireEvent.change(sampleSizeInputs[0]!, { target: { value: '1234' } });

    const reestimateBtn = screen.getByRole('button', { name: /Re-estimate/i });
    expect((reestimateBtn as HTMLButtonElement).disabled).toBe(false);

    // Reset
    const resetBtn = screen.getByRole('button', { name: /Reset to prefill/i });
    fireEvent.click(resetBtn);

    expect((reestimateBtn as HTMLButtonElement).disabled).toBe(true);
  });
});
