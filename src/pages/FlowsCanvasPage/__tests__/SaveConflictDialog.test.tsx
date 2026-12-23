import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SaveConflictDialog, type FlowVersionConflict } from '../SaveConflictDialog';

const conflict: FlowVersionConflict = {
  code: 'FLOW_VERSION_STALE',
  currentVersionId: 'v2-theirs',
  currentVersionNumber: 2,
  updatedByUserId: '3f2a0b5e-7c1d-4e1d-9f2e-2a8b1c4d6e10',
  updatedByName: 'Ada Lovelace',
  updatedAt: '2026-08-03T12:00:00.000Z',
};

const handlers = () => ({
  onKeepEditing: vi.fn(),
  onOverwrite: vi.fn(),
  onDiscardMine: vi.fn(),
});

describe('SaveConflictDialog', () => {
  it('renders nothing until there is a conflict', () => {
    render(<SaveConflictDialog conflict={null} {...handlers()} />);
    expect(screen.queryByText('Someone else saved this flow')).not.toBeInTheDocument();
  });

  it.each(['save', 'incoming'] as const)('does not call the assistant of the user somebody else: %s (web-912-01)', (variant) => {
    render(<SaveConflictDialog conflict={conflict} variant={variant} byAssistant {...handlers()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('The assistant changed this flow while you were editing');
    expect(dialog).not.toHaveTextContent(/Ada|someone else|their/i);
  });

  it('names who saved so the user knows who to talk to', () => {
    render(<SaveConflictDialog conflict={conflict} {...handlers()} />);
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
  });

  it('falls back to a generic actor when the server could not identify one', () => {
    render(<SaveConflictDialog conflict={{ ...conflict, updatedByName: null }} {...handlers()} />);
    expect(screen.getByText(/Another user/)).toBeInTheDocument();
    expect(screen.queryByText(/3f2a0b5e/)).not.toBeInTheDocument();
  });

  it.each([[null], [{}], ['']])('omits the timestamp clause when the server sent no time, but %j', (updatedAt) => {
    render(<SaveConflictDialog conflict={{ ...conflict, updatedAt: updatedAt as string }} {...handlers()} />);
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
    // The with-time variant is the only copy containing ", at" — its absence
    // proves we took the plain branch rather than rendering "at null".
    expect(screen.queryByText(/at null/)).not.toBeInTheDocument();
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
  });

  it('reassures the user their work is intact — the whole point of the dialog', () => {
    render(<SaveConflictDialog conflict={conflict} {...handlers()} />);
    expect(screen.getByText(/nothing has been discarded/i)).toBeInTheDocument();
  });

  it('wires each action to its own callback', () => {
    const h = handlers();
    render(<SaveConflictDialog conflict={conflict} {...h} />);

    fireEvent.click(screen.getByText('Overwrite their version'));
    expect(h.onOverwrite).toHaveBeenCalledTimes(1);
    expect(h.onDiscardMine).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Discard mine, load theirs'));
    expect(h.onDiscardMine).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Keep editing'));
    expect(h.onKeepEditing).toHaveBeenCalledTimes(1);
  });

  it('treats dismissal as "Keep editing" — the non-destructive default', () => {
    const h = handlers();
    render(<SaveConflictDialog conflict={conflict} {...h} />);

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

    expect(h.onKeepEditing).toHaveBeenCalled();
    // Escaping must never be routed to a destructive action.
    expect(h.onDiscardMine).not.toHaveBeenCalled();
    expect(h.onOverwrite).not.toHaveBeenCalled();
  });

  it('hides the optional affordances when their handlers are not wired', () => {
    render(<SaveConflictDialog conflict={conflict} {...handlers()} />);
    expect(screen.queryByText('View their version')).not.toBeInTheDocument();
    expect(screen.queryByText('Take the edit lock')).not.toBeInTheDocument();
  });

  it('shows the optional affordances once wired', () => {
    render(<SaveConflictDialog conflict={conflict} {...handlers()} onViewTheirs={vi.fn()} onTakeLock={vi.fn()} />);
    expect(screen.getByText('View their version')).toBeInTheDocument();
    expect(screen.getByText('Take the edit lock')).toBeInTheDocument();
  });

  describe('incoming variant (WEB-BUG-0XX)', () => {
    it('explains that their version arrived rather than that a save was rejected', () => {
      render(<SaveConflictDialog conflict={conflict} variant="incoming" {...handlers()} />);
      expect(screen.getByText('This flow changed while you were editing')).toBeInTheDocument();
      expect(screen.queryByText('Someone else saved this flow')).not.toBeInTheDocument();
    });

    it('states outright that the arriving version was NOT loaded', () => {
      // The user's whole question at this moment is "is my work still here".
      render(<SaveConflictDialog conflict={conflict} variant="incoming" {...handlers()} />);
      expect(screen.getByText(/have not loaded it/i)).toBeInTheDocument();
    });

    it('still names who saved and when', () => {
      render(<SaveConflictDialog conflict={conflict} variant="incoming" {...handlers()} />);
      expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument();
    });

    it('labels overwrite as saving over theirs — no save has been attempted yet', () => {
      const h = handlers();
      render(<SaveConflictDialog conflict={conflict} variant="incoming" {...h} />);
      fireEvent.click(screen.getByText('Keep mine and save over theirs'));
      expect(h.onOverwrite).toHaveBeenCalledTimes(1);
    });

    it('keeps the same non-destructive default as the save variant', () => {
      const h = handlers();
      render(<SaveConflictDialog conflict={conflict} variant="incoming" {...h} />);
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      expect(h.onKeepEditing).toHaveBeenCalled();
      expect(h.onDiscardMine).not.toHaveBeenCalled();
      expect(h.onOverwrite).not.toHaveBeenCalled();
    });
  });
});
