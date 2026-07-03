import {
  TabGroup,
  TabList as HList,
  Tab as HTab,
  TabPanels as HPanels,
  TabPanel as HPanel,
} from '@headlessui/react'
import clsx from 'clsx'
import type { ComponentProps } from 'react'

export const Tabs = (props: ComponentProps<typeof TabGroup>) => <TabGroup {...props} />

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
