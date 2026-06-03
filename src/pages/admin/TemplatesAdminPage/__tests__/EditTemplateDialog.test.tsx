import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EditTemplateDialog } from '../EditTemplateDialog';
import { TemplateScopeENUM } from '@/api/templates/types';
import { TemplateStatusENUM } from '@kineticflux/shared-dto/enums/index';
import type { TemplateRowDTO, CategoryRowDTO } from '@/api/templates/types';

const baseRow: TemplateRowDTO = {
  templateId: 'aaaaaaaa-0000-0000-0000-000000000001',
  scope: TemplateScopeENUM.PLATFORM,
  organizationId: null,
  name: 'My Template',
  description: null,
  icon: 'FileText',
  gradient: '3',
  status: TemplateStatusENUM.ACTIVE,
  categories: [],
  createdBy: null,
  createdAt: new Date('2025-01-01'),
  lockVersion: 1,
  updatedBy: null,
  updatedAt: new Date('2025-01-01'),
  aiSummary: null,
  aiUsageNotes: null,
};

const noCategories: CategoryRowDTO[] = [];

describe('EditTemplateDialog', () => {
  it('renders pickers, not raw text inputs for icon and gradient', () => {
    render(
      <EditTemplateDialog
        row={baseRow}
        categories={noCategories}
        onClose={vi.fn()}
        onSave={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    // Old text inputs must be gone
    expect(screen.queryByPlaceholderText('e.g. ⚙')).toBeNull();
    expect(screen.queryByPlaceholderText('e.g. from-blue-500')).toBeNull();

    // IconPickerField renders an SVG (Lucide icon)
    const svgs = document.querySelectorAll('svg');
    expect(svgs.length).toBeGreaterThan(0);

    // GradientPickerField renders swatch buttons
    const swatches = screen.getAllByRole('button', { name: /Gradient \d+/ });
    expect(swatches.length).toBeGreaterThan(0);
  });

  it('icon onChange propagates: selecting an icon calls onSave with the chosen name', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EditTemplateDialog
        row={baseRow}
        categories={noCategories}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    // Open the icon popover
    const changeBtn = screen.getByRole('button', { name: /change/i });
    fireEvent.click(changeBtn);

    // Pick a specific icon from the grid (grid items have role="option")
    const webhookBtn = await screen.findByRole('option', { name: /^Webhook$/ });
    fireEvent.click(webhookBtn);

    // Submit the form
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    expect(onSave).toHaveBeenCalledOnce();
    const [, body] = onSave.mock.calls[0] as [string, { icon: string }];
    expect(body.icon).toBe('Webhook');
  });

  it('gradient onChange propagates: clicking swatch passes index string to onSave', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EditTemplateDialog
        row={baseRow}
        categories={noCategories}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    // Click the 5th swatch (index "4")
    const swatches = screen.getAllByRole('button', { name: /Gradient \d+/ });
    const swatch4 = swatches[4];
    if (!swatch4) throw new Error('Expected at least 5 gradient swatches');
    fireEvent.click(swatch4);

    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    expect(onSave).toHaveBeenCalledOnce();
    const [, body] = onSave.mock.calls[0] as [string, { gradient: string }];
    expect(body.gradient).toBe('4');
  });

  it('null gradient defaults to "0" — first swatch has aria-pressed="true"', () => {
    render(
      <EditTemplateDialog
        row={{ ...baseRow, gradient: null }}
        categories={noCategories}
        onClose={vi.fn()}
        onSave={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const firstSwatch = screen.getByRole('button', { name: 'Gradient 1' });
    expect(firstSwatch.getAttribute('aria-pressed')).toBe('true');
  });
});
