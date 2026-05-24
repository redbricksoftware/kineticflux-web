import { useTranslation } from 'react-i18next';

interface ScopeBreadcrumbProps {
  scope: string;
  onNavigate: (scope: string) => void;
  elementCount?: number;
  currentIndex?: number;
  onIndexChange?: (index: number) => void;
}

/**
 * Parses a JSONPath scope string like `$.items[*].nested` into breadcrumb
 * segments suitable for display. Returns segments without the leading `$`.
 */
function parseScopeSegments(scope: string): string[] {
  // Strip leading '$' and split on '.' and '[*]' boundaries
  const withoutRoot = scope.replace(/^\$\.?/, '');
  if (!withoutRoot) return [];
  return withoutRoot.split('.').map((seg) => seg.replace(/\[\*\]$/, '[]'));
}

/**
 * Reconstructs the JSONPath scope string for a given breadcrumb depth.
 * depth=0 → '$' (root), depth=1 → '$.items[*]', etc.
 */
function scopeAtDepth(segments: string[], depth: number): string {
  if (depth === 0) return '$';
  const slice = segments.slice(0, depth);
  return '$.' + slice.map((s) => (s.endsWith('[]') ? s.replace('[]', '[*]') : s)).join('.');
}

const MAX_VISIBLE_SEGMENTS = 5;

export function ScopeBreadcrumb({
  scope,
  onNavigate,
  elementCount,
  currentIndex,
  onIndexChange,
}: ScopeBreadcrumbProps) {
  const { t } = useTranslation('canvas');

  // Only render when not at root
  if (scope === '$') return null;

  const segments = parseScopeSegments(scope);

  // Determine which segments to show (truncate past MAX_VISIBLE_SEGMENTS)
  const truncated = segments.length > MAX_VISIBLE_SEGMENTS;
  const visibleSegments = truncated ? segments.slice(segments.length - MAX_VISIBLE_SEGMENTS) : segments;
  const hiddenCount = truncated ? segments.length - MAX_VISIBLE_SEGMENTS : 0;

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-700 text-sm">
      {/* Left: breadcrumb trail */}
      <nav aria-label="scope breadcrumb" className="flex items-center gap-1 min-w-0 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('$')}
          className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
        >
          {t('dataMapper.scopeRoot')}
        </button>

        {truncated && (
          <>
            <span className="text-zinc-400 dark:text-zinc-500 shrink-0">›</span>
            <span className="text-zinc-400 dark:text-zinc-500 shrink-0">…</span>
          </>
        )}

        {visibleSegments.map((seg, i) => {
          const actualIndex = hiddenCount + i;
          const targetScope = scopeAtDepth(segments, actualIndex + 1);
          const isLast = actualIndex === segments.length - 1;

          return (
            <span key={actualIndex} className="flex items-center gap-1 min-w-0">
              <span className="text-zinc-400 dark:text-zinc-500 shrink-0">›</span>
              {isLast ? (
                <span className="text-zinc-700 dark:text-zinc-300 truncate font-medium">{seg}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate(targetScope)}
                  className="text-blue-600 dark:text-blue-400 hover:underline truncate"
                >
                  {seg}
                </button>
              )}
            </span>
          );
        })}
      </nav>

      {/* Right: element cycler */}
      {elementCount !== undefined && elementCount > 0 && onIndexChange && (
        <div className="flex items-center gap-1.5 shrink-0 text-zinc-600 dark:text-zinc-400 text-xs">
          <span className="hidden sm:inline">
            {t('dataMapper.scopePerElement', { count: elementCount })}
          </span>
          <button
            type="button"
            disabled={(currentIndex ?? 0) <= 0}
            onClick={() => onIndexChange((currentIndex ?? 0) - 1)}
            className="px-1 py-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Previous element"
          >
            ◀
          </button>
          <span className="tabular-nums">
            {(currentIndex ?? 0) + 1} / {elementCount}
          </span>
          <button
            type="button"
            disabled={(currentIndex ?? 0) >= elementCount - 1}
            onClick={() => onIndexChange((currentIndex ?? 0) + 1)}
            className="px-1 py-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Next element"
          >
            ▶
          </button>
        </div>
      )}
    </div>
  );
}
