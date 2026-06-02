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
  it('EmptyState shows message + optional action', () => {
    render(<EmptyState title="No connectors yet" />)
    expect(screen.getByText('No connectors yet')).toBeInTheDocument()
  })
})
