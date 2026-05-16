import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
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
  const children = [
    child({ componentId: 'slack.a', displayName: 'Slack A' }),
    child({ componentId: 'slack.b', displayName: 'Slack B' }),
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
    expect(screen.queryByText('A')).not.toBeInTheDocument();
    expect(screen.queryByText('B')).not.toBeInTheDocument();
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
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.queryByText('Slack A')).not.toBeInTheDocument();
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
