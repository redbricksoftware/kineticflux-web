import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { LoopIterationDrawer } from '../LoopIterationDrawer';

function makeResults(count: number): FlowRunVertexResultDTO[] {
  return Array.from({ length: count }, (_, i) => ({
    flowRunVertexResultId: `res-${i}`,
    flowRunId: 'run-1',
    vertexId: 'logger-1',
    loopVertexId: 'loop-1',
    iterationIndex: i,
    iterationTotal: count,
    loopIterationPath: String(i),
    status: VertexResultStatusENUM.BUILT,
    durationMs: 1,
  })) as unknown as FlowRunVertexResultDTO[];
}

describe('LoopIterationDrawer pagination', () => {
  it('paginates All view into pages of 25 iterations', async () => {
    render(
      <LoopIterationDrawer
        loopVertexId="loop-1"
        displayName="Loop"
        nameOf={() => 'Logger'}
        vertexResults={makeResults(60)}
        onSelectVertex={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByTestId('iteration-pagination')).toHaveTextContent('1–25 / 60');
    expect(screen.getByText('Iteration 1 of 60')).toBeInTheDocument();
    expect(screen.queryByText('Iteration 26 of 60')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByTestId('iteration-pagination')).toHaveTextContent('26–50 / 60');
    expect(screen.getByText('Iteration 26 of 60')).toBeInTheDocument();
    expect(screen.queryByText('Iteration 51 of 60')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(screen.getByTestId('iteration-pagination')).toHaveTextContent('1–25 / 60');
  });
});
