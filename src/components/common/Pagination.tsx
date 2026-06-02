import { useTranslation } from 'react-i18next';
import { SecondaryButton } from '@/components/ui';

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
        <SecondaryButton
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          {t('pagination.previous')}
        </SecondaryButton>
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
              className={
                p === page
                  ? 'h-8 min-w-8 rounded-md px-2 text-xs bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                  : 'h-8 min-w-8 rounded-md px-2 text-xs border border-zinc-950/10 text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5'
              }
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </button>
          ),
        )}
        <SecondaryButton
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
        >
          {t('pagination.next')}
        </SecondaryButton>
      </div>
    </div>
  );
}
