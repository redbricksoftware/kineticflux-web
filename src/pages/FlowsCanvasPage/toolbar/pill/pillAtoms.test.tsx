import { render, screen } from '@testing-library/react';
import {
  PillContainer,
  PillDivider,
  PillQuietButton,
  PillCtaButton,
  PillNoticeButton,
  PillStatusChip,
} from './pillAtoms';

describe('pillAtoms', () => {
  it('PillContainer renders a frosted wrapping container constrained to its parent width', () => {
    render(
      <PillContainer>
        <span>x</span>
      </PillContainer>,
    );
    const el = screen.getByTestId('pill-container');
    expect(el.className).toContain('rounded-3xl');
    expect(el.className).toContain('max-w-full');
    expect(el.className).toContain('flex-wrap');
    expect(el.className).toContain('backdrop-blur-[14px]');
  });

  it('PillQuietButton renders children and honors active', () => {
    render(<PillQuietButton active>Deps</PillQuietButton>);
    const btn = screen.getByRole('button', { name: 'Deps' });
    expect(btn.className).toContain('rounded-full');
    expect(btn.className).toContain('bg-black/10');
  });

  it('PillCtaButton uses accent classes, danger switches to red', () => {
    const { rerender } = render(<PillCtaButton>Save</PillCtaButton>);
    expect(screen.getByRole('button', { name: 'Save' }).className).toContain('bg-emerald-600');
    rerender(<PillCtaButton danger>Stop</PillCtaButton>);
    expect(screen.getByRole('button', { name: 'Stop' }).className).toContain('bg-red-600');
  });

  it('PillNoticeButton uses amber treatment', () => {
    render(<PillNoticeButton>2 updates</PillNoticeButton>);
    expect(screen.getByRole('button', { name: '2 updates' }).className).toContain('bg-amber-600/15');
  });

  it('PillStatusChip renders tone dot and pulse only when asked', () => {
    const { rerender } = render(<PillStatusChip tone="amber">Unsaved</PillStatusChip>);
    expect(screen.getByTestId('pill-chip-dot').className).toContain('bg-amber-600');
    expect(screen.getByTestId('pill-chip-dot').className).not.toContain('animate-pulse');
    rerender(
      <PillStatusChip tone="blue" pulse>
        Running
      </PillStatusChip>,
    );
    expect(screen.getByTestId('pill-chip-dot').className).toContain('motion-safe:animate-pulse');
  });

  it('PillDivider is aria-hidden', () => {
    render(<PillDivider />);
    expect(screen.getByTestId('pill-divider')).toHaveAttribute('aria-hidden', 'true');
  });
});
