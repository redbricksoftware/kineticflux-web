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

it('leads to the page of a row by a link that the keyboard reaches once per row (web-012-05)', () => {
  render(
    <MemoryRouter>
      <DataTable
        columns={[{ key: 'name', label: 'Name' }, { key: 'mail', label: 'Mail' }]}
        rows={[{ id: 1, name: 'Ada', mail: 'a@x' }]}
        rowKey={(r) => r.id}
        rowLink={(r) => ({ href: `/admin/users/${r.id}`, title: r.name })}
      />
    </MemoryRouter>,
  );
  const links = screen.getAllByRole('link', { name: 'Ada' });
  expect(links[0]).toHaveAttribute('href', '/admin/users/1');
  expect(links.filter((l) => l.tabIndex === 0)).toHaveLength(1);
});
