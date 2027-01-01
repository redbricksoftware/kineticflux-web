import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RerunInputModeENUM, RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { RerunVersionDialog } from '../RerunVersionDialog';

describe('RerunVersionDialog', () => {
  it('renders the version-differs body copy', () => {
    render(
      <RerunVersionDialog open canRunLatest onCancel={vi.fn()} onChoose={vi.fn()} />,
    );
    expect(
      screen.getByText('This run used a different version than the currently published flow. Choose which version to run.'),
    ).toBeInTheDocument();
  });

  it('renders explicit draft and published version numbers when provided', () => {
    render(
      <RerunVersionDialog
        open
        canRunLatest
        versionInfo={{ runVersionNumber: 4, publishedVersionNumber: 3, isDraftRun: true }}
        onCancel={vi.fn()}
        onChoose={vi.fn()}
      />,
    );
    expect(
      screen.getByText('This run used draft v4, while v3 is published. Choose which version to run.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run draft v4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run published v3' })).toBeInTheDocument();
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

  // Final-review fix: versionMode=ORIGINAL + inputMode=NONE still 409s
  // FLOW_REQUIRES_INPUT server-side when the run's OWN version required
  // input, even though the CURRENT/published version might not. The dialog
  // must not offer that combo as if it would succeed.
  describe('version-blind over-offer guard (flowRequiresInputOriginal)', () => {
    it('disables "Run the version this run used" with a hint when the pending action is inputMode=NONE and flowRequiresInputOriginal is true', () => {
      render(
        <RerunVersionDialog
          open
          canRunLatest
          pendingInputMode={RerunInputModeENUM.NONE}
          flowRequiresInputOriginal
          onCancel={vi.fn()}
          onChoose={vi.fn()}
        />,
      );

      const runOriginal = screen.getByRole('button', { name: 'Run the version this run used' });
      expect(runOriginal).toBeDisabled();
      expect(runOriginal).toHaveAttribute('title', 'The original version requires input data');
    });

    it('does NOT disable "Run the version this run used" when the pending action is inputMode=ORIGINAL, even if flowRequiresInputOriginal is true', () => {
      render(
        <RerunVersionDialog
          open
          canRunLatest
          pendingInputMode={RerunInputModeENUM.ORIGINAL}
          flowRequiresInputOriginal
          onCancel={vi.fn()}
          onChoose={vi.fn()}
        />,
      );

      const runOriginal = screen.getByRole('button', { name: 'Run the version this run used' });
      expect(runOriginal).not.toBeDisabled();
      expect(runOriginal).not.toHaveAttribute('title');
    });

    it('does NOT disable "Run the version this run used" when flowRequiresInputOriginal is false, even for inputMode=NONE', () => {
      render(
        <RerunVersionDialog
          open
          canRunLatest
          pendingInputMode={RerunInputModeENUM.NONE}
          flowRequiresInputOriginal={false}
          onCancel={vi.fn()}
          onChoose={vi.fn()}
        />,
      );

      const runOriginal = screen.getByRole('button', { name: 'Run the version this run used' });
      expect(runOriginal).not.toBeDisabled();
    });

    it('clicking a disabled "Run the version this run used" does not call onChoose', () => {
      const onChoose = vi.fn();
      render(
        <RerunVersionDialog
          open
          canRunLatest
          pendingInputMode={RerunInputModeENUM.NONE}
          flowRequiresInputOriginal
          onCancel={vi.fn()}
          onChoose={onChoose}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Run the version this run used' }));
      expect(onChoose).not.toHaveBeenCalled();
    });
  });
});
