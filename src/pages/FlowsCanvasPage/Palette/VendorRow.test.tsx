import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { VendorRow } from './VendorRow';

const child = (over: Partial<ComponentManifestDTO>): ComponentManifestDTO => ({
  componentId: 'slack.x',
  vendor: 'slack',
  name: 'x',
  displayName: 'Slack X',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [],
  vendorDisplayName: 'Slack',
  vendorIcon: 'MessageSquare',
  ...over,
});

describe('VendorRow', () => {
  // Use distinctive multi-word display names so stripped labels are unambiguous
  // (web-19-F5: single-char 'A'/'B' can collide with incidental text).
  const children = [
    child({ componentId: 'slack.add_reaction', displayName: 'Slack Add Reaction' }),
    child({ componentId: 'slack.send_message', displayName: 'Slack Send Message' }),
  ];

  it('renders the vendor display name and count', () => {
    render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={true}
        onToggle={() => {}}
      />,
    );
    expect(screen.getByText('Slack')).toBeInTheDocument();
    expect(screen.getByText('(2)')).toBeInTheDocument();
  });

  it('hides children when collapsed=true', () => {
    render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={true}
        onToggle={() => {}}
      />,
    );
    expect(screen.queryByText('Add Reaction')).not.toBeInTheDocument();
    expect(screen.queryByText('Send Message')).not.toBeInTheDocument();
  });

  it('shows children with vendor prefix stripped when collapsed=false', () => {
    render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={false}
        onToggle={() => {}}
      />,
    );
    // Stripped label: 'Slack Add Reaction' → 'Add Reaction'
    expect(screen.getByText('Add Reaction')).toBeInTheDocument();
    expect(screen.getByText('Send Message')).toBeInTheDocument();
    // Full prefixed names must NOT appear (prefix is stripped)
    expect(screen.queryByText('Slack Add Reaction')).not.toBeInTheDocument();
  });

  it('clicking the header toggles onToggle', () => {
    const onToggle = vi.fn();
    render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={true}
        onToggle={onToggle}
      />,
    );
    fireEvent.click(screen.getByText('Slack').closest('button')!);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('vendor header is not draggable', () => {
    render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={true}
        onToggle={() => {}}
      />,
    );
    const header = screen.getByText('Slack').closest('button')!;
    expect(header.getAttribute('draggable')).not.toBe('true');
  });

  it('exposes aria-expanded reflecting the collapsed state', () => {
    const { rerender } = render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={true}
        onToggle={() => {}}
      />,
    );
    expect(screen.getByText('Slack').closest('button')!.getAttribute('aria-expanded')).toBe(
      'false',
    );
    rerender(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={false}
        onToggle={() => {}}
      />,
    );
    expect(screen.getByText('Slack').closest('button')!.getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('WEB-XUX-004: forwards onAddComponent to each child PaletteItem', () => {
    const onAddComponent = vi.fn();
    render(
      <VendorRow
        vendorDisplayName="Slack"
        vendorIcon="MessageSquare"
        items={children}
        collapsed={false}
        onToggle={() => {}}
        onAddComponent={onAddComponent}
      />,
    );
    fireEvent.click(screen.getByText('Add Reaction').closest('button')!);
    expect(onAddComponent).toHaveBeenCalledWith('slack.add_reaction');
  });

  it('falls back to Plug2 when vendorIcon does not resolve', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <VendorRow
        vendorDisplayName="Mystery"
        vendorIcon="ThisDoesNotExist"
        items={children}
        collapsed={true}
        onToggle={() => {}}
      />,
    );
    // Render still works (no crash). The warn is conditional on import.meta.env.DEV which is true under vitest.
    expect(screen.getByText('Mystery')).toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('missing vendorIcon'));
    warnSpy.mockRestore();
  });
});
