import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { PaletteItem } from './PaletteItem';

const m: ComponentManifestDTO = {
  componentId: 'adp.adp_auth', vendor: 'adp', name: 'adp_auth',
  displayName: 'ADP Auth', description: 'Authenticates ADP', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION,
  version: 1, inputs: [], outputs: [],
};

describe('PaletteItem', () => {
  it('renders displayName', () => {
    render(<PaletteItem manifest={m} />);
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
  });

  it('sets dataTransfer.componentId on dragstart', () => {
    render(<PaletteItem manifest={m} />);
    const item = screen.getByRole('button', { name: /ADP Auth/i });
    const setData = vi.fn();
    const event = new Event('dragstart', { bubbles: true }) as unknown as DragEvent;
    Object.defineProperty(event, 'dataTransfer', { value: { setData, effectAllowed: '' } });
    item.dispatchEvent(event);
    expect(setData).toHaveBeenCalledWith('application/x-ib-component', 'adp.adp_auth');
  });
});
