import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RunStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { StatusBadge } from '../StatusBadge';

describe('StatusBadge', () => {
  it('renders Running status', () => {
    render(<StatusBadge status={RunStatusENUM.RUNNING} />);
    expect(screen.getByText('Running')).toBeTruthy();
  });

  it('renders Completed for SUCCEEDED', () => {
    render(<StatusBadge status={RunStatusENUM.SUCCEEDED} />);
    expect(screen.getByText('Completed')).toBeTruthy();
  });

  it('renders Error for FAILED', () => {
    render(<StatusBadge status={RunStatusENUM.FAILED} />);
    expect(screen.getByText('Error')).toBeTruthy();
  });

  it('renders Queued status', () => {
    render(<StatusBadge status={RunStatusENUM.QUEUED} />);
    expect(screen.getByText('Queued')).toBeTruthy();
  });

  it('renders Timed out for TIMED_OUT', () => {
    render(<StatusBadge status={RunStatusENUM.TIMED_OUT} />);
    expect(screen.getByText('Timed out')).toBeTruthy();
  });

  it('renders Cancelled status', () => {
    render(<StatusBadge status={RunStatusENUM.CANCELLED} />);
    expect(screen.getByText('Cancelled')).toBeTruthy();
  });

  it('passes through className prop', () => {
    const { container } = render(
      <StatusBadge status={RunStatusENUM.SUCCEEDED} className="test-class" />,
    );
    expect(container.firstChild).toHaveProperty('className');
    expect((container.firstChild as HTMLElement).className).toContain('test-class');
  });
});
