/**
 * Regression coverage for the trigger-workstream event-type filter across all
 * five vendors that needed web-side work:
 *
 *  - github / zendesk: brand-new authoring UI (no manifest input existed —
 *    see the bespoke block + comment in NodeInputForm.tsx). Single REQUIRED
 *    value (`eventType`) — svc's ingress controllers 401 every delivery when
 *    it is absent, so there is no accept-all case for these two.
 *  - monday / notion / gitlab: LOW-2 from the trigger security review
 *    (2026-08-03) claimed the "Event Types" multiselect was rendered but
 *    never applied. Tracing the full save path (NodeInputForm → renderInput →
 *    MultiselectInput → onChange → rfInstance.toObject() →
 *    normalizeFlowForSave → PATCH) found no vendor-specific code or field
 *    stripping anywhere — the generic manifest-driven path already carries
 *    `eventTypes` through untouched, same as Stripe/ADP. The actual bug was
 *    runner-side (`buildSync` never read the filter) and was already fixed in
 *    runner commit 972493b9 before this session started. These tests lock in
 *    that the web round-trip has no regression: empty/absent means accept-all,
 *    and a saved selection round-trips back onto re-render.
 */
import type { ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { NodeInputForm } from '../NodeInputForm';

function withQueryClient(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

function baseManifest(overrides: Partial<ComponentManifestDTO> & Pick<ComponentManifestDTO, 'componentId' | 'vendor' | 'name' | 'displayName' | 'inputs'>): ComponentManifestDTO {
  return {
    description: '',
    icon: '',
    category: ComponentCategoryENUM.TRIGGER,
    kind: ComponentKindENUM.TRIGGER,
    version: 1,
    changelog: [],
    outputs: [],
    webhookSignature: true,
    ...overrides,
  };
}

// ─── github / zendesk — new single-value authoring ─────────────────────────

describe('TriggerEventTypeFilter — github (new authoring UI)', () => {
  const manifest = baseManifest({
    componentId: 'github.github_webhook_trigger',
    vendor: 'github',
    name: 'github_webhook_trigger',
    displayName: 'GitHub Webhook',
    inputs: [{ type: InputTypeENUM.STRING, name: 'data', displayName: 'Raw Payload', required: false }],
  });

  it('renders the Event Type field with the runner-mirrored option list', () => {
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'pull_request.opened' }} organizationId="org1" onChange={vi.fn()} />,
    ));
    expect(screen.getByText('Event Type')).toBeInTheDocument();
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      'push', 'pull_request.opened', 'pull_request.closed', 'issues.opened', 'issues.closed', 'issue_comment.created',
    ]);
  });

  it('round-trips a previously-saved eventType onto the select (saved graph carries the filter)', () => {
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'issues.closed' }} organizationId="org1" onChange={vi.fn()} />,
    ));
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('issues.closed');
  });

  it('changing the selection calls onChange with the new eventType', () => {
    const onChange = vi.fn();
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'push' }} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'issue_comment.created' } });
    expect(onChange).toHaveBeenCalledWith('eventType', 'issue_comment.created');
  });

  // Deliberately NOT "clearing round-trips to accept-all" — that is false for
  // this vendor. svc's ingress controller 401s every delivery when
  // config.eventType is absent (identity/gate check, not a filter), so an
  // unset value auto-corrects to the first option instead (same behavior
  // every other DROPDOWN input already has) rather than staying empty.
  it('an absent eventType auto-corrects to the first option instead of staying empty (no accept-all case for this vendor)', () => {
    const onChange = vi.fn();
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={onChange} />,
    ));
    expect(onChange).toHaveBeenCalledWith('eventType', 'push');
  });
});

describe('TriggerEventTypeFilter — zendesk (new authoring UI)', () => {
  const manifest = baseManifest({
    componentId: 'zendesk.zendesk_events_trigger',
    vendor: 'zendesk',
    name: 'zendesk_events_trigger',
    displayName: 'Zendesk Events',
    inputs: [{ type: InputTypeENUM.STRING, name: 'data', displayName: 'Raw Payload', required: false }],
  });

  it('renders the Event Type field with the runner-mirrored option list', () => {
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'ticket.created' }} organizationId="org1" onChange={vi.fn()} />,
    ));
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['ticket.created', 'ticket.updated', 'comment.created']);
  });

  it('round-trips a previously-saved eventType onto the select', () => {
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'comment.created' }} organizationId="org1" onChange={vi.fn()} />,
    ));
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('comment.created');
  });

  it('changing the selection calls onChange with the new eventType', () => {
    const onChange = vi.fn();
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'ticket.created' }} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ticket.updated' } });
    expect(onChange).toHaveBeenCalledWith('eventType', 'ticket.updated');
  });
});

