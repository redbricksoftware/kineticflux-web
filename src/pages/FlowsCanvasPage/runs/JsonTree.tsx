import { useState } from 'react';
import { ChevronDown, ChevronRight, Copy } from 'lucide-react';

interface Props {
  value: unknown;
  rootLabel?: string;
}

export function JsonTree({ value, rootLabel = 'root' }: Props) {
  const handleCopyAll = () => {
    void navigator.clipboard?.writeText(JSON.stringify(value, null, 2));
  };
  return (
    <div className="font-mono text-xs">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] uppercase tracking-wide text-muted-fg">{rootLabel}</span>
        <button
          type="button"
          onClick={handleCopyAll}
          aria-label="Copy root"
          className="text-muted-fg hover:text-fg"
        >
          <Copy size={12} />
        </button>
      </div>
      <Node value={value} keyName={null} />
    </div>
  );
}

function Node({ value, keyName }: { value: unknown; keyName: string | null }) {
  if (value === null) return <Leaf keyName={keyName} display="null" className="text-muted-fg" />;
  if (typeof value === 'string') return <Leaf keyName={keyName} display={`"${value}"`} className="text-emerald-700 dark:text-emerald-400" />;
  if (typeof value === 'number') return <Leaf keyName={keyName} display={String(value)} className="text-blue-700 dark:text-blue-400" />;
  if (typeof value === 'boolean') return <Leaf keyName={keyName} display={String(value)} className="text-purple-700 dark:text-purple-400" />;
  if (Array.isArray(value)) return <Branch keyName={keyName} entries={value.map((v, i) => [String(i), v])} bracket="array" />;
  if (typeof value === 'object') return <Branch keyName={keyName} entries={Object.entries(value as Record<string, unknown>)} bracket="object" />;
  return <Leaf keyName={keyName} display={String(value)} className="text-muted-fg" />;
}

function Leaf({ keyName, display, className }: { keyName: string | null; display: string; className?: string }) {
  return (
    <div className="flex items-baseline gap-1 pl-3">
      {keyName !== null && <span className="text-fg">{keyName}</span>}
      {keyName !== null && <span className="text-muted-fg">:</span>}
      <span className={className}>{display}</span>
    </div>
  );
}

function Branch({
  keyName,
  entries,
  bracket,
}: {
  keyName: string | null;
  entries: ReadonlyArray<[string, unknown]>;
  bracket: 'array' | 'object';
}) {
  const [open, setOpen] = useState(true);
  const open_b = bracket === 'array' ? '[' : '{';
  const close_b = bracket === 'array' ? ']' : '}';
  return (
    <div className="pl-3">
      <div className="flex items-baseline gap-1">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${keyName ?? 'root'}`}
          className="text-muted-fg hover:text-fg"
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>
        {keyName !== null && <span className="text-fg">{keyName}</span>}
        {keyName !== null && <span className="text-muted-fg">:</span>}
        <span className="text-muted-fg">{open_b}</span>
        {!open && <span className="text-muted-fg">… {entries.length} {bracket === 'array' ? 'items' : 'keys'}</span>}
        {!open && <span className="text-muted-fg">{close_b}</span>}
      </div>
      {open && (
        <>
          <div className="border-l border-border ml-1">
            {entries.map(([k, v]) => (
              <Node key={k} value={v} keyName={k} />
            ))}
          </div>
          <div className="text-muted-fg pl-1">{close_b}</div>
        </>
      )}
    </div>
  );
}
