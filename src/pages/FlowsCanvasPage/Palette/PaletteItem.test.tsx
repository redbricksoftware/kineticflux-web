import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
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
