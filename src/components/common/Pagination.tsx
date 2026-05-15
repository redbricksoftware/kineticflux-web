import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onPageChange }: PaginationProps) {
  const { t } = useTranslation('common');
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) {
    return (
      <div className="flex items-center justify-between text-xs text-muted-fg">
        <span>
          {total === 0
            ? t('pagination.zero')
            : t('pagination.showing', { start: total === 0 ? 0 : 1, end: total, total })}
        </span>
      </div>
    );
  }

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
        {t('pagination.showing', { start, end, total })}
      </span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          {t('pagination.previous')}
        </Button>
        {pages.map((p, idx) =>
          p === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-2 text-xs text-muted-fg" aria-hidden="true">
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
          {t('pagination.next')}
        </Button>
      </div>
    </div>
  );
}
