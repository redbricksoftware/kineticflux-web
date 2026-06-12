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
        // web-09-F2: default rel="noopener noreferrer" for all external links so
        // the opened page cannot access window.opener (reverse-tabnabbing). A
        // caller-supplied rel is merged with the default rather than replacing it.
        <a
          rel={`noopener noreferrer${props.rel ? ` ${props.rel}` : ''}`}
          {...props}
          href={href}
          ref={ref}
        />
      ) : (
        <RouterLink {...props} to={href} ref={ref} />
      )}
    </Headless.DataInteractive>
  )
})
