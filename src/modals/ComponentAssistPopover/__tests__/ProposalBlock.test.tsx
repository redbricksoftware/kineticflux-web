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

  const show = (patch: Record<string, unknown>, isSecretInput?: (name: string) => boolean | undefined) =>
    render(<ProposalBlock vertexId="v-1" proposal={{ callId: 'c', patch, rationale: 'r' }} onApplyPatch={onApplyPatchMock} isSecretInput={isSecretInput} />);

  it('never writes what svc has hidden into the step, and says which fields to fill in (web-027-01)', async () => {
    show({ bucket: 'reports', key: '[REDACTED]', headers: { Accept: 'a', authorization: ['[REDACTED]'] } });
    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));
    expect(onApplyPatchMock).toHaveBeenCalledWith('v-1', { bucket: 'reports' });
    const alerts = useAlertStore.getState().alerts;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ variant: 'warning', title: '2 fields not filled in' });
    expect(alerts[0]?.description).toMatch(/enter these yourself: key, headers/i);
  });

  it('applies nothing when every field is hidden', async () => {
    show({ key: '[REDACTED]' });
    await userEvent.click(screen.getByRole('button', { name: /^apply$/i }));
    expect(onApplyPatchMock).not.toHaveBeenCalled();
    expect(useAlertStore.getState().alerts).toMatchObject([{ title: '1 field not filled in' }]);
  });

  it('shows the value of a field with "key" in its name when the component says that it is no secret', () => {
    const { container } = show({ key: 'exports/report.csv', api_key: 'x1', signing: 'x2' }, (name) => ({ key: false, signing: true })[name]);
    expect(container.querySelector('pre')).toHaveTextContent('{ "key": "exports/report.csv", "api_key": "[redacted]", "signing": "[redacted]" }');
  });
});
