import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AppLink, ExternalLink } from '../links'

describe('intent links', () => {
  it('AppLink renders an internal router link', () => {
    render(
      <MemoryRouter>
        <AppLink href="/flows">Flows</AppLink>
      </MemoryRouter>,
    )
    const a = screen.getByRole('link', { name: 'Flows' })
    expect(a).toHaveAttribute('href', '/flows')
  })
  it('ExternalLink opens in a new tab safely', () => {
    render(
      <MemoryRouter>
        <ExternalLink href="https://x.com">Docs</ExternalLink>
      </MemoryRouter>,
    )
    const a = screen.getByRole('link', { name: 'Docs' })
    expect(a).toHaveAttribute('target', '_blank')
    expect(a).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })
})
