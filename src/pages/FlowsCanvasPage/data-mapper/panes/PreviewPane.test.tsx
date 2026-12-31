import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PreviewPane } from './PreviewPane';

describe('PreviewPane', () => {
  it('uses theme-aware surface classes instead of inverted fg/bg colors', () => {
    const { container } = render(
      <PreviewPane inputRecord={{ hello: 'world' }} outputRecord={{ greeting: 'hi' }} recordIndex={0} />,
    );

    const pres = container.querySelectorAll('pre');
    expect(pres).toHaveLength(2);
    for (const pre of pres) {
      expect(pre).toHaveClass('bg-muted', 'text-fg', 'border', 'border-border');
      expect(pre).not.toHaveClass('bg-fg');
      expect(pre).not.toHaveClass('text-bg');
    }
    expect(screen.getByText(/hello/)).toBeInTheDocument();
    expect(screen.getByText(/greeting/)).toBeInTheDocument();
  });
});