describe('TriggerEventTypeFilter — vendors without a bespoke block stay untouched', () => {
  it('a manifest that is not github/zendesk renders no Event Type field even with matching data keys', () => {
    const manifest = baseManifest({
      componentId: 'slack.slack_events_trigger',
      vendor: 'slack',
      name: 'slack_events_trigger',
      displayName: 'Slack Events',
      inputs: [{ type: InputTypeENUM.STRING, name: 'data', displayName: 'Raw Payload', required: false }],
    });
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventType: 'app_mention' }} organizationId="org1" onChange={vi.fn()} />,
    ));
    expect(screen.queryByText('Event Type')).not.toBeInTheDocument();
  });
});

// ─── monday / notion / gitlab — LOW-2 regression (already-generic path) ────

describe('TriggerEventTypeFilter — monday.com (LOW-2 regression, generic MULTISELECT path)', () => {
  const manifest = baseManifest({
    componentId: 'monday.monday_webhook_trigger',
    vendor: 'monday',
    name: 'monday_webhook_trigger',
    displayName: 'Monday.com Webhook',
    inputs: [
      {
        type: InputTypeENUM.MULTISELECT,
        name: 'eventTypes',
        displayName: 'Event Types',
        options: ['create_pulse', 'update_column_value', 'delete_pulse', 'move_pulse_into_group', 'create_update', 'change_status_column_value'],
        value: [],
      },
    ],
  });

  it('absent eventTypes renders every option unchecked (accept-all)', () => {
    render(withQueryClient(<NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={vi.fn()} />));
    expect(screen.getByLabelText('create_pulse')).not.toBeChecked();
    expect(screen.getByLabelText('delete_pulse')).not.toBeChecked();
  });

  it('authoring a filter calls onChange with the array, and it round-trips back onto the checkboxes', () => {
    const onChange = vi.fn();
    const { rerender } = render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('create_pulse'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', ['create_pulse']);

    // Simulate the saved-graph round trip: re-render with the persisted value.
    rerender(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['create_pulse'] }} organizationId="org1" onChange={onChange} />,
    ));
    expect(screen.getByLabelText('create_pulse')).toBeChecked();
    expect(screen.getByLabelText('delete_pulse')).not.toBeChecked();
  });

  it('clearing the filter back to [] round-trips to accept-all', () => {
    const onChange = vi.fn();
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['create_pulse'] }} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('create_pulse'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', []);
  });
});

describe('TriggerEventTypeFilter — Notion (LOW-2 regression, generic MULTISELECT path)', () => {
  const manifest = baseManifest({
    componentId: 'notion.notion_webhook_trigger',
    vendor: 'notion',
    name: 'notion_webhook_trigger',
    displayName: 'Notion Webhook',
    inputs: [
      {
        type: InputTypeENUM.MULTISELECT,
        name: 'eventTypes',
        displayName: 'Event Types',
        options: ['page.created', 'page.content_updated', 'page.deleted', 'database.created', 'database.schema_updated', 'comment.created', 'comment.updated', 'comment.deleted'],
        value: [],
      },
    ],
  });

  it('authoring a filter round-trips onto the saved graph, and clearing it round-trips to accept-all', () => {
    const onChange = vi.fn();
    const { rerender } = render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('page.created'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', ['page.created']);

    rerender(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['page.created'] }} organizationId="org1" onChange={onChange} />,
    ));
    expect(screen.getByLabelText('page.created')).toBeChecked();

    fireEvent.click(screen.getByLabelText('page.created'));
    expect(onChange).toHaveBeenLastCalledWith('eventTypes', []);
  });
});

describe('TriggerEventTypeFilter — GitLab (LOW-2 regression, generic MULTISELECT path)', () => {
  const manifest = baseManifest({
    componentId: 'gitlab.gitlab_webhook_trigger',
    vendor: 'gitlab',
    name: 'gitlab_webhook_trigger',
    displayName: 'GitLab Webhook',
    inputs: [
      {
        type: InputTypeENUM.MULTISELECT,
        name: 'eventTypes',
        displayName: 'Event Types',
        options: ['push', 'tag_push', 'issue', 'note', 'merge_request', 'wiki_page', 'pipeline', 'job', 'deployment', 'release'],
        value: [],
      },
    ],
  });

  it('authoring a filter round-trips onto the saved graph, and clearing it round-trips to accept-all', () => {
    const onChange = vi.fn();
    const { rerender } = render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('merge_request'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', ['merge_request']);

    rerender(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['merge_request'] }} organizationId="org1" onChange={onChange} />,
    ));
    expect(screen.getByLabelText('merge_request')).toBeChecked();

    fireEvent.click(screen.getByLabelText('merge_request'));
    expect(onChange).toHaveBeenLastCalledWith('eventTypes', []);
  });
});
