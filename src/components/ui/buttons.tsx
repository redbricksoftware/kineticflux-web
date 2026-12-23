import { forwardRef, useContext } from 'react'
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react'
import { Button as CatalystButton } from '@/components/catalyst/button'
import { SavingRefusedContext } from './saving-refused'

// Full prop type of the CatalystButton component (includes discriminated union).
type CatalystButtonAllProps = React.ComponentPropsWithRef<typeof CatalystButton>

// Extract the three union branches from Catalyst's discriminated union.
// The discriminant is on the variant (color / outline / plain).
// We pick the non-href branch of each by requiring href?: never.
type SolidProps = Extract<CatalystButtonAllProps, { color?: string; outline?: never; plain?: never; href?: never }>
type OutlineProps = Extract<CatalystButtonAllProps, { outline: true; href?: never }>
type PlainProps = Extract<CatalystButtonAllProps, { plain: true; href?: never }>
// The href-carrying counterpart of PlainProps — renders as an <a> (react-router
// Link when internal) instead of a <button>. Backs IconLink below.
type PlainLinkProps = Extract<CatalystButtonAllProps, { plain: true; href: string }>

// IntentButtonProps: what callers supply. Does NOT include the discriminant props
// (color / outline / plain) — those are locked per intent button.
export type IntentButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'color'
> & {
  children?: React.ReactNode
  className?: string
}

export const PrimaryButton = forwardRef<HTMLElement, IntentButtonProps>(function PrimaryButton(
  props,
  ref,
) {
  const p = { ...props, color: 'green' } as SolidProps
  return <CatalystButton ref={ref} {...p} />
})

export const SaveButton = forwardRef<HTMLElement, IntentButtonProps>(function SaveButton(
  { type = 'submit', disabled, ...props },
  ref,
) {
  const isRefused = useContext(SavingRefusedContext)
  const p = { ...props, type, disabled: disabled || isRefused, color: 'green' } as SolidProps
  return <CatalystButton ref={ref} {...p} />
})

export const SecondaryButton = forwardRef<HTMLElement, IntentButtonProps>(
  function SecondaryButton(props, ref) {
    const p = { ...props, outline: true } as OutlineProps
    return <CatalystButton ref={ref} {...p} />
  },
)

export const CancelButton = forwardRef<HTMLElement, IntentButtonProps>(function CancelButton(
  props,
  ref,
) {
  const p = { ...props, plain: true } as PlainProps
  return <CatalystButton ref={ref} {...p} />
})

export const DeleteButton = forwardRef<HTMLElement, IntentButtonProps>(function DeleteButton(
  props,
  ref,
) {
  const p = { ...props, color: 'red' } as SolidProps
  return <CatalystButton ref={ref} {...p} />
})

export const IconButton = forwardRef<HTMLElement, IntentButtonProps>(function IconButton(
  props,
  ref,
) {
  const p = { ...props, plain: true } as PlainProps
  return <CatalystButton ref={ref} {...p} />
})

// IconLink: same visual treatment as IconButton (plain/icon-only), but
// navigates via href instead of firing an onClick handler — for row actions
// that are a real destination (e.g. "open flow in editor" in a table row),
// where a <Link> gives native middle-click/open-in-new-tab behavior a
// <button onClick={navigate(...)}> can't.
export type IconLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'color' | 'href'> & {
  href: string
  children?: React.ReactNode
  className?: string
}

export const IconLink = forwardRef<HTMLElement, IconLinkProps>(function IconLink(
  props,
  ref,
) {
  const p = { ...props, plain: true } as PlainLinkProps
  return <CatalystButton ref={ref} {...p} />
})
