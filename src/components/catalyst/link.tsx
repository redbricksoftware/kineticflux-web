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
        // web-09-F2 (SEV-M fix): rel MUST come AFTER {...props} so the spread
        // cannot override it. A caller-supplied rel value is APPENDED (not
        // replaced) so that extra tokens like "noreferrer" or "nofollow" can
        // still be passed while "noopener noreferrer" is always present.
        <a
          {...props}
          href={href}
          ref={ref}
          rel={`noopener noreferrer${props.rel ? ` ${props.rel}` : ''}`}
        />
      ) : (
        <RouterLink {...props} to={href} ref={ref} />
      )}
    </Headless.DataInteractive>
  )
})
