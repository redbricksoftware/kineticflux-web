import type { HTMLAttributes, ReactNode } from 'react'
import clsx from 'clsx'
import { useAlertStore } from '@/stores/alertStore'

type Intent = 'success' | 'warning' | 'danger' | 'info'
const tone: Record<Intent, string> = {
  success: 'border-green-500/20 bg-green-500/5 text-green-700 dark:text-green-400',
  warning: 'border-amber-400/30 bg-amber-400/5 text-amber-700 dark:text-amber-400',
  danger: 'border-red-500/20 bg-red-500/5 text-red-700 dark:text-red-400',
  info: 'border-blue-500/20 bg-blue-500/5 text-blue-700 dark:text-blue-400',
}

export function Banner({
  intent = 'info',
  title,
  children,
  className,
  // Defaults to a polite "status" announcement; pass role="alert" for
  // assertive/error banners that should interrupt the screen reader.
  role = 'status',
  ...rest
}: {
  intent?: Intent
  title?: ReactNode
  children?: ReactNode
  className?: string
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role={role}
      className={clsx('rounded-lg border p-3 text-sm', tone[intent], className)}
      {...rest}
    >
      {title ? <div className="font-medium">{title}</div> : null}
      {children}
    </div>
  )
}

// Wrap the existing store so call sites use intent verbs.
// alertStore uses variant: 'success' | 'error' | 'warning' | 'info' — map
// accordingly. No `warning` verb here yet; the one partial-outcome call site
// (LogsPage's bulk rerun) pushes the store directly.
export function useToast() {
  const push = useAlertStore((s) => s.push)
  return {
    success: (title: string, description?: string) =>
      push({ variant: 'success', title, description }),
    error: (title: string, description?: string) =>
      push({ variant: 'error', title, description }),
    info: (title: string, description?: string) =>
      push({ variant: 'info', title, description }),
  }
}
