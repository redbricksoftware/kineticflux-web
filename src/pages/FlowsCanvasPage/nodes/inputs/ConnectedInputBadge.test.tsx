import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ConnectedInputBadge } from './ConnectedInputBadge';

describe('ConnectedInputBadge', () => {
  it('shows the upstream node label and source handle', () => {
    render(<ConnectedInputBadge upstreamLabel="LLM #1" sourceHandle="llm" />);
    expect(screen.getByText(/from LLM #1\.llm/i)).toBeInTheDocument();
  });
});
