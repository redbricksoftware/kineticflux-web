import { lazy, Suspense } from 'react';
import type { JsEditorProps } from './JsEditor';

/** Only who writes code loads the editor for it. */
const JsEditor = lazy(() => import('./JsEditor'));

export function JsCode(props: JsEditorProps) {
  return (
    <div className="h-32 overflow-hidden rounded border border-border bg-card-bg focus-within:ring-2 focus-within:ring-indigo-400">
      <Suspense fallback={<pre className="p-1.5 text-xs text-muted-fg">{props.value}</pre>}>
        <JsEditor {...props} />
      </Suspense>
    </div>
  );
}
