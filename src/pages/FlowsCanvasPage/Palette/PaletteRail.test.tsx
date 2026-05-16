import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { PaletteRail } from './PaletteRail';
import { RAIL_CATEGORIES } from './categories';

const noEmpty = new Set<ComponentCategoryENUM>();

describe('PaletteRail', () => {
  it('renders one button per rail category', () => {
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
      />,
    );
    // Each category has an aria-label matching its label.
    for (const cat of RAIL_CATEGORIES) {
      expect(screen.getByRole('button', { name: cat.label })).toBeInTheDocument();
    }
  });

  it('does not render a "+" or "Add component" button', () => {
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: /add component/i })).not.toBeInTheDocument();
  });

  it('calls onCategoryClick with the correct key', () => {
    const onClick = vi.fn();
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={onClick}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Triggers' }));
    expect(onClick).toHaveBeenCalledWith(ComponentCategoryENUM.TRIGGER);
  });

  it('active category button has ring class', () => {
    render(
      <PaletteRail
        activeCategoryKey={ComponentCategoryENUM.TRIGGER}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Triggers' });
    expect(btn.className).toContain('ring-2');
  });

  it('empty category button has aria-disabled and does not call onCategoryClick', () => {
    const onClick = vi.fn();
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={new Set([ComponentCategoryENUM.TRIGGER])}
        onCategoryClick={onClick}
      />,
    );
    const btn = screen.getByRole('button', { name: 'Triggers' });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('PaletteRail — auth toggle', () => {
  it('renders the auth toggle button when authSectionsPresent is true', () => {
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
        authSectionsPresent
        authPanelOpen={false}
        onToggleAuth={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /toggle auth panel/i })).toBeInTheDocument();
  });

  it('does NOT render the auth toggle when authSectionsPresent is false', () => {
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
        authSectionsPresent={false}
        authPanelOpen={false}
        onToggleAuth={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: /toggle auth panel/i })).not.toBeInTheDocument();
  });

  it('calls onToggleAuth when the auth button is clicked', () => {
    const onToggle = vi.fn();
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
        authSectionsPresent
        authPanelOpen={false}
        onToggleAuth={onToggle}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /toggle auth panel/i }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('active state (ring class) when authPanelOpen is true', () => {
    render(
      <PaletteRail
        activeCategoryKey={null}
        emptyCategoryKeys={noEmpty}
        onCategoryClick={() => {}}
        authSectionsPresent
        authPanelOpen
        onToggleAuth={() => {}}
      />,
    );
    const btn = screen.getByRole('button', { name: /toggle auth panel/i });
    expect(btn.className).toContain('ring-2');
  });
});
