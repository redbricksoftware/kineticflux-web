import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onPageChange }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) {
    return (
      <div className="flex items-center justify-between text-xs text-muted-fg">
        <span>
          {total === 0 ? '0 results' : `Showing ${total} of ${total}`}
        </span>
      </div>
    );
  }

  // Build a compact page list. For small page counts we show all; for larger we
  // show first, last, and a window around the current page.
  const pages: (number | 'ellipsis')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    const window = new Set<number>([1, totalPages, page - 1, page, page + 1]);
    let prev = 0;
    for (let i = 1; i <= totalPages; i++) {
      if (window.has(i)) {
        if (i - prev > 1) pages.push('ellipsis');
        pages.push(i);
        prev = i;
      }
    }
  }

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-muted-fg">
        Showing {start}–{end} of {total}
      </span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          Prev
        </Button>
        {pages.map((p, idx) =>
          p === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-2 text-xs text-muted-fg">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              className={cn(
                'h-8 min-w-8 rounded-md px-2 text-xs',
                p === page
                  ? 'bg-primary text-primary-fg'
                  : 'border border-border bg-bg text-fg hover:bg-muted',
              )}
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </button>
          ),
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
