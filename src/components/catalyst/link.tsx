import * as Headless from '@headlessui/react'
import React, { forwardRef } from 'react'
import { Link as RouterLink } from 'react-router'

export const Link = forwardRef(function Link(
  { href, ...props }: { href: string } & React.ComponentPropsWithoutRef<'a'>,
  ref: React.ForwardedRef<HTMLAnchorElement>,
) {
  const external = /^(https?:)?\/\//.test(href) || href.startsWith('mailto:') || href.startsWith('tel:')
  return (
    <Headless.DataInteractive>
      {external ? (
        <a {...props} href={href} ref={ref} />
      ) : (
        <RouterLink {...props} to={href} ref={ref} />
      )}
    </Headless.DataInteractive>
  )
})
