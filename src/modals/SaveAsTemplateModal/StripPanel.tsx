import { AlertTriangle, Lock } from 'lucide-react';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { BlankableFieldInfo } from './scanBlankableFields';

// ── Types ────────────────────────────────────────────────────────────────────

export interface StripPanelProps {
  fields: BlankableFieldInfo[];
  /** Set of `${nodeId}:${fieldName}` keys the user wants to KEEP (not blank). */
  keptKeys: Set<string>;
  /** Toggle whether a (toggleable) field is kept or blanked. */
  onToggle: (nodeId: string, fieldName: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Optional predicate: returns true for fields that are LOCKED (always-blank,
   * no toggle). Defaults to always-false.
   */
  isLocked?: (info: BlankableFieldInfo) => boolean;
  /**
   * When provided, "Blank all" / "Keep all" buttons are rendered. Omit to
   * hide the bulk actions entirely.
   */
  onBulkToggle?: (mode: 'blank' | 'keep') => void;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function fieldKey(nodeId: string, fieldName: string): string {
  return `${nodeId}:${fieldName}`;
}

function groupByComponent(
  fields: BlankableFieldInfo[],
): { component: string; items: BlankableFieldInfo[] }[] {
  const groups = new Map<string, BlankableFieldInfo[]>();
  for (const f of fields) {
    const existing = groups.get(f.componentDisplayName) ?? [];
    existing.push(f);
    groups.set(f.componentDisplayName, existing);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map(([component, items]) => ({ component, items }));
}

function warningCopy(keptCount: number): string {
  return keptCount === 1
    ? '1 credential will be saved with this template'
    : `${keptCount} credentials will be saved with this template`;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function StripPanel({
  fields,
  keptKeys,
  onToggle,
  open,
  onOpenChange,
  isLocked = () => false,
  onBulkToggle,
}: StripPanelProps) {
  const groups = useMemo(() => groupByComponent(fields), [fields]);

  const total = fields.length;

  const keptCount = useMemo(
    () => fields.filter((f) => keptKeys.has(fieldKey(f.nodeId, f.fieldName))).length,
    [fields, keptKeys],
  );

  const blankedCount = total - keptCount;

  // Hide the counter entirely when every field is kept
  const showCount = !(total > 0 && keptCount === total);

  const showWarning = keptCount > 0;

  let countCopy = '';
  if (showCount) {
    countCopy =
      keptCount === 0
        ? `What gets stripped (${total})`
        : `What gets stripped (${blankedCount} of ${total})`;
  }

  return (
    <details open={open}>
      <summary
        className="cursor-pointer text-sm font-medium"
        onClick={(e) => {
          // Controlled <details>: prevent the browser's native toggle so React
          // owns the open state entirely via onOpenChange.
          e.preventDefault();
          onOpenChange(!open);
        }}
      >
        <span className="inline-flex items-center gap-2">
          {showCount && <span>{countCopy}</span>}
          {showWarning && (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-yellow-600"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              {warningCopy(keptCount)}
            </span>
          )}
        </span>
      </summary>

      {open && (
        <div className="mt-2 space-y-3">
          {/* Warning box — only when at least one field is kept */}
          {showWarning && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-sm border border-yellow-300 bg-yellow-50 px-2 py-1 text-sm text-yellow-700"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{warningCopy(keptCount)}</span>
            </div>
          )}

          {/* Empty state */}
          {fields.length === 0 ? (
            <p className="text-sm italic text-muted-foreground">
              No credential fields detected.
            </p>
          ) : (
            <>
              {/* Bulk action buttons — only when onBulkToggle is provided */}
              {onBulkToggle != null && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-xs font-medium hover:bg-muted"
                    onClick={() => onBulkToggle('blank')}
                  >
                    Blank all
                  </button>
                  <button
                    type="button"
                    className="rounded px-2 py-1 text-xs font-medium hover:bg-muted"
                    onClick={() => onBulkToggle('keep')}
                  >
                    Keep all
                  </button>
                </div>
              )}

              {/* Field groups */}
              <div className="space-y-2">
                {groups.map(({ component, items }) => (
                  <div key={component} className="space-y-1">
                    <h4 className="text-sm font-medium">{component}</h4>
                    <ul className="space-y-1 pl-4">
                      {items.map((f) => {
                        const k = fieldKey(f.nodeId, f.fieldName);
                        const locked = isLocked(f);

                        if (locked) {
                          return (
                            <li key={k} className="flex items-center gap-2 text-sm text-muted-foreground">
                              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{f.fieldDisplayName}</span>
                              <span className="text-xs italic">Always blanked</span>
                            </li>
                          );
                        }

                        const checked = !keptKeys.has(k);
                        return (
                          <li key={k}>
                            <label
                              className={cn(
                                'flex cursor-pointer items-center gap-2 text-sm',
                                !checked && 'text-yellow-700',
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => onToggle(f.nodeId, f.fieldName)}
                              />
                              {f.fieldDisplayName}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </details>
  );
}
