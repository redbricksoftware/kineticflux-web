import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  ComponentAIMetadataSourceENUM,
  type ComponentAIMetadataRowDTO,
  type UpsertPayload,
} from '@/api/component-ai-metadata/types';

interface Props {
  row: ComponentAIMetadataRowDTO | null; // null = closed
  onClose: () => void;
  onSave: (componentId: string, body: UpsertPayload) => Promise<void>;
  onDelete: (componentId: string) => Promise<void>;
  isSaving?: boolean;
  isDeleting?: boolean;
}

const SUMMARY_MAX = 2000;
const NOTES_MAX = 8000;

export function EditMetadataDialog({ row, onClose, onSave, onDelete, isSaving, isDeleting }: Props) {
  // State is initialized from row on mount via lazy initializer. The
  // `key={row.componentId}` on Dialog is not sufficient to force remount of
  // this component (Dialog is a Radix primitive that doesn't propagate key to
  // its consumers). We use a useEffect to reset state whenever the componentId
  // changes, ensuring row B's values replace row A's when the user switches rows.
  const [summary, setSummary] = useState(row?.aiSummary ?? '');
  const [notes, setNotes] = useState(row?.aiSystemPromptNotes ?? '');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSummary(row?.aiSummary ?? '');
    setNotes(row?.aiSystemPromptNotes ?? '');
  }, [row?.componentId]);

  if (!row) return null;

  const hasDbRow =
    row.summarySource === ComponentAIMetadataSourceENUM.DB ||
    row.notesSource === ComponentAIMetadataSourceENUM.DB;

  const title = row.displayName ?? row.componentId;

  return (
    <Dialog key={row.componentId} open={row !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <p className="text-xs text-muted-fg">{row.componentId}</p>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void onSave(row.componentId, {
              aiSummary: summary === '' ? null : summary,
              aiSystemPromptNotes: notes === '' ? null : notes,
            });
          }}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">AI Summary</span>
            <Textarea
              aria-label="AI Summary"
              placeholder="Short AI-facing description used for matching and search."
              rows={3}
              maxLength={SUMMARY_MAX}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
            <div className="flex justify-between text-[11px] text-muted-fg">
              {row.summarySource === ComponentAIMetadataSourceENUM.MANIFEST ? (
                <span>Showing manifest default — your save will create an override.</span>
              ) : <span />}
              <span>{summary.length} / {SUMMARY_MAX}</span>
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">AI System Prompt Notes</span>
            <Textarea
              aria-label="AI System Prompt Notes"
              placeholder="When / why / how to use this component for AI agents."
              rows={8}
              maxLength={NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="flex justify-between text-[11px] text-muted-fg">
              {row.notesSource === ComponentAIMetadataSourceENUM.MANIFEST ? (
                <span>Showing manifest default — your save will create an override.</span>
              ) : <span />}
              <span>{notes.length} / {NOTES_MAX}</span>
            </div>
          </label>

          <DialogFooter className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            {hasDbRow ? (
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={() => void onDelete(row.componentId)}
              >
                {row.isOrphan ? 'Remove orphan' : 'Revert to default'}
              </Button>
            ) : null}
            <Button type="submit" disabled={isSaving}>{isSaving ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
