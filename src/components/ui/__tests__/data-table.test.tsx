import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { DataTable } from '../data-table'

const rows = [{ id: '1', name: 'Slack', status: 'Active' }]
const columns = [
  { key: 'name', label: 'Name', render: (r: (typeof rows)[number]) => r.name },
  { key: 'status', label: 'Status', render: (r: (typeof rows)[number]) => r.status },
]

describe('DataTable', () => {
  it('renders headers and rows', () => {
    render(
      <MemoryRouter>
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Name')).toBeInTheDocument()
    expect(screen.getByText('Slack')).toBeInTheDocument()
  })
})
