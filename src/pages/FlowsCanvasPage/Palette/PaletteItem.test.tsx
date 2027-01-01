import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { PaletteItem } from './PaletteItem';

const m: ComponentManifestDTO = {
  componentId: 'adp.adp_api_request', vendor: 'adp', name: 'adp_api_request',
  displayName: 'ADP API Request', description: 'Calls ADP APIs', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION,
  version: 1, changelog: [], inputs: [], outputs: [],
};

describe('PaletteItem', () => {
  it('renders displayName', () => {
    render(<PaletteItem manifest={m} />);
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
  });

  it('sets dataTransfer.componentId on dragstart', () => {
    render(<PaletteItem manifest={m} />);
    const item = screen.getByRole('button', { name: /ADP API Request/i });
    const setData = vi.fn();
    const event = new Event('dragstart', { bubbles: true }) as unknown as DragEvent;
    Object.defineProperty(event, 'dataTransfer', { value: { setData, effectAllowed: '' } });
    item.dispatchEvent(event);
    expect(setData).toHaveBeenCalledWith('application/x-ib-component', 'adp.adp_api_request');
  });
});

describe('PaletteItem — stripVendorPrefix', () => {
  it('strips the prefix when displayName starts with "<prefix> "', () => {
    const slackish = { ...m, displayName: 'Slack Add Reaction' };
    render(<PaletteItem manifest={slackish} stripVendorPrefix="Slack" />);
    expect(screen.getByText('Add Reaction')).toBeInTheDocument();
    expect(screen.queryByText('Slack Add Reaction')).not.toBeInTheDocument();
  });

  it('renders the full displayName when the prefix does not match', () => {
    const slackish = { ...m, displayName: 'Slack: Add Reaction' }; // colon, not space
    render(<PaletteItem manifest={slackish} stripVendorPrefix="Slack" />);
    expect(screen.getByText('Slack: Add Reaction')).toBeInTheDocument();
  });

  it('drag payload is unaffected by stripVendorPrefix', () => {
    const slackish = { ...m, componentId: 'slack.add_reaction', displayName: 'Slack Add Reaction' };
    render(<PaletteItem manifest={slackish} stripVendorPrefix="Slack" />);
    const item = screen.getByRole('button');
    const setData = vi.fn();
    const event = new Event('dragstart', { bubbles: true }) as unknown as DragEvent;
    Object.defineProperty(event, 'dataTransfer', { value: { setData, effectAllowed: '' } });
    item.dispatchEvent(event);
    expect(setData).toHaveBeenCalledWith('application/x-ib-component', 'slack.add_reaction');
  });
});

// WEB-XUX-004: drag was previously the ONLY way to place a component —
// keyboard/AT users had no equivalent. onAdd wires a real onClick, and a
// native <button> already fires click on Enter/Space, so no separate keydown
// handler is needed.
describe('PaletteItem — keyboard/click add (WEB-XUX-004)', () => {
  it('calls onAdd with the componentId when clicked', () => {
    const onAdd = vi.fn();
    render(<PaletteItem manifest={m} onAdd={onAdd} />);
    fireEvent.click(screen.getByRole('button', { name: /ADP API Request/i }));
    expect(onAdd).toHaveBeenCalledWith('adp.adp_api_request');
  });

  it('calls onAdd when activated via Enter from the keyboard', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();
    render(<PaletteItem manifest={m} onAdd={onAdd} />);
    await user.tab();
    expect(screen.getByRole('button', { name: /ADP API Request/i })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onAdd).toHaveBeenCalledWith('adp.adp_api_request');
  });

  it('calls onAdd when activated via Space from the keyboard', async () => {
    const onAdd = vi.fn();
    const user = userEvent.setup();
    render(<PaletteItem manifest={m} onAdd={onAdd} />);
    await user.tab();
    await user.keyboard(' ');
    expect(onAdd).toHaveBeenCalledWith('adp.adp_api_request');
  });

  it('does not throw and has no click handler when onAdd is omitted', () => {
    render(<PaletteItem manifest={m} />);
    const item = screen.getByRole('button', { name: /ADP API Request/i });
    expect(() => fireEvent.click(item)).not.toThrow();
  });

  it('sets an aria-label describing the add action when onAdd is provided', () => {
    const onAdd = vi.fn();
    render(<PaletteItem manifest={m} onAdd={onAdd} />);
    expect(screen.getByRole('button', { name: 'Add ADP API Request to the canvas' })).toBeInTheDocument();
  });

  it('renders fallback icons when manifest icon is unregistered', () => {
    const triggerManifest: ComponentManifestDTO = {
      ...m,
      componentId: 'custom.trigger',
      icon: 'nonexistent-trigger-icon',
      category: ComponentCategoryENUM.TRIGGER,
      kind: ComponentKindENUM.TRIGGER,
    };
    const { container, rerender } = render(<PaletteItem manifest={triggerManifest} />);
    expect(container.querySelector('svg.lucide-webhook')).toBeInTheDocument();

    const actionManifest: ComponentManifestDTO = {
      ...m,
      componentId: 'custom.action',
      icon: 'nonexistent-action-icon',
    };
    rerender(<PaletteItem manifest={actionManifest} />);
    expect(container.querySelector('svg.lucide-plug-2')).toBeInTheDocument();
  });
});
