import { describe, expect, it } from 'vitest';

/**
 * A refused action has exactly one message. The app's query client shows an alert
 * for every mutation whose hook has no `onError` (queryClient.ts), so a component
 * that shows the error itself needs a hook with `onError: shownByCaller`, and a
 * hook with that needs callers that all show it (web-902-01).
 *
 * This reads the source: what a component does with the error is in its text,
 * and there are too many of them to refuse every action in turn.
 */
const sources = Object.entries(
  import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.{test,spec}.{ts,tsx}', '!/src/mocks/**'], { query: '?raw', import: 'default', eager: true }),
);

/** The text from `at` (an opening bracket) up to the bracket that closes it. */
function block(text: string, at: number): string {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if ('({['.includes(text[i]!)) depth++;
    if (')}]'.includes(text[i]!) && --depth === 0) return text.slice(at, i + 1);
  }
  return text.slice(at);
}

/** The text up to the end of the block it is in. */
function enclosing(text: string): string {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') depth++;
    if (text[i] === '}' && --depth < 0) return text.slice(0, i);
  }
  return text;
}

const SHOWS = /variant: ?'error'|toast\.error\(|reportError\(|\bset\w*(Error|Problem|Reason|Reported)\w*\((?!null|false|'')|setStep\('commit-failed'|throw /;

/** Per hook around useMutation: the file, and what it does with an error. */
const hooks = new Map<string, { file: string; onError: 'none' | 'caller' | 'own'; handler: string }>();
for (const [file, text] of sources) {
  for (const { 1: name, index } of text.matchAll(/function (use[A-Z]\w*)\(/g)) {
    const body = text.slice(index).split(/\n(?:export )?(?:function|const) /, 1)[0]!;
    if (/\buseMutation[<(]/.test(body)) {
      const at = body.search(/\bonError[:(]/);
      // `onError: (e) => {…}` or `onError(e) {…}`, up to the end of its line's block.
      const handler = at < 0 ? '' : /^onError[^\n]*?(?=\{)/.test(body.slice(at)) ? block(body, body.indexOf('{', at)) : body.slice(at).split('\n', 1)[0]!;
      hooks.set(name!, { file, handler, onError: /onError: shownByCaller/.test(body) ? 'caller' : /\bonError[:(]/.test(body) ? 'own' : 'none' });
    }
  }
}

/** Whether the component shows the error of each call of the mutation. */
function calls(file: string, text: string, hook: string): Array<{ where: string; shows: boolean }> {
  const found: Array<{ where: string; shows: boolean }> = [];
  for (const [, variable] of text.matchAll(new RegExp(`const (\\w+) = ${hook}(?:<[^(]*>)?\\(`, 'g'))) {
    // `{x.isError && …}` in the page shows the error of every call.
    const rendered = new RegExp(`\\b${variable}\\.(isError|error)\\b`).test(text);
    for (const call of text.matchAll(new RegExp(`\\b${variable}\\s*\\.(mutate|mutateAsync)\\(`, 'g'))) {
      const args = block(text, call.index + call[0].length - 1);
      const after = text.slice(call.index + call[0].length - 1 + args.length);
      const caught = /^[^;]*?\.catch\(/.exec(after) ?? /\bcatch\b[^{]*\{/.exec(after);
      // A `catch` belongs to the call if no other function starts before it.
      const own = caught && !/\n {2}(async )?function |\n {2}const \w+ = /.test(after.slice(0, caught.index)) ? block(after, caught.index + caught[0].length - 1) : '';
      const handler = call[1] === 'mutate' ? (/onError[:(]/.test(args) ? args.slice(args.search(/onError[:(]/)) : '') : own;
      found.push({ where: `${file.replace('/src/', '')}: ${hook}`, shows: rendered || SHOWS.test(handler) });
    }
  }
  return found;
}

const all = [...hooks].flatMap(([hook, { file, onError }]) =>
  sources.filter(([caller]) => caller !== file).flatMap(([caller, text]) => calls(caller, text, hook).map((c) => ({ ...c, onError }))),
);

describe('a refused action has exactly one message', () => {
  it('finds the hooks and their callers', () => {
    expect(hooks.size).toBeGreaterThan(100);
    expect(all.length).toBeGreaterThan(100);
  });

  it('is not shown by the component as well as by the global alert', () => {
    expect([...new Set(all.filter((c) => c.shows && c.onError !== 'caller').map((c) => c.where))].sort()).toEqual([]);
  });

  it('is shown by every caller of a hook that leaves it to them', () => {
    expect([...new Set(all.filter((c) => !c.shows && c.onError === 'caller').map((c) => c.where))].sort()).toEqual([]);
  });

  // Its onError takes the message away from the global alert.
  it('is shown by the hook that handles the error itself', () => {
    const own = [...hooks].filter(([, h]) => h.onError === 'own');
    // These tidy up in it, and give the call or the error to their one caller under
    // a name that `calls` does not know. Each of those callers shows the error.
    const seenByEye = ['useAssistUndo', 'useEstimateFlowCost', 'useRevertFlow'];
    expect(own.filter(([, h]) => !SHOWS.test(h.handler)).map(([name]) => name).sort()).toEqual(seenByEye);
  });

  it('is not shown by reportError as well as by the handler around it', () => {
    const reports = sources.filter(([file]) => file !== '/src/lib/reportError.ts').flatMap(([file, text]) =>
      [...text.matchAll(/\breportError\(/g)].map((call) => {
        const args = block(text, call.index + call[0].length - 1);
        const rest = text.slice(call.index + call[0].length - 1 + args.length);
        return { file, twice: !/toast: false/.test(args) && /variant: ?'error'/.test(enclosing(rest)) };
      }),
    );
    expect(reports.length).toBeGreaterThan(10);
    expect(reports.filter((r) => r.twice).map((r) => r.file)).toEqual([]);
  });

  it('is left to the forms that a package brings', () => {
    const pages = sources.filter(([, text]) => /<(AdminConsole|OrgUsageHistory|EvalAdminConsole)\b/.test(text));
    expect(pages).toHaveLength(3);
    expect(pages.filter(([, text]) => !text.includes('client={packagePagesQueryClient}')).map(([file]) => file)).toEqual([]);
  });
});
