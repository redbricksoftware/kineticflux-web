import type { ComponentPropsWithoutRef } from 'react'
import { TextLink } from '@/components/catalyst/text'

type LinkProps = ComponentPropsWithoutRef<typeof TextLink>

export function AppLink(props: LinkProps) {
  return <TextLink {...props} />
}

export function ExternalLink(props: LinkProps) {
  return <TextLink target="_blank" rel="noopener noreferrer" {...props} />
}
