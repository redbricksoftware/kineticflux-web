import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb, ListChecks, Sparkles, X } from 'lucide-react';
import { DeleteButton, IconButton, Input, SaveButton } from '@/components/ui';
import { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';
import type { FlowTodoItemRead } from '@/api/flow-todos';

export interface EditorPatch {
  text?: string;
  kind?: FlowTodoKindENUM;
}

export interface EditorPaneProps {
  item: FlowTodoItemRead;
  canEdit: boolean;
  assistEnabled: boolean;
  /** Whether it was saved. Says itself what went wrong if not. */
  onSave: (patch: EditorPatch) => Promise<boolean>;
  onDelete: () => void;
  onAssist: () => void;
  onClose: () => void;
}

/** What the person changed here and the item does not have. */
function diffEditor(item: FlowTodoItemRead, edited: EditorPatch): EditorPatch | null {
  const patch: EditorPatch = {};
  const trimmed = edited.text?.trim();
  if (trimmed && trimmed !== item.text) patch.text = trimmed;
  if (edited.kind !== undefined && edited.kind !== item.kind) patch.kind = edited.kind;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** `edited` without the fields that `sent` has with the same value. */
function without(edited: EditorPatch, sent: EditorPatch): EditorPatch {
  const rest = { ...edited };
  if (sent.text !== undefined && rest.text?.trim() === sent.text) delete rest.text;
  if (sent.kind !== undefined && rest.kind === sent.kind) delete rest.kind;
  return rest;
}

export function EditorPane({ item, canEdit, assistEnabled, onSave, onDelete, onAssist, onClose }: EditorPaneProps) {
  const { t, i18n } = useTranslation('canvas');
  // Only what was changed here. The rest shows the item as it is now, so that the change of
  // somebody else is seen, and is not undone by closing the pane (web-029-03). The parent keys
  // the pane by flowTodoItemId, so another item starts afresh.
  const [edited, setEdited] = useState<EditorPatch>({});
  const text = edited.text ?? item.text;
  const kind = edited.kind ?? item.kind;
  // Back to what the item has is no change of this person.
  const setText = (value: string) => setEdited(({ text: _, ...rest }) => (value === item.text ? rest : { ...rest, text: value }));
  const setKind = (value: FlowTodoKindENUM) => setEdited(({ kind: _, ...rest }) => (value === item.kind ? rest : { ...rest, kind: value }));
  /** Without an answer yet. */
  const sendingRef = useRef<Array<{ patch: EditorPatch; saved: Promise<boolean> }>>([]);

  const save = () => {
    const patch = diffEditor(item, sendingRef.current.reduce((rest, s) => without(rest, s.patch), edited));
    if (!patch) return;
    const sending = { patch, saved: onSave(patch) };
    sendingRef.current.push(sending);
    void sending.saved.then((saved) => {
      sendingRef.current = sendingRef.current.filter((s) => s !== sending);
      // Only now: what could not be saved stays typed. And from now on whoever changes it did so later (web-924-01, -02).
      if (saved) setEdited((prev) => without(prev, patch));
    });
  };

  // Implicit save: flush a dirty draft when the pane unmounts (row switch / pane close).
  // The ref is refreshed in its own post-commit effect (not during render) so the
  // unmount cleanup below always reads the latest draft without mutating a ref mid-render.
  const ref = useRef({ item, edited, canEdit, onSave });
  useEffect(() => {
    ref.current = { item, edited, canEdit, onSave };
  });
  // Deleting the item also unmounts the pane; without this guard the unmount-flush
  // below would race an implicit-save PATCH against the DELETE for the same row.
  const deletingRef = useRef(false);
  const handleDelete = () => {
    deletingRef.current = true;
    onDelete();
  };
  useEffect(() => () => {
    if (deletingRef.current) return;
    const { item: i, edited: e, canEdit: may, onSave: cb } = ref.current;
    if (!may) return;
    const sending = sendingRef.current;
    const patch = diffEditor(i, sending.reduce((rest, s) => without(rest, s.patch), e));
    if (patch) void cb(patch);
    // Closed before the answer: what then turns out not to be saved is sent as if the pane were closed after it.
    for (const { patch: sent, saved } of sending) {
      void saved.then((ok) => {
        const again: EditorPatch = {};
        if (sent.text !== undefined && e.text?.trim() === sent.text) again.text = sent.text;
        if (sent.kind !== undefined && e.kind === sent.kind) again.kind = sent.kind;
        if (!ok && Object.keys(again).length > 0) void cb(again);
      });
    }
  }, []);

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(iso));

  return (
    <div data-testid="todos-editor-pane" className="flex w-[340px] shrink-0 flex-col gap-3 rounded-lg border border-black/10 bg-black/[0.02] p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('todos.editor.itemLabel')}</span>
        <IconButton
          type="button"
          data-testid="todos-editor-close"
          title={t('todos.editor.close')}
          aria-label={t('todos.editor.close')}
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      <Input
        data-testid="todos-editor-text"
        value={text}
        maxLength={500}
        disabled={!canEdit}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
      />

      <div>
        <div className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('todos.editor.typeLabel')}</div>
        <div className="flex rounded-full border border-black/10 dark:border-white/15" role="group">
          {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control (Todo/Idea); no intent toggle variant for segmented button groups */}
          <button
            type="button"
            data-testid="todos-editor-kind-todo"
            aria-pressed={kind === FlowTodoKindENUM.TODO}
            disabled={!canEdit}
            onClick={() => setKind(FlowTodoKindENUM.TODO)}
            className={`flex items-center gap-1 rounded-l-full px-2.5 py-1.5 text-xs ${kind === FlowTodoKindENUM.TODO ? 'bg-indigo-600 text-white' : 'text-foreground/70'}`}
          >
            <ListChecks className="h-3.5 w-3.5" /> {t('todos.kind.TODO')}
          </button>
          {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented control (Todo/Idea); no intent toggle variant for segmented button groups */}
          <button
            type="button"
            data-testid="todos-editor-kind-idea"
            aria-pressed={kind === FlowTodoKindENUM.IDEA}
            disabled={!canEdit}
            onClick={() => setKind(FlowTodoKindENUM.IDEA)}
            className={`flex items-center gap-1 rounded-r-full px-2.5 py-1.5 text-xs ${kind === FlowTodoKindENUM.IDEA ? 'bg-indigo-600 text-white' : 'text-foreground/70'}`}
          >
            <Lightbulb className="h-3.5 w-3.5" /> {t('todos.kind.IDEA')}
          </button>
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t('todos.editor.activityLabel')}</div>
        <p data-testid="todos-editor-added-line" className="text-xs text-muted-foreground">
          {t('todos.editor.addedLine', { name: item.createdByName || t('todos.someone'), date: fmtDate(item.createdAt) })}
        </p>
        {item.completedAt ? (
          <p data-testid="todos-editor-completed-line" className="text-xs text-muted-foreground">
            {t('todos.editor.completedLine', { name: item.completedByName || t('todos.someone'), date: fmtDate(item.completedAt) })}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{t('todos.editor.notCompleted')}</p>
        )}
      </div>

      {canEdit && (
        <div className="mt-auto flex items-center gap-2">
          <SaveButton type="button" data-testid="todos-editor-save" onClick={save}>{t('todos.editor.save')}</SaveButton>
          {assistEnabled && (
            <IconButton
              type="button"
              data-testid="todos-editor-assist"
              title={t('todos.row.assist')}
              aria-label={t('todos.row.assist')}
              onClick={onAssist}
              className="flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
            >
              <Sparkles className="h-3.5 w-3.5" /> {t('todos.row.assist')}
            </IconButton>
          )}
          <DeleteButton type="button" data-testid="todos-editor-delete" onClick={handleDelete} className="ml-auto">
            {t('todos.row.delete')}
          </DeleteButton>
        </div>
      )}
    </div>
  );
}
