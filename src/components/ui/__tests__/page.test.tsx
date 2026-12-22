import { render, screen } from '@testing-library/react'
import { PageHeader, EmptyState } from '../page'

describe('page scaffolding', () => {
  it('PageHeader shows title, description, actions', () => {
    render(
      <PageHeader
        title="Connectors"
        description="Manage SaaS connections"
        actions={<button>New</button>}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Connectors' })).toBeInTheDocument()
    expect(screen.getByText('Manage SaaS connections')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument()
  })
  // jsdom has no layout, so the classes that make it wrap are all that can be asserted (web-905-05, web-906-06).
  it('PageHeader breaks a long title, and puts actions below it when there is no room', () => {
    render(<PageHeader title={'x'.repeat(200)} actions={<button>New</button>} />)
    const beside = screen.getByRole('heading').parentElement!
    expect(beside).toHaveClass('min-w-0', 'wrap-anywhere')
    expect(beside.parentElement).toHaveClass('flex-wrap')
  })
  it('EmptyState shows message + optional action', () => {
    render(<EmptyState title="No connectors yet" />)
    expect(screen.getByText('No connectors yet')).toBeInTheDocument()
  })
})
