/**
 * Regression coverage for the trigger-workstream event-type filter across all
 * five vendors that needed web-side work: github, zendesk, monday, notion,
 * gitlab.
 *
 * github/zendesk history (read before touching this file): the first pass
 * here added a bespoke NodeInputForm block with a REQUIRED single-select
 * `eventType`, because at the time svc's ingress controllers hard-401'd any
 * delivery when `config.eventType` was absent — there was no accept-all case.
 * The orchestrator ruling settled on accept-all parity with every other
 * vendor instead: the runner-side fix (kineticflux-runner `3de303f6` +
 * `7d2cba0c`) added the standard OPTIONAL `eventTypes` array input to both
 * triggers, mirroring monday/notion/gitlab exactly, and the svc-side
 * presence-401 gate was removed to match. The bespoke web block has been
 * fully reverted (NodeInputForm.tsx is back to byte-identical with before
 * that first pass) — github/zendesk now render through the exact same
 * generic manifest-driven MULTISELECT path as monday/notion/gitlab, so
 * their tests below are now the same shape as those three.
 *
 * monday/notion/gitlab history: LOW-2 from the trigger security review
 * (2026-08-03) claimed the "Event Types" multiselect was rendered but never
 * applied. Tracing the full save path (NodeInputForm → renderInput →
 * MultiselectInput → onChange → rfInstance.toObject() → normalizeFlowForSave
 * → PATCH) found no vendor-specific code or field stripping anywhere — the
 * generic manifest-driven path already carries `eventTypes` through
 * untouched, same as Stripe/ADP. The actual bug was runner-side (`buildSync`
 * never read the filter) and was already fixed in runner commit `972493b9`
 * before this session started.
 *
 * All five describe blocks below lock in the same contract: empty/absent
 * `eventTypes` means accept-all, and a saved selection round-trips back onto
 * re-render (the saved graph carries the filter).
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
    version: 2,
    changelog: [],
    outputs: [],
    webhookSignature: true,
    ...overrides,
  };
}

describe('TriggerEventTypeFilter — GitHub (generic MULTISELECT path)', () => {
  const manifest = baseManifest({
    componentId: 'github.github_webhook_trigger',
    vendor: 'github',
    name: 'github_webhook_trigger',
    displayName: 'GitHub Webhook',
    inputs: [
      { type: InputTypeENUM.STRING, name: 'data', displayName: 'Raw Payload', required: false },
      {
        type: InputTypeENUM.MULTISELECT,
        name: 'eventTypes',
        displayName: 'Event Types',
        options: ['push', 'pull_request.opened', 'pull_request.closed', 'issues.opened', 'issues.closed', 'issue_comment.created'],
        value: [],
      },
    ],
  });

  it('absent eventTypes renders every option unchecked (accept-all)', () => {
    render(withQueryClient(<NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={vi.fn()} />));
    expect(screen.getByLabelText('push')).not.toBeChecked();
    expect(screen.getByLabelText('pull_request.opened')).not.toBeChecked();
  });

  it('authoring a filter calls onChange with the array, and it round-trips back onto the checkboxes', () => {
    const onChange = vi.fn();
    const { rerender } = render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('pull_request.opened'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', ['pull_request.opened']);

    // Simulate the saved-graph round trip: re-render with the persisted value.
    rerender(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['pull_request.opened'] }} organizationId="org1" onChange={onChange} />,
    ));
    expect(screen.getByLabelText('pull_request.opened')).toBeChecked();
    expect(screen.getByLabelText('push')).not.toBeChecked();
  });

  it('clearing the filter back to [] round-trips to accept-all', () => {
    const onChange = vi.fn();
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['pull_request.opened'] }} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('pull_request.opened'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', []);
  });
});

describe('TriggerEventTypeFilter — Zendesk (generic MULTISELECT path)', () => {
  const manifest = baseManifest({
    componentId: 'zendesk.zendesk_events_trigger',
    vendor: 'zendesk',
    name: 'zendesk_events_trigger',
    displayName: 'Zendesk Events',
    inputs: [
      { type: InputTypeENUM.STRING, name: 'data', displayName: 'Raw Payload', required: false },
      {
        type: InputTypeENUM.MULTISELECT,
        name: 'eventTypes',
        displayName: 'Event Types',
        options: ['ticket.created', 'ticket.updated', 'comment.created'],
        value: [],
      },
    ],
  });

  it('absent eventTypes renders every option unchecked (accept-all)', () => {
    render(withQueryClient(<NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={vi.fn()} />));
    expect(screen.getByLabelText('ticket.created')).not.toBeChecked();
    expect(screen.getByLabelText('comment.created')).not.toBeChecked();
  });

  it('authoring a filter calls onChange with the array, and it round-trips back onto the checkboxes', () => {
    const onChange = vi.fn();
    const { rerender } = render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{}} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('ticket.created'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', ['ticket.created']);

    rerender(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['ticket.created'] }} organizationId="org1" onChange={onChange} />,
    ));
    expect(screen.getByLabelText('ticket.created')).toBeChecked();
    expect(screen.getByLabelText('comment.created')).not.toBeChecked();
  });

  it('clearing the filter back to [] round-trips to accept-all', () => {
    const onChange = vi.fn();
    render(withQueryClient(
      <NodeInputForm manifest={manifest} data={{ eventTypes: ['ticket.created'] }} organizationId="org1" onChange={onChange} />,
    ));
    fireEvent.click(screen.getByLabelText('ticket.created'));
    expect(onChange).toHaveBeenCalledWith('eventTypes', []);
  });
});

describe('TriggerEventTypeFilter — monday.com (LOW-2 regression, generic MULTISELECT path)', () => {
  const manifest = baseManifest({
    componentId: 'monday.monday_webhook_trigger',
    vendor: 'monday',
    name: 'monday_webhook_trigger',
    displayName: 'Monday.com Webhook',
    version: 1,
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
    version: 1,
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
    version: 1,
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
