import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CancelButton, Checkbox } from '@/components/ui';
import type { FieldRow } from './scanFields';

export interface ExpandedStripPanelProps {
  rows: FieldRow[];
  blankedSet: Set<string>;
  onChange: (next: Set<string>) => void;
}

const key = (r: FieldRow) => `${r.nodeId}::${r.fieldName}`;

export function ExpandedStripPanel({ rows, blankedSet, onChange }: ExpandedStripPanelProps) {
  const { t } = useTranslation('flows');
  const grouped = useMemo(() => {
    const m = new Map<string, FieldRow[]>();
    for (const r of rows) {
      const list = m.get(r.componentDisplayName) ?? [];
      list.push(r);
      m.set(r.componentDisplayName, list);
    }
    return Array.from(m.entries());
  }, [rows]);

  // Tickable rows are everything the user can choose to keep or blank — OPTIONAL
  // plus SECRET_SUSPECTED (which is pre-blanked but un-tickable-to-keep). Only
  // SECRET_LOCKED is forced-blank and has no checkbox.
  const tickableRows = rows.filter((r) => r.kind !== 'SECRET_LOCKED');
  const lockedCount = rows.length - tickableRows.length;
  const keptCount = tickableRows.length - blankedSet.size;

  const toggle = (r: FieldRow) => {
    const next = new Set(blankedSet);
    const k = key(r);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    onChange(next);
  };

  const blankAll = () => onChange(new Set(tickableRows.map(key)));
  const keepAll = () => onChange(new Set());

  return (
    <details className="rounded border border-border p-3" open>
      <summary className="cursor-pointer text-sm font-medium text-fg">
        {t('saveAsTemplate.stripPanel.summary')}
        {' '}
        <span className="ml-2 text-muted-fg">
          {t('saveAsTemplate.stripPanel.counts', {
            locked: lockedCount,
            kept: keptCount,
            blanked: blankedSet.size,
          })}
        </span>
      </summary>

      <div className="mt-3 flex gap-2">
        <CancelButton type="button" className="text-xs underline" onClick={blankAll}>{t('saveAsTemplate.stripPanel.blankAll')}</CancelButton>
        <CancelButton type="button" className="text-xs underline" onClick={keepAll}>{t('saveAsTemplate.stripPanel.keepAll')}</CancelButton>
      </div>

      <ul className="mt-3 space-y-3">
        {grouped.map(([componentName, group]) => (
          <li key={componentName}>
            <div className="text-xs font-semibold text-fg">{componentName}</div>
            <ul className="ml-3 mt-1 space-y-1">
              {group.map((r) => (
                <li key={key(r)} className="flex items-center gap-2 text-sm">
                  {r.kind === 'SECRET_LOCKED' ? (
                    <>
                      <span aria-hidden>🔒</span>
                      <span className="text-fg">{r.fieldDisplayName}</span>
                      <span className="text-xs text-muted-fg">{t('saveAsTemplate.stripPanel.alwaysBlanked')}</span>
                      <span className="ml-auto text-xs text-muted-fg">{r.currentValue}</span>
                    </>
                  ) : (
                    <label className="flex w-full items-center gap-2">
                      <Checkbox
                        aria-label={r.fieldDisplayName}
                        checked={blankedSet.has(key(r))}
                        onChange={() => toggle(r)}
                      />
                      <span className="text-fg">{r.fieldDisplayName}</span>
                      {r.kind === 'SECRET_SUSPECTED' && (
                        <span className="text-xs text-amber-600 dark:text-amber-400">
                          {t('saveAsTemplate.stripPanel.suspectedSecret')}
                        </span>
                      )}
                      <span className="ml-auto text-xs text-muted-fg">{r.currentValue}</span>
                    </label>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </details>
  );
}
