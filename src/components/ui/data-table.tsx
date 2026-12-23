import type { ReactNode, Key } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/catalyst/table'
import { Text } from '@/components/catalyst/text'

// Column/props API matches the former common/DataTable.tsx (now deleted).
export interface DataTableColumn<T> {
  key: string
  label: ReactNode
  className?: string
  render?: (row: T) => ReactNode
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[]
  rows: T[]
  rowKey: (row: T) => Key
  /** The page of a row, and what a screen reader calls the link to it. */
  rowLink?: (row: T) => { href: string; title: string }
  selectable?: boolean
  selectedKeys?: Set<Key>
  onToggleRow?: (row: T) => void
  emptyState?: ReactNode
  isLoading?: boolean
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  rowLink,
  selectable,
  selectedKeys,
  onToggleRow,
  emptyState,
  isLoading,
}: DataTableProps<T>) {
  const { t } = useTranslation('common')
  return (
    <Table>
      <TableHead>
        <TableRow>
          {selectable && <TableHeader className="w-10" />}
          {columns.map((c) => (
            <TableHeader key={c.key} className={c.className}>
              {c.label}
            </TableHeader>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={columns.length + (selectable ? 1 : 0)}>
              <div className="py-6 text-center">
                {isLoading ? (
                  <Text>{t('status.loading')}</Text>
                ) : emptyState ? (
                  emptyState
                ) : (
                  <Text>{t('table.noResults')}</Text>
                )}
              </div>
            </TableCell>
          </TableRow>
        ) : (
          rows.map((row) => {
            const k = rowKey(row)
            const checked = selectedKeys?.has(k) ?? false
            return (
              <TableRow
                key={String(k)}
                data-testid="datatable-row"
                {...rowLink?.(row)}
              >
                {selectable && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      data-acts-at-once
                      className="relative" // above the link of the row
                      checked={checked}
                      onChange={() => onToggleRow?.(row)}
                      aria-label={t('table.selectRow')}
                    />
                  </TableCell>
                )}
                {columns.map((c) => (
                  <TableCell key={c.key} className={c.className}>
                    {c.render
                      ? c.render(row)
                      : String((row as Record<string, unknown>)[c.key] ?? '')}
                  </TableCell>
                ))}
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}

/** Renders a centered empty-state message inside a table — use as emptyState prop. */
export function TableEmpty({ children }: { children: ReactNode }) {
  return <Text className="py-6 text-center">{children}</Text>
}

/** Simple pagination wrapper. Uses button-based navigation (href-free). */
export interface TablePaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  className?: string
}

export function TablePagination({
  page,
  totalPages,
  onPageChange,
  className,
}: TablePaginationProps) {
  const { t } = useTranslation('common')
  return (
    <nav
      aria-label={t('pagination.navigation')}
      className={`flex items-center gap-x-2 ${className ?? ''}`}
    >
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
        aria-label={t('pagination.previousPage')}
        className="px-3 py-1 text-sm text-zinc-950 disabled:opacity-40 dark:text-white"
      >
        {t('pagination.previous')}
      </button>
      <span className="hidden items-baseline gap-x-2 sm:flex">
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
          <button
            key={p}
            type="button"
            aria-current={p === page ? 'page' : undefined}
            onClick={() => onPageChange(p)}
            className={`min-w-9 rounded-md px-2 py-1 text-sm ${p === page ? 'bg-zinc-950/5 font-medium dark:bg-white/10' : 'text-zinc-500 dark:text-zinc-400'}`}
          >
            {p}
          </button>
        ))}
      </span>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
        aria-label={t('pagination.nextPage')}
        className="px-3 py-1 text-sm text-zinc-950 disabled:opacity-40 dark:text-white"
      >
        {t('pagination.next')}
      </button>
    </nav>
  )
}
