import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { PaletteDrawer } from './PaletteDrawer';

const fixture: ComponentManifestDTO[] = [
  { componentId: 'adp.a', vendor: 'adp', name: 'a', displayName: 'ADP Auth',
    description: 'auth', icon: '', category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION, version: 1, inputs: [], outputs: [] },
  { componentId: 'adp.b', vendor: 'adp', name: 'b', displayName: 'ADP Trigger',
    description: 'trigger', icon: '', category: ComponentCategoryENUM.TRIGGER,
    kind: ComponentKindENUM.TRIGGER, version: 1, inputs: [], outputs: [] },
  { componentId: 'core.c', vendor: 'core', name: 'c', displayName: 'Conditional',
    description: 'logic', icon: '', category: ComponentCategoryENUM.LOGIC,
    kind: ComponentKindENUM.ACTION, version: 1, inputs: [], outputs: [] },
];

describe('PaletteDrawer', () => {
  it('renders categories in fixed order, hides empty', () => {
    render(<PaletteDrawer manifests={fixture} />);
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(headings).toEqual(['Trigger', 'Connector', 'Logic']); // Agent / LLM / Input/Output absent
  });

  it('alphabetizes within a category by displayName', () => {
    const base = fixture[0]!;
    const more: ComponentManifestDTO[] = [
      { ...base, componentId: 'adp.z', name: 'z', displayName: 'Zebra' },
      { ...base }, // ADP Auth
    ];
    render(<PaletteDrawer manifests={more} />);
    const items = screen.getAllByRole('button').map((b) => b.textContent);
    expect(items[0]).toMatch(/ADP Auth/);
    expect(items[1]).toMatch(/Zebra/);
  });

  it('substring search filters across displayName + name + description', () => {
    render(<PaletteDrawer manifests={fixture} />);
    const search = screen.getByPlaceholderText(/search/i);
    fireEvent.change(search, { target: { value: 'trig' } });
    expect(screen.queryByText('ADP Auth')).not.toBeInTheDocument();
    expect(screen.getByText('ADP Trigger')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'AUTH' } });
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
  });
});

describe('PaletteDrawer compatibility filter', () => {
  it('shows a "Compatible with selection" pill with a Show all button when compatibleIds is set', () => {
    const onShowAll = vi.fn();
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={new Set(['adp.a'])}
        onShowAll={onShowAll}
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
        onShowAll={() => {}}
      />,
    );
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
    expect(screen.queryByText('ADP Trigger')).not.toBeInTheDocument();
    expect(screen.queryByText('Conditional')).not.toBeInTheDocument();
  });

  it('shows the empty-state message when compatibleIds yields no matches', () => {
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={new Set<string>()}
        onShowAll={() => {}}
      />,
    );
    expect(screen.getByText(/no compatible components/i)).toBeInTheDocument();
  });

  it('does not render the pill when compatibleIds is null', () => {
    render(
      <PaletteDrawer
        manifests={fixture}
        compatibleIds={null}
        onShowAll={() => {}}
      />,
    );
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
  });
});
