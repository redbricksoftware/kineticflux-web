import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProposalBlock } from '../proposal-block';
import { useComponentAssistStore } from '@/stores/componentAssistStore';

describe('ProposalBlock', () => {
  let infoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      userPrompt: '',
      streaming: false,
      proposal: null,
      error: null,
      userEditedFields: new Set<string>(),
    });
    infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    infoSpy.mockRestore();
  });

  it('logs a "skipped" console.info when applying a patch that touches a userEditedFields field', async () => {
    // User edited `method` locally between request-time and apply-time, so the
    // proposal's `method: 'POST'` must be partitioned into `skipped`.
    useComponentAssistStore.setState({
      userEditedFields: new Set<string>(['method']),
    });

    render(
      <ProposalBlock
        vertexId="v-1"
        proposal={{
          callId: 'call-abc',
          patch: { method: 'POST' },
          rationale: 'Use POST because the action creates a resource.',
        }}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const msg = infoSpy.mock.calls[0]?.[0];
    expect(typeof msg).toBe('string');
    expect(msg as string).toMatch(/skipped/i);
  });
});
