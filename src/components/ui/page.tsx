import type { ReactNode } from 'react'
import { Heading } from '@/components/catalyst/heading'
import { Text } from '@/components/catalyst/text'
import { Divider } from '@/components/catalyst/divider'

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* Long words break, and actions that have no room beside the title go below it. */}
        <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
          <Heading>{title}</Heading>
          {description ? <Text className="mt-1">{description}</Text> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <Divider className="mt-4" />
    </div>
  )
}

export function Section({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-8">
      {title ? (
        <Heading level={2} className="mb-3">
          {title}
        </Heading>
      ) : null}
      {children}
    </section>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="rounded-lg border border-dashed border-zinc-950/10 p-8 text-center dark:border-white/10">
      <Text className="font-medium">{title}</Text>
      {description ? <Text className="mt-1 text-sm">{description}</Text> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function LoadingState({ label }: { label: ReactNode }) {
  return (
    <div role="status" className="p-8 text-center">
      <Text>{label}</Text>
    </div>
  )
}

export function ErrorState({
  title,
  description,
  action,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div role="alert" className="min-w-0 break-words rounded-lg border border-red-500/20 bg-red-500/5 p-6 text-center">
      <Text className="break-words font-medium text-red-700 dark:text-red-400">{title}</Text>
      {description ? <Text className="mt-1 break-words text-sm">{description}</Text> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
