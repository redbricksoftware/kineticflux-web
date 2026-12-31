import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { TimeRangeSelector } from './TimeRangeSelector';

describe('TimeRangeSelector keyboard navigation', () => {
  it('moves selection with ArrowRight and ArrowLeft keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <TimeRangeSelector value={TimeRangeENUM.LAST_24H} onChange={onChange} />,
    );

    const active = screen.getByRole('radio', { checked: true });
    active.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith(TimeRangeENUM.LAST_7D);

    rerender(<TimeRangeSelector value={TimeRangeENUM.LAST_7D} onChange={onChange} />);
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith(TimeRangeENUM.LAST_24H);
  });
});
