import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { GraphPayloadDTO } from '@kineticflux/shared-dto/dist/templates/graphPayload.dto';
import { TestRunPanel } from '../index';

vi.mock('../../api/useStartTemplateTestRunMutation', () => ({
  useStartTemplateTestRunMutation: () => ({ mutate: vi.fn(), isPending: false }),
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
});
