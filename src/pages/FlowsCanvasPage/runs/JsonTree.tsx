import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { IconButton } from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';

interface Props {
  value: unknown;
  rootLabel?: string;
}

export function JsonTree({ value, rootLabel = 'root' }: Props) {
  const { t } = useTranslation('canvas');
  const pushAlert = useAlertStore((s) => s.push);
  const handleCopyAll = () => {
    // web-26-F2: navigator.clipboard is undefined in insecure contexts (HTTP /
    // restricted webviews). Optional-chaining short-circuits the whole chain,
    // leaving the user with no feedback. Detect the missing API explicitly and
    // show the same error toast so the user knows the copy failed.
    if (!navigator.clipboard) {
      pushAlert({ variant: 'error', title: t('run.jsonTree.copyFailed') });
      return;
    }
    navigator.clipboard.writeText(JSON.stringify(value, null, 2)).catch(() => {
      pushAlert({ variant: 'error', title: t('run.jsonTree.copyFailed') });
    });
  };
  return (
    <div className="font-mono text-xs">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] uppercase tracking-wide text-muted-fg">{rootLabel}</span>
        <IconButton
          type="button"
          onClick={handleCopyAll}
          aria-label={t('run.jsonTree.copyAria')}
        >
          <Copy size={12} />
        </IconButton>
      </div>
      <Node value={value} keyName={null} t={t} />
    </div>
  );
}

function Node({ value, keyName, t }: { value: unknown; keyName: string | null; t: ReturnType<typeof useTranslation>['t'] }) {
  if (value === null) return <Leaf keyName={keyName} display="null" className="text-muted-fg" />;
  if (typeof value === 'string') return <Leaf keyName={keyName} display={`"${value}"`} className="text-emerald-700 dark:text-emerald-400" />;
  if (typeof value === 'number') return <Leaf keyName={keyName} display={String(value)} className="text-blue-700 dark:text-blue-400" />;
  if (typeof value === 'boolean') return <Leaf keyName={keyName} display={String(value)} className="text-purple-700 dark:text-purple-400" />;
  if (Array.isArray(value)) return <Branch keyName={keyName} entries={value.map((v, i) => [String(i), v])} bracket="array" t={t} />;
  if (typeof value === 'object') return <Branch keyName={keyName} entries={Object.entries(value as Record<string, unknown>)} bracket="object" t={t} />;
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
  t,
}: {
  keyName: string | null;
  entries: ReadonlyArray<[string, unknown]>;
  bracket: 'array' | 'object';
  t: ReturnType<typeof useTranslation>['t'];
}) {
  const [open, setOpen] = useState(true);
  const openBracket = bracket === 'array' ? '[' : '{';
  const closeBracket = bracket === 'array' ? ']' : '}';
  const toggleLabel = open
    ? t('run.jsonTree.collapse', { key: keyName ?? 'root' })
    : t('run.jsonTree.expand', { key: keyName ?? 'root' });
  return (
    <div className="pl-3">
      <div className="flex items-baseline gap-1">
        <IconButton
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={toggleLabel}
        >
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </IconButton>
        {keyName !== null && <span className="text-fg">{keyName}</span>}
        {keyName !== null && <span className="text-muted-fg">:</span>}
        <span className="text-muted-fg">{openBracket}</span>
        {!open && (
          <span className="text-muted-fg">
            {t(bracket === 'array' ? 'run.jsonTree.collapsedItems' : 'run.jsonTree.collapsedKeys', { count: entries.length })}
          </span>
        )}
        {!open && <span className="text-muted-fg">{closeBracket}</span>}
      </div>
      {open && (
        <>
          <div className="border-l border-border ml-1">
            {entries.map(([k, v]) => (
              <Node key={k} value={v} keyName={k} t={t} />
            ))}
          </div>
          <div className="text-muted-fg pl-1">{closeBracket}</div>
        </>
      )}
    </div>
  );
}
