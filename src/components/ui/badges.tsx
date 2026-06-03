import type { ComponentPropsWithoutRef } from 'react'
import { useTranslation } from 'react-i18next'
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

// PATTERN-ENUMLABEL: i18n keys for the mixed vertex+run statuses surfaced in the
// canvas live-run overlay. Keys live in the 'runs' namespace (vertexStatus.* +
// runStatus.*). Status is NOT conveyed by color alone — the label is always shown.
const runStatusToLabelKey: Record<string, string> = {
  BUILDING:  'vertexStatus.BUILDING',
  BUILT:     'vertexStatus.BUILT',
  CACHED:    'vertexStatus.CACHED',
  FAILED:    'vertexStatus.FAILED',
  RUNNING:   'runStatus.RUNNING',
  COMPLETED: 'runStatus.SUCCEEDED',
  CANCELLED: 'runStatus.CANCELLED',
}

export function RunStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('runs')
  const labelKey = runStatusToLabelKey[status]
  const label = labelKey ? t(labelKey) : status
  return (
    <StatusBadge intent={runStatusToIntent[status] ?? 'neutral'} aria-label={label}>
      {label}
    </StatusBadge>
  )
}

// Re-export the existing RoleBadge as-is (re-backing on Catalyst Badge is deferred).
export { RoleBadge } from '@/components/common/RoleBadge'
