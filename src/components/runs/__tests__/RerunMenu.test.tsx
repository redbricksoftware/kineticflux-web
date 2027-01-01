import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RerunInputModeENUM, RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RerunActions } from '@/api/runs/deriveRerunActions';
import { RerunMenu } from '../RerunMenu';

const singleEnabled: RerunActions = {
  actions: [{ key: 'none', inputMode: RerunInputModeENUM.NONE, disabled: false }],
  needsVersionChoice: false,
  canRunLatest: true,
  flowRequiresInputOriginal: false,
};

const singleDisabled: RerunActions = {
  actions: [
    {
      key: 'none',
      inputMode: RerunInputModeENUM.NONE,
      disabled: true,
      disabledReasonKey: 'runs:rerun.requiresInputNoData',
    },
  ],
  needsVersionChoice: false,
  canRunLatest: true,
  flowRequiresInputOriginal: false,
};

const twoActionsNoVersionChoice: RerunActions = {
  actions: [
    { key: 'original', inputMode: RerunInputModeENUM.ORIGINAL, disabled: false },
    { key: 'none', inputMode: RerunInputModeENUM.NONE, disabled: false },
  ],
  needsVersionChoice: false,
  canRunLatest: true,
  flowRequiresInputOriginal: false,
};

const twoActionsNeedsVersionChoice: RerunActions = {
  ...twoActionsNoVersionChoice,
  needsVersionChoice: true,
};

const twoActionsNeedsVersionChoiceOriginalRequiresInput: RerunActions = {
  ...twoActionsNeedsVersionChoice,
  flowRequiresInputOriginal: true,
};

describe('RerunMenu', () => {
  it('renders a single plain button (no chevron) when there is exactly one action', () => {
    render(<RerunMenu actions={singleEnabled} onRerun={vi.fn()} />);
    expect(screen.getByRole('button', { name: /re-run without input/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more rerun options/i })).toBeNull();
  });

  it('disables the single button and surfaces the disabled reason as a title', () => {
    render(<RerunMenu actions={singleDisabled} onRerun={vi.fn()} />);
    const btn = screen.getByRole('button', { name: /re-run without input/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute(
      'title',
      'This run has no recorded input to reuse, and the flow requires input.',
    );
  });

  it('renders a split button with a chevron when there is more than one action', () => {
    render(<RerunMenu actions={twoActionsNoVersionChoice} onRerun={vi.fn()} />);
    // Primary segment = first enabled action ('original').
    expect(screen.getByRole('button', { name: /re-run with original input/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /more rerun options/i })).toBeInTheDocument();
  });

  it('opening the chevron menu lists exactly the derived actions', async () => {
    const user = userEvent.setup();
    render(<RerunMenu actions={twoActionsNoVersionChoice} onRerun={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /more rerun options/i }));

    expect(await screen.findByRole('menuitem', { name: /re-run with original input/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /re-run without input/i })).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
  });

  it('immediately calls onRerun with just {inputMode} when needsVersionChoice is false', () => {
    const onRerun = vi.fn();
    render(<RerunMenu actions={twoActionsNoVersionChoice} onRerun={onRerun} />);

    fireEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));

    expect(onRerun).toHaveBeenCalledWith({ inputMode: RerunInputModeENUM.ORIGINAL });
    // No version dialog should have opened.
    expect(screen.queryByText(/this flow has changed/i)).toBeNull();
  });

  it('opens RerunVersionDialog first when needsVersionChoice is true, and maps the choice to versionMode', () => {
    const onRerun = vi.fn();
    render(<RerunMenu actions={twoActionsNeedsVersionChoice} onRerun={onRerun} />);

    fireEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));
    expect(onRerun).not.toHaveBeenCalled();
    expect(screen.getByText('Choose which version to run')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Run latest published version' }));

    expect(onRerun).toHaveBeenCalledWith({
      inputMode: RerunInputModeENUM.ORIGINAL,
      versionMode: RerunVersionModeENUM.CURRENT,
    });
  });

  it('maps "Run the version this run used" to versionMode ORIGINAL', () => {
    const onRerun = vi.fn();
    render(<RerunMenu actions={twoActionsNeedsVersionChoice} onRerun={onRerun} />);

    fireEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Run the version this run used' }));

    expect(onRerun).toHaveBeenCalledWith({
      inputMode: RerunInputModeENUM.ORIGINAL,
      versionMode: RerunVersionModeENUM.ORIGINAL,
    });
  });

  it('disables the CURRENT (latest) option in the version dialog when canRunLatest is false', () => {
    const onRerun = vi.fn();
    render(
      <RerunMenu
        actions={{ ...twoActionsNeedsVersionChoice, canRunLatest: false }}
        onRerun={onRerun}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));

    const runLatest = screen.getByRole('button', { name: 'Run latest published version' });
    expect(runLatest).toBeDisabled();
  });

  it('cancelling the version dialog does not call onRerun', async () => {
    const onRerun = vi.fn();
    render(<RerunMenu actions={twoActionsNeedsVersionChoice} onRerun={onRerun} />);

    fireEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onRerun).not.toHaveBeenCalled();
    // Headless UI plays a leave transition before unmounting — the dialog
    // title clears asynchronously, not within the same tick as the click.
    await waitFor(() => expect(screen.queryByText('This flow has changed')).toBeNull());
  });

  it('disables the primary button and hides the spinner-less icon while busy', () => {
    render(<RerunMenu actions={twoActionsNoVersionChoice} busy onRerun={vi.fn()} />);
    expect(screen.getByRole('button', { name: /re-run with original input/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /more rerun options/i })).toBeDisabled();
  });

  // Final-review fix: threads RerunActions.flowRequiresInputOriginal + the
  // pending action's inputMode through to RerunVersionDialog so it can
  // disable "Run the version this run used" for the NONE-action + flag combo.
  describe('version-blind over-offer guard (flowRequiresInputOriginal)', () => {
    it('disables "Run the version this run used" when the "none" action opens the version dialog and flowRequiresInputOriginal is true', async () => {
      const user = userEvent.setup();
      render(<RerunMenu actions={twoActionsNeedsVersionChoiceOriginalRequiresInput} onRerun={vi.fn()} />);

      await user.click(screen.getByRole('button', { name: /more rerun options/i }));
      await user.click(await screen.findByRole('menuitem', { name: /re-run without input/i }));

      const runOriginal = await screen.findByRole('button', { name: 'Run the version this run used' });
      expect(runOriginal).toBeDisabled();
      expect(runOriginal).toHaveAttribute('title', 'The original version requires input data');
    });

    it('does NOT disable "Run the version this run used" when the "original" action opens the version dialog, even if flowRequiresInputOriginal is true', () => {
      render(<RerunMenu actions={twoActionsNeedsVersionChoiceOriginalRequiresInput} onRerun={vi.fn()} />);

      // Primary segment = first enabled action = 'original' (inputMode ORIGINAL).
      fireEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));

      const runOriginal = screen.getByRole('button', { name: 'Run the version this run used' });
      expect(runOriginal).not.toBeDisabled();
    });
  });
});
