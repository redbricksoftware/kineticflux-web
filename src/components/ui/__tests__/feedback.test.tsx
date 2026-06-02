import { render, screen } from '@testing-library/react'
import { Banner } from '../feedback'

describe('Banner', () => {
  it('renders an intent banner with content', () => {
    render(
      <Banner intent="warning" title="Vault is locked">
        Unlock to edit secrets.
      </Banner>,
    )
    expect(screen.getByText('Vault is locked')).toBeInTheDocument()
    expect(screen.getByText('Unlock to edit secrets.')).toBeInTheDocument()
  })
})
