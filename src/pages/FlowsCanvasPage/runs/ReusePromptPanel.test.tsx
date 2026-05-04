import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReusePromptPanel } from './ReusePromptPanel';

describe('ReusePromptPanel', () => {
  it('renders the reusable / re-run counts', () => {
    render(
      <ReusePromptPanel
        reusable={['A', 'B']}
        mustReExecute={['C']}
        lastRunAt="2026-05-04T00:00:00Z"
        onChoose={() => {}}
      />,
    );
    expect(screen.getByText(/reuse 2 of 3 upstream outputs/i)).toBeInTheDocument();
  });

  it('calls onChoose("REUSE") when Reuse clicked', () => {
    const onChoose = vi.fn();
    render(
      <ReusePromptPanel
        reusable={['A']}
        mustReExecute={['B']}
        lastRunAt="2026-05-04T00:00:00Z"
        onChoose={onChoose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^reuse$/i }));
    expect(onChoose).toHaveBeenCalledWith('REUSE');
  });

  it('calls onChoose("RERUN_ALL") when Re-run all clicked', () => {
    const onChoose = vi.fn();
    render(
      <ReusePromptPanel
        reusable={['A']}
        mustReExecute={['B']}
        lastRunAt="2026-05-04T00:00:00Z"
        onChoose={onChoose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /re-run all/i }));
    expect(onChoose).toHaveBeenCalledWith('RERUN_ALL');
  });
});
