import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SecretInput } from './SecretInput';

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: ({ value, onChange }: { value?: string; onChange: (id: string) => void }) => (
    <button data-testid="picker" data-value={value} onClick={() => onChange('new-id')}>
      pick
    </button>
  ),
}));

describe('SecretInput', () => {
  it('passes the current value to SecretPicker', () => {
    render(<SecretInput organizationId="o" value="abc" onChange={vi.fn()} />);
    expect(screen.getByTestId('picker')).toHaveAttribute('data-value', 'abc');
  });
  it('forwards SecretPicker.onChange', () => {
    const onChange = vi.fn();
    render(<SecretInput organizationId="o" value={undefined} onChange={onChange} />);
    screen.getByTestId('picker').click();
    expect(onChange).toHaveBeenCalledWith('new-id');
  });
});
