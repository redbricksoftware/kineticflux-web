import {
  TabGroup,
  TabList as HList,
  Tab as HTab,
  TabPanels as HPanels,
  TabPanel as HPanel,
} from '@headlessui/react'
import clsx from 'clsx'
import type { ComponentProps } from 'react'

export const Tabs = ({
  value: _value,
  onValueChange: _onValueChange,
  ...props
}: ComponentProps<typeof TabGroup> & {
  /** @deprecated Radix-compat: use selectedIndex/onChange instead */
  value?: string
  /** @deprecated Radix-compat: use onChange instead */
  onValueChange?: (value: string) => void
}) => <TabGroup {...props} />

export const TabList = (props: ComponentProps<typeof HList>) => (
  <HList
    className="flex gap-1 border-b border-zinc-950/10 dark:border-white/10"
    {...props}
  />
)

export const Tab = ({ className, ...p }: ComponentProps<typeof HTab>) => (
  <HTab
    className={clsx(
      '-mb-px border-b-2 border-transparent px-3 py-1.5 text-sm font-medium text-zinc-500',
      'data-hover:text-zinc-950 dark:text-zinc-400 dark:data-hover:text-white',
      'data-selected:border-green-600 data-selected:text-zinc-950 dark:data-selected:text-white',
      'focus:outline-none',
      className,
    )}
    {...p}
  />
)

export const TabPanels = (props: ComponentProps<typeof HPanels>) => (
  <HPanels className="mt-4" {...props} />
)

export const TabPanel = (props: ComponentProps<typeof HPanel>) => <HPanel {...props} />

// ── Backward-compat aliases for pages not yet migrated to Phase-1 lanes ──
// These match the old Radix tabs API shape so typecheck passes until each lane
// migrates the call sites to the new Headless UI names.
/** @deprecated Use TabList instead (Phase-1 migration) */
export const TabsList = TabList

/** @deprecated Use Tab instead (Phase-1 migration) */
export const TabsTrigger = ({
  value: _value,
  className,
  ...p
}: // Accept all button attributes so aria-* and data-* pass typecheck; strip
// Radix-specific `value` prop which Headless UI Tab doesn't accept.
React.ButtonHTMLAttributes<HTMLButtonElement> & { value?: string; className?: string }) => (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  <Tab className={className} {...(p as any)} />
)

/** @deprecated Use TabPanel instead (Phase-1 migration) */
export const TabsContent = ({
  value: _value,
  ...p
}: ComponentProps<typeof HPanel> & { value?: string }) => <TabPanel {...p} />
