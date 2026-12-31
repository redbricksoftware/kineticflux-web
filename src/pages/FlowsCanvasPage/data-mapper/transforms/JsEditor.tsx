import { useEffect, useLayoutEffect, useRef } from 'react';
import { acceptCompletion, autocompletion } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript';
import { bracketMatching, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder as placeholderText } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { completeFromSchema, type JsScope } from './jsCompletion';

export interface JsEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** What the code can use, for the suggestions. */
  scope: JsScope;
  label: string;
  placeholder?: string;
  testId?: string;
}

const COLORS = HighlightStyle.define([
  { tag: tags.keyword, class: 'text-purple-700 dark:text-purple-400' },
  { tag: [tags.string, tags.special(tags.string)], class: 'text-green-700 dark:text-green-400' },
  { tag: [tags.number, tags.bool, tags.null], class: 'text-amber-700 dark:text-amber-400' },
  { tag: tags.propertyName, class: 'text-blue-700 dark:text-blue-400' },
  { tag: tags.comment, class: 'italic text-muted-fg' },
]);

const LOOK = EditorView.theme({
  '&': { height: '100%', fontSize: '12px', color: 'var(--color-fg)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono, monospace)', overflow: 'auto' },
  '.cm-cursor': { borderLeftColor: 'var(--color-fg)' },
  '.cm-tooltip': { backgroundColor: 'var(--color-card-bg)', color: 'var(--color-fg)', borderColor: 'var(--color-border)', zIndex: '50' },
  '.cm-completionDetail': { opacity: '0.7' },
});

/** The code box of the mapper. It suggests the fields of the source while typing. */
export default function JsEditor({ value, onChange, scope, label, placeholder = '', testId }: JsEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latest = useRef({ value, onChange, scope });
  useLayoutEffect(() => {
    latest.current = { value, onChange, scope };
  });

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          history(),
          drawSelection(),
          bracketMatching(),
          autocompletion({ icons: false }),
          // Tab takes a suggestion. Without one it goes to the next field, as everywhere else.
          keymap.of([{ key: 'Tab', run: acceptCompletion }, ...defaultKeymap, ...historyKeymap]),
          javascript(),
          javascriptLanguage.data.of({ autocomplete: completeFromSchema(() => latest.current.scope) }),
          syntaxHighlighting(COLORS),
          LOOK,
          EditorView.lineWrapping,
          placeholderText(placeholder),
          EditorView.contentAttributes.of({ 'aria-label': label, ...(testId && { 'data-testid': testId }) }),
          EditorView.updateListener.of((update) => {
            const text = update.state.doc.toString();
            if (update.docChanged && text !== latest.current.value) latest.current.onChange(text);
          }),
        ],
      }),
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, [label, placeholder, testId]);

  useEffect(() => {
    const doc = view.current?.state.doc;
    if (doc && doc.toString() !== value) view.current!.dispatch({ changes: { from: 0, to: doc.length, insert: value } });
  }, [value]);

  return <div ref={host} className="h-full" />;
}
