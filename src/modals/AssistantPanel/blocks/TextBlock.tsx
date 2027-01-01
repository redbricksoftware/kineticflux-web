import ReactMarkdown, { type Components } from 'react-markdown';
import { ImageAsLink } from '@/components/common/ImageAsLink';

type Segment =
  | { kind: 'markdown'; text: string }
  | { kind: 'table'; headers: string[]; rows: string[][] };

function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function isPipeRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.length > 0 && trimmed.includes('|');
}

/**
 * Splits contiguous Markdown pipe-table blocks outside fenced code blocks
 * so tables render semantically without needing an extra remark-gfm dependency.
 */
function splitMarkdownTables(input: string): Segment[] {
  const lines = input.split('\n');
  const segments: Segment[] = [];
  let buffer: string[] = [];
  let inFence = false;

  const flushBuffer = () => {
    if (buffer.length > 0) {
      segments.push({ kind: 'markdown', text: buffer.join('\n') });
      buffer = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      buffer.push(line);
      i += 1;
      continue;
    }

    if (
      !inFence &&
      i + 1 < lines.length &&
      isPipeRow(line) &&
      isSeparatorRow(lines[i + 1] ?? '')
    ) {
      const headers = splitRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && isPipeRow(lines[j] ?? '')) {
        rows.push(splitRow(lines[j] ?? ''));
        j += 1;
      }
      flushBuffer();
      segments.push({ kind: 'table', headers, rows });
      i = j;
      continue;
    }

    buffer.push(line);
    i += 1;
  }

  flushBuffer();
  return segments;
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => <h1 className="mt-2 mb-1 text-base font-semibold text-fg">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-2 mb-1 text-sm font-semibold text-fg">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-2 mb-1 text-xs font-semibold text-fg">{children}</h3>,
  p: ({ children }) => <p className="mb-1.5 last:mb-0 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="mb-1.5 list-disc space-y-0.5 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mb-1.5 list-decimal space-y-0.5 pl-5">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="my-1.5 border-l-2 border-border pl-3 text-muted-fg">{children}</blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-indigo-600 underline underline-offset-2 hover:opacity-80 dark:text-indigo-400"
    >
      {children}
    </a>
  ),
  img: ImageAsLink,
  code: ({ className, children }) => {
    const isBlock = Boolean(className?.startsWith('language-'));
    if (isBlock) {
      return <code className="font-mono text-xs">{children}</code>;
    }
    return (
      <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em] text-fg">
        {children}
      </code>
    );
  },
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-md border border-border bg-muted p-2.5 font-mono text-xs text-fg">
      {children}
    </pre>
  ),
};

const INLINE_CELL_COMPONENTS: Components = {
  ...MARKDOWN_COMPONENTS,
  p: ({ children }) => <>{children}</>,
};

export function TextBlock({ text }: { text: string }) {
  const segments = splitMarkdownTables(text);
  return (
    <div className="space-y-2 text-sm text-fg">
      {segments.map((seg, idx) =>
        seg.kind === 'markdown' ? (
          <ReactMarkdown key={idx} components={MARKDOWN_COMPONENTS}>
            {seg.text}
          </ReactMarkdown>
        ) : (
          <div key={idx} className="my-2 overflow-x-auto rounded-md border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-muted text-fg">
                <tr>
                  {seg.headers.map((header, hIdx) => (
                    <th key={hIdx} className="border-b border-border px-2.5 py-1.5 font-semibold">
                      <ReactMarkdown components={INLINE_CELL_COMPONENTS}>{header}</ReactMarkdown>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card-bg">
                {seg.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {seg.headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 align-top text-fg">
                        <ReactMarkdown components={INLINE_CELL_COMPONENTS}>{row[cIdx] ?? ''}</ReactMarkdown>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
    </div>
  );
}
