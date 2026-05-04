import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProposalBlock } from '../proposal-block';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useAlertStore } from '@/stores/alertStore';

const onApplyPatchMock = vi.fn();

describe('ProposalBlock', () => {
  beforeEach(() => {
    onApplyPatchMock.mockClear();
    useComponentAssistStore.setState({
      openVertexId: 'v-1',
      userPrompt: '',
      streaming: false,
      proposal: null,
      error: null,
      userEditedFields: new Set<string>(),
      abortController: null,
    });
    useAlertStore.setState({ alerts: [] });
  });

  it('Apply hands the (vertexId, applied) tuple to onApplyPatch and skips userEditedFields', async () => {
    // User edited `method` locally — proposal touches `method` AND `url`, so
    // only `url` should land in `applied`. The skipped field should surface
    // as an info alert.
    useComponentAssistStore.setState({
      userEditedFields: new Set<string>(['method']),
    });

    render(
      <ProposalBlock
        vertexId="v-1"
        proposal={{
          callId: 'call-abc',
          patch: { method: 'POST', url: 'https://example.com' },
          rationale: 'Configure as POST to example.com.',
        }}
        onApplyPatch={onApplyPatchMock}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));

    expect(onApplyPatchMock).toHaveBeenCalledTimes(1);
    expect(onApplyPatchMock).toHaveBeenCalledWith('v-1', {
      url: 'https://example.com',
    });
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.title).toMatch(/1 field skipped/i);
    expect(alerts[0]?.description).toMatch(/method/);
  });

  it('Apply with all fields skipped does not call onApplyPatch but still alerts', async () => {
    useComponentAssistStore.setState({
      userEditedFields: new Set<string>(['method']),
    });

    render(
      <ProposalBlock
        vertexId="v-1"
        proposal={{
          callId: 'call-abc',
          patch: { method: 'POST' },
          rationale: 'POST.',
        }}
        onApplyPatch={onApplyPatchMock}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));

    expect(onApplyPatchMock).not.toHaveBeenCalled();
    expect(useAlertStore.getState().alerts).toHaveLength(1);
  });

  it('Apply with no skipped fields calls onApplyPatch and emits a success toast', async () => {
    render(
      <ProposalBlock
        vertexId="v-1"
        proposal={{
          callId: 'call-abc',
          patch: { method: 'POST' },
          rationale: 'POST.',
        }}
        onApplyPatch={onApplyPatchMock}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));

    expect(onApplyPatchMock).toHaveBeenCalledWith('v-1', { method: 'POST' });
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.title).toMatch(/applied 1 field/i);
  });
});
