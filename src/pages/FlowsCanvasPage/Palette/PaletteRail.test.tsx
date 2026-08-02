import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import i18n from 'i18next';
import { ComponentCategoryENUM } from '@kineticflux/shared-dto/enums/index';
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
    // Each category has an aria-label matching its TRANSLATED label
    // (WEB-QUAL-008: cat.label is an i18n key in the 'canvas' namespace, not
    // literal display text).
    for (const cat of RAIL_CATEGORIES) {
      expect(
        screen.getByRole('button', { name: i18n.t(cat.label, { ns: 'canvas' }) }),
      ).toBeInTheDocument();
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
