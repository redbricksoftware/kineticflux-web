import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { PaletteDrawer } from './PaletteDrawer';

const noop = () => {};

const fixture: ComponentManifestDTO[] = [
  {
    componentId: 'adp.a', vendor: 'adp', name: 'a', displayName: 'ADP API Request',
    description: 'api request', icon: '', category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION, version: 1, changelog: [], inputs: [], outputs: [],
  },
  {
    componentId: 'adp.b', vendor: 'adp', name: 'b', displayName: 'ADP Trigger',
    description: 'trigger', icon: '', category: ComponentCategoryENUM.TRIGGER,
    kind: ComponentKindENUM.TRIGGER, version: 1, changelog: [], inputs: [], outputs: [],
  },
  {
    componentId: 'core.c', vendor: 'core', name: 'c', displayName: 'Conditional',
    description: 'logic', icon: '', category: ComponentCategoryENUM.LOGIC,
    kind: ComponentKindENUM.ACTION, version: 1, changelog: [], inputs: [], outputs: [],
  },
];

describe('PaletteDrawer', () => {
  it('renders categories with present items, hides empty ones', () => {
    render(<PaletteDrawer manifests={fixture} onClose={noop} />);
    // Section header buttons contain the label text.
    expect(screen.getByText('Triggers')).toBeInTheDocument();
    expect(screen.getByText('Connectors')).toBeInTheDocument();
    expect(screen.getByText('Logic')).toBeInTheDocument();
    // Categories with no items are not shown.
    expect(screen.queryByText('AI')).not.toBeInTheDocument();
    expect(screen.queryByText('I/O')).not.toBeInTheDocument();
  });

  it('alphabetizes within a category by displayName', () => {
    const base = fixture[0]!;
    const more: ComponentManifestDTO[] = [
      { ...base, componentId: 'adp.z', name: 'z', displayName: 'Zebra' },
      { ...base },
    ];
    render(<PaletteDrawer manifests={more} onClose={noop} />);
    const items = screen.getAllByRole('button').filter((b) => b.getAttribute('data-component-id'));
    expect(items[0]?.textContent).toMatch(/ADP API Request/);
    expect(items[1]?.textContent).toMatch(/Zebra/);
  });

  it('substring search filters across displayName + name + description', () => {
    render(<PaletteDrawer manifests={fixture} onClose={noop} />);
    const search = screen.getByPlaceholderText(/search/i);
    fireEvent.change(search, { target: { value: 'trig' } });
    expect(screen.queryByText('ADP API Request')).not.toBeInTheDocument();
    expect(screen.getByText('ADP Trigger')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'api request' } });
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
  });

  it('merges AGENT and LLM categories into a single AI section', () => {
    const agentItem: ComponentManifestDTO = {
      componentId: 'ai.agent', vendor: 'core', name: 'agent', displayName: 'My Agent',
      description: 'agent', icon: '', category: ComponentCategoryENUM.AGENT,
      kind: ComponentKindENUM.ACTION, version: 1, changelog: [], inputs: [], outputs: [],
    };
    const llmItem: ComponentManifestDTO = {
      componentId: 'ai.llm', vendor: 'core', name: 'llm', displayName: 'My LLM',
      description: 'llm', icon: '', category: ComponentCategoryENUM.LLM,
      kind: ComponentKindENUM.ACTION, version: 1, changelog: [], inputs: [], outputs: [],
    };
    render(<PaletteDrawer manifests={[agentItem, llmItem]} onClose={noop} />);
    // Only one "AI" section header.
    const aiHeaders = screen.getAllByText('AI');
    expect(aiHeaders).toHaveLength(1);
    // Both items appear.
    expect(screen.getByText('My Agent')).toBeInTheDocument();
    expect(screen.getByText('My LLM')).toBeInTheDocument();
  });

  it('section header click toggles collapse', () => {
    render(<PaletteDrawer manifests={fixture} onClose={noop} />);
    // Initially expanded — item visible.
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
    // Click the section header button for Connectors.
    fireEvent.click(screen.getByText('Connectors').closest('button')!);
    // Items should be gone.
    expect(screen.queryByText('ADP API Request')).not.toBeInTheDocument();
    // Click again to expand.
    fireEvent.click(screen.getByText('Connectors').closest('button')!);
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
  });

  it('close button calls onClose', () => {
    const onClose = vi.fn();
    render(<PaletteDrawer manifests={fixture} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: /close palette/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('PaletteDrawer compatibility filter', () => {
  it('shows a "Compatible with selection" banner with a Show all button', () => {
    const onShowAll = vi.fn();
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={new Set(['adp.a'])}
        onShowAll={onShowAll}
        onClose={noop}
      />,
    );
    expect(screen.getByText(/compatible with selection/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(onShowAll).toHaveBeenCalled();
  });

  it('hides items whose componentId is not in compatibleIds', () => {
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={new Set(['adp.a'])}
        onShowAll={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
    expect(screen.queryByText('ADP Trigger')).not.toBeInTheDocument();
    expect(screen.queryByText('Conditional')).not.toBeInTheDocument();
  });

  it('shows the empty-state message when compatibleIds yields no matches', () => {
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={new Set<string>()}
        onShowAll={noop}
        onClose={noop}
      />,
    );
    expect(screen.getByText(/no compatible components/i)).toBeInTheDocument();
  });

  it('does not render the banner when compatibleIds is null', () => {
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={null}
        onShowAll={noop}
        onClose={noop}
      />,
    );
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
  });
});

describe('PaletteDrawer — vendor grouping', () => {
  const slackA: ComponentManifestDTO = {
    componentId: 'slack.a', vendor: 'slack', name: 'a', displayName: 'Slack A',
    description: '', icon: '', category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION, version: 1, changelog: [], inputs: [], outputs: [],
    vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare',
  };
  const slackB: ComponentManifestDTO = { ...slackA, componentId: 'slack.b', name: 'b', displayName: 'Slack B' };
  const stripeA: ComponentManifestDTO = {
    ...slackA, componentId: 'stripe.a', vendor: 'stripe', name: 'a', displayName: 'Stripe Charge',
    vendorDisplayName: 'Stripe', vendorIcon: 'CreditCard',
  };

  it('groups 2+ same-vendor components under a vendor row collapsed by default', () => {
    render(<PaletteDrawer manifests={[slackA, slackB, stripeA]} onClose={noop} />);
    // Slack appears as a vendor header.
    expect(screen.getByText('Slack')).toBeInTheDocument();
    // Children are not visible (collapsed default) — children would render with prefix stripped to 'A'/'B' when expanded.
    expect(screen.queryByText('Slack A')).not.toBeInTheDocument();
    expect(screen.queryByText('Slack B')).not.toBeInTheDocument();
    // Stripe is solo => leaf with full label.
    expect(screen.getByText('Stripe Charge')).toBeInTheDocument();
  });

  it('clicking a vendor header expands its children with vendor prefix stripped', () => {
    render(<PaletteDrawer manifests={[slackA, slackB, stripeA]} onClose={noop} />);
    fireEvent.click(screen.getByText('Slack').closest('button')!);
    // Children visible with vendor prefix stripped (Task 8 stripVendorPrefix behavior).
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    // Full prefixed label is NOT shown (the strip happened).
    expect(screen.queryByText('Slack A')).not.toBeInTheDocument();
  });

  it('non-empty search flattens grouping — children render as a flat list with full names', () => {
    render(<PaletteDrawer manifests={[slackA, slackB, stripeA]} onClose={noop} />);
    fireEvent.change(screen.getByPlaceholderText(/search/i), { target: { value: 'slack' } });
    // No vendor sub-grouping in flat search results — full prefixed labels show.
    expect(screen.getByText('Slack A')).toBeInTheDocument();
    expect(screen.getByText('Slack B')).toBeInTheDocument();
  });

  it('collapse state survives a search round-trip', () => {
    render(<PaletteDrawer manifests={[slackA, slackB, stripeA]} onClose={noop} />);
    // Expand Slack.
    fireEvent.click(screen.getByText('Slack').closest('button')!);
    expect(screen.getByText('A')).toBeInTheDocument();
    // Search (flattens).
    const search = screen.getByPlaceholderText(/search/i);
    fireEvent.change(search, { target: { value: 'slack' } });
    expect(screen.getByText('Slack A')).toBeInTheDocument();
    // Clear search — vendor row returns and remains EXPANDED.
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByText('Slack')).toBeInTheDocument(); // header reappears
    expect(screen.getByText('A')).toBeInTheDocument();     // still expanded
  });
});

// WEB-XUX-004: onAddComponent must reach PaletteItem through every rendering
// path the drawer has — a flat section leaf and the "Other" unknown-category
// bucket (vendor-grouped rows are covered by VendorRow.test.tsx).
describe('PaletteDrawer — onAddComponent wiring', () => {
  it('forwards onAddComponent to a flat section leaf item', () => {
    const onAddComponent = vi.fn();
    render(<PaletteDrawer manifests={fixture} onClose={noop} onAddComponent={onAddComponent} />);
    fireEvent.click(screen.getByText('Conditional').closest('button')!);
    expect(onAddComponent).toHaveBeenCalledWith('core.c');
  });

  it('forwards onAddComponent to items in the "Other" unknown-category bucket', () => {
    const other: ComponentManifestDTO = {
      componentId: 'files.upload', vendor: 'files', name: 'upload', displayName: 'Upload File',
      description: '', icon: '', category: ComponentCategoryENUM.FILES,
      kind: ComponentKindENUM.ACTION, version: 1, changelog: [], inputs: [], outputs: [],
    };
    const onAddComponent = vi.fn();
    render(<PaletteDrawer manifests={[other]} onClose={noop} onAddComponent={onAddComponent} />);
    // The "Other" section starts expanded.
    fireEvent.click(screen.getByText('Upload File').closest('button')!);
    expect(onAddComponent).toHaveBeenCalledWith('files.upload');
  });
});
