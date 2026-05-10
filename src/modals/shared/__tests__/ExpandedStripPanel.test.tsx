import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ExpandedStripPanel } from '../ExpandedStripPanel';
import type { FieldRow } from '../scanFields';

const rows: FieldRow[] = [
  { nodeId: 'n1', fieldName: 'apiKey', componentDisplayName: 'OpenAI', fieldDisplayName: 'API Key', kind: 'SECRET_LOCKED', currentValue: '••••••••' },
  { nodeId: 'n1', fieldName: 'prompt', componentDisplayName: 'OpenAI', fieldDisplayName: 'Prompt', kind: 'OPTIONAL', currentValue: 'hi' },
  { nodeId: 'n2', fieldName: 'note', componentDisplayName: 'Filter', fieldDisplayName: 'Note', kind: 'OPTIONAL', currentValue: 'foo' },
];

describe('ExpandedStripPanel', () => {
  it('renders one row per field, secrets locked, others toggleable', () => {
    const onChange = vi.fn();
    render(<ExpandedStripPanel rows={rows} blankedSet={new Set()} onChange={onChange} />);

    expect(screen.getByText('API Key')).toBeInTheDocument();
    expect(screen.getByText('Always blanked')).toBeInTheDocument();

    const promptCheckbox = screen.getByRole('checkbox', { name: /Prompt/i });
    expect(promptCheckbox).not.toBeChecked();
    fireEvent.click(promptCheckbox);
    expect(onChange).toHaveBeenCalledWith(expect.any(Set));
    const newSet: Set<string> = onChange.mock.calls[0]![0];
    expect(newSet.has('n1::prompt')).toBe(true);
  });

  it('[Blank all] toggles all OPTIONAL rows but not SECRET_LOCKED ones', () => {
    const onChange = vi.fn();
    render(<ExpandedStripPanel rows={rows} blankedSet={new Set()} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Blank all/i }));
    const newSet: Set<string> = onChange.mock.calls[0]![0];
    expect(newSet.has('n1::prompt')).toBe(true);
    expect(newSet.has('n2::note')).toBe(true);
    expect(newSet.has('n1::apiKey')).toBe(false);
  });

  it('[Keep all] empties the set of OPTIONAL blanks', () => {
    const onChange = vi.fn();
    render(<ExpandedStripPanel rows={rows} blankedSet={new Set(['n1::prompt', 'n2::note'])} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Keep all/i }));
    const newSet: Set<string> = onChange.mock.calls[0]![0];
    expect(newSet.size).toBe(0);
  });
});
