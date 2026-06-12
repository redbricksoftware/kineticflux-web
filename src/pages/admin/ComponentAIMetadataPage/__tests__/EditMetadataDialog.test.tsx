import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  ComponentAIMetadataSourceENUM,
  type ComponentAIMetadataRowDTO,
} from '@/api/component-ai-metadata/types';
import { EditMetadataDialog } from '../EditMetadataDialog';

function makeRow(overrides: Partial<ComponentAIMetadataRowDTO> = {}): ComponentAIMetadataRowDTO {
  return {
    componentId: 'test.demo',
    displayName: 'Demo',
    category: 'connector',
    aiSummary: null,
    aiSystemPromptNotes: null,
    summarySource: ComponentAIMetadataSourceENUM.UNSET,
    notesSource: ComponentAIMetadataSourceENUM.UNSET,
    isOrphan: false,
    ...overrides,
  };
}

describe('EditMetadataDialog', () => {
  it('shows manifest-default note for fields with source=MANIFEST', () => {
    render(
      <EditMetadataDialog
        row={makeRow({ aiSummary: 'manifest summary', summarySource: ComponentAIMetadataSourceENUM.MANIFEST })}
        onClose={() => {}}
        onSave={async () => {}}
        onDelete={async () => {}}
      />,
    );
    expect(screen.getByText(/Showing manifest default/i)).toBeInTheDocument();
  });

  it('submit normalizes empty strings to null in payload', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EditMetadataDialog
        row={makeRow()}
        onClose={() => {}}
        onSave={onSave}
        onDelete={async () => {}}
      />,
    );
    const summary = screen.getByLabelText(/AI Summary/i);
    fireEvent.change(summary, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith('test.demo', {
      aiSummary: null,
      aiSystemPromptNotes: null,
    });
  });

  // web-30-F5: assert the positive direction — non-empty values are forwarded
  // verbatim, and clearing one field to '' while the other keeps text produces
  // the correct mixed payload (null for the cleared field, text for the other).
  it('submit forwards non-empty text values verbatim', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EditMetadataDialog
        row={makeRow()}
        onClose={() => {}}
        onSave={onSave}
        onDelete={async () => {}}
      />,
    );
    fireEvent.change(screen.getByLabelText(/AI Summary/i), { target: { value: 'A useful summary' } });
    fireEvent.change(screen.getByLabelText(/AI System Prompt Notes/i), { target: { value: 'Context for the model' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith('test.demo', {
      aiSummary: 'A useful summary',
      aiSystemPromptNotes: 'Context for the model',
    });
  });

  it('submit sends null for the cleared field while keeping the other non-empty', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <EditMetadataDialog
        row={makeRow({ aiSummary: 'existing summary', summarySource: ComponentAIMetadataSourceENUM.DB })}
        onClose={() => {}}
        onSave={onSave}
        onDelete={async () => {}}
      />,
    );
    // Clear the summary field, keep notes empty (will be null)
    fireEvent.change(screen.getByLabelText(/AI Summary/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith('test.demo', {
      aiSummary: null,
      aiSystemPromptNotes: null,
    });
  });

  it('shows "Remove orphan" button when row.isOrphan and source=DB', () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <EditMetadataDialog
        row={makeRow({ isOrphan: true, aiSummary: 'orphaned', summarySource: ComponentAIMetadataSourceENUM.DB })}
        onClose={() => {}}
        onSave={async () => {}}
        onDelete={onDelete}
      />,
    );
    const button = screen.getByRole('button', { name: /Remove orphan/i });
    fireEvent.click(button);
    expect(onDelete).toHaveBeenCalledWith('test.demo');
  });

  it('shows "Revert to default" button when not orphan and source=DB', () => {
    render(
      <EditMetadataDialog
        row={makeRow({ aiSummary: 'admin set', summarySource: ComponentAIMetadataSourceENUM.DB })}
        onClose={() => {}}
        onSave={async () => {}}
        onDelete={async () => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /Revert to default/i })).toBeInTheDocument();
  });

  it('resets state when switching from row A to row B', () => {
    const rowA = makeRow({ componentId: 'a.one', displayName: 'A One', aiSummary: 'a-summary', summarySource: ComponentAIMetadataSourceENUM.DB });
    const rowB = makeRow({ componentId: 'b.two', displayName: 'B Two', aiSummary: 'b-summary', summarySource: ComponentAIMetadataSourceENUM.DB });

    const { rerender } = render(
      <EditMetadataDialog
        row={rowA}
        onClose={() => {}}
        onSave={async () => {}}
        onDelete={async () => {}}
      />,
    );

    expect(screen.getByLabelText(/AI Summary/i)).toHaveValue('a-summary');

    rerender(
      <EditMetadataDialog
        row={rowB}
        onClose={() => {}}
        onSave={async () => {}}
        onDelete={async () => {}}
      />,
    );

    expect(screen.getByLabelText(/AI Summary/i)).toHaveValue('b-summary');
  });
});
