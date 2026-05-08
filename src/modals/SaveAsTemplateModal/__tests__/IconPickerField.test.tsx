import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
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
});
