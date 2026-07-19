import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { RerunVersionDialog } from '../RerunVersionDialog';

describe('RerunVersionDialog', () => {
  it('renders the version-differs body copy', () => {
    render(
      <RerunVersionDialog open canRunLatest onCancel={vi.fn()} onChoose={vi.fn()} />,
    );
    expect(
      screen.getByText('The flow has been edited since this run. Choose which version to run.'),
    ).toBeInTheDocument();
  });

  it('calls onChoose with CURRENT when "Run latest published version" is clicked', () => {
    const onChoose = vi.fn();
    render(<RerunVersionDialog open canRunLatest onCancel={vi.fn()} onChoose={onChoose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run latest published version' }));

    expect(onChoose).toHaveBeenCalledWith(RerunVersionModeENUM.CURRENT);
  });

  it('calls onChoose with ORIGINAL when "Run the version this run used" is clicked', () => {
    const onChoose = vi.fn();
    render(<RerunVersionDialog open canRunLatest onCancel={vi.fn()} onChoose={onChoose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Run the version this run used' }));

    expect(onChoose).toHaveBeenCalledWith(RerunVersionModeENUM.ORIGINAL);
  });

  it('disables "Run latest published version" with a publish-first hint when canRunLatest is false', () => {
    render(<RerunVersionDialog open canRunLatest={false} onCancel={vi.fn()} onChoose={vi.fn()} />);

    const runLatest = screen.getByRole('button', { name: 'Run latest published version' });
    expect(runLatest).toBeDisabled();
    expect(runLatest).toHaveAttribute('title', 'Publish the flow first');
  });

  it('calls onCancel without firing onChoose when Cancel is clicked', () => {
    const onCancel = vi.fn();
    const onChoose = vi.fn();
    render(<RerunVersionDialog open canRunLatest onCancel={onCancel} onChoose={onChoose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalled();
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('renders nothing interactive when closed', () => {
    render(<RerunVersionDialog open={false} canRunLatest onCancel={vi.fn()} onChoose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Run latest published version' })).toBeNull();
  });
});
