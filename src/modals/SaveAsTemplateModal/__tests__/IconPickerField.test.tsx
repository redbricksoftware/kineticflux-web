import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog } from '@/components/ui';
import IconPickerField from '@/components/common/IconPickerField';

describe('IconPickerField', () => {
  it('renders the trigger button without crashing for a valid icon name', () => {
    const { container } = render(<IconPickerField value="FileText" onChange={vi.fn()} />);
    // Lucide renders as an SVG with class containing "lucide-"
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('class') || '').toMatch(/lucide-/);
  });

  it('falls back to FileText when value is empty', () => {
    const { container } = render(<IconPickerField value="" onChange={vi.fn()} />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('class') || '').toMatch(/lucide-/);
  });

  it('does not throw when value is an unknown icon name', () => {
    const { container } = render(<IconPickerField value="ThisIconDoesNotExist" onChange={vi.fn()} />);
    // Falls back to FileText, so we still render an SVG
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
  });

  it('closes on Escape without the dialog around it (web-010-07)', async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose}>
        <IconPickerField value="FileText" onChange={vi.fn()} />
      </Dialog>,
    );
    const button = await screen.findByRole('button', { name: 'Change icon' });
    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(button).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
