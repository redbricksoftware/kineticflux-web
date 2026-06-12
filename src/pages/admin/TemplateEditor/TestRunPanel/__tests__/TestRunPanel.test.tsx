import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { GraphPayloadDTO } from '@kineticflux/shared-dto/templates/graphPayload.dto';
import { TestRunPanel } from '../index';

const startMutate = vi.fn();
// web-31-F4: track which orgId useStartTemplateTestRunMutation was constructed with
let capturedOrgId = '';

vi.mock('../../api/useStartTemplateTestRunMutation', () => ({
  useStartTemplateTestRunMutation: (orgId: string) => {
    capturedOrgId = orgId;
    return { mutate: startMutate, isPending: false };
  },
}));

vi.mock('../../hooks/useTestRunSSE', () => ({
  useTestRunSSE: () => ({ events: [], status: 'idle' }),
}));

const baseProps = {
  templateId: 't1',
  graph: { nodes: [], edges: [] } as GraphPayloadDTO,
  onClose: vi.fn(),
};

describe('TestRunPanel', () => {
  it('shows OrgContextPicker as a single readonly line when there is exactly 1 RUN_FLOW org', () => {
    render(
      <TestRunPanel
        {...baseProps}
        runFlowOrgs={[{ orgId: 'a', orgName: 'Acme' }]}
      />,
    );
    expect(screen.getByText(/Test run will use org: Acme/)).toBeInTheDocument();
  });

  it('shows OrgContextPicker as a select when there are multiple RUN_FLOW orgs', () => {
    render(
      <TestRunPanel
        {...baseProps}
        runFlowOrgs={[
          { orgId: 'a', orgName: 'Acme' },
          { orgId: 'b', orgName: 'Beta' },
        ]}
      />,
    );
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('disables Start when there are zero RUN_FLOW orgs', () => {
    render(<TestRunPanel {...baseProps} runFlowOrgs={[]} />);
    const btn = screen.getByRole('button', { name: /Start test run/i });
    expect(btn).toBeDisabled();
  });

  it('constructs the start mutation with the currently selected orgId so runs target the right tenant', () => {
    // web-31-F4: assert that the start mutation is constructed with the selected orgId.
    // This pins the org-targeting wiring — a regression that passed the wrong org
    // would be caught here.
    capturedOrgId = '';
    render(
      <TestRunPanel
        {...baseProps}
        runFlowOrgs={[
          { orgId: 'org-acme', orgName: 'Acme' },
          { orgId: 'org-beta', orgName: 'Beta' },
        ]}
      />,
    );
    // Initially the first org is selected
    expect(capturedOrgId).toBe('org-acme');
    // Switch to org-beta
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'org-beta' } });
    // After switching, the mutation should be constructed with org-beta
    expect(capturedOrgId).toBe('org-beta');
  });

  it('re-enables Start after switching orgs (run state resets)', () => {
    // Arrange: two orgs, trigger a "run started" scenario by mutate calling onSuccess
    startMutate.mockImplementationOnce(
      (_payload: unknown, opts: { onSuccess: (d: { runId: string }) => void }) => {
        opts.onSuccess({ runId: 'run-1' });
      },
    );

    render(
      <TestRunPanel
        {...baseProps}
        runFlowOrgs={[
          { orgId: 'a', orgName: 'Acme' },
          { orgId: 'b', orgName: 'Beta' },
        ]}
      />,
    );

    // Start a run on org A
    fireEvent.click(screen.getByRole('button', { name: /Start test run/i }));
    // Button now shows "Running" because runId is set
    expect(screen.getByRole('button', { name: /Running/i })).toBeInTheDocument();

    // Switch to org B — runId should reset, button should re-enable
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'b' } });
    // After org change the run strip is cleared; Start is re-enabled (no runId)
    expect(screen.getByRole('button', { name: /Start test run/i })).not.toBeDisabled();
  });
});
