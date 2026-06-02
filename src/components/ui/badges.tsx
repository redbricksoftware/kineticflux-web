import type { ComponentPropsWithoutRef } from 'react'
import { Badge } from '@/components/catalyst/badge'

type Intent = 'success' | 'warning' | 'danger' | 'neutral' | 'info'
const intentToColor: Record<Intent, ComponentPropsWithoutRef<typeof Badge>['color']> = {
  success: 'green',
  warning: 'amber',
  danger: 'red',
  neutral: 'zinc',
  info: 'sky',
}

export function StatusBadge({
  intent = 'neutral',
  ...props
}: { intent?: Intent } & ComponentPropsWithoutRef<typeof Badge>) {
  return <Badge color={intentToColor[intent]} {...props} />
}

// Vertex/run lifecycle → intent. Keep keys aligned with RunEvent statuses.
const runStatusToIntent: Record<string, Intent> = {
  BUILDING: 'info',
  BUILT: 'success',
  CACHED: 'neutral',
  FAILED: 'danger',
  RUNNING: 'info',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
}

export function RunStatusBadge({ status }: { status: string }) {
  return <StatusBadge intent={runStatusToIntent[status] ?? 'neutral'}>{status}</StatusBadge>
}

// Re-export the existing RoleBadge as-is (re-backing on Catalyst Badge is deferred).
export { RoleBadge } from '@/components/common/RoleBadge'
