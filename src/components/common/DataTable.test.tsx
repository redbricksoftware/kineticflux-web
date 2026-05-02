import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, type DataTableColumn } from './DataTable';

interface Row {
  id: string;
  name: string;
  age: number;
}

const rows: Row[] = [
  { id: 'a', name: 'Alice', age: 30 },
  { id: 'b', name: 'Bob', age: 25 },
];

const columns: DataTableColumn<Row>[] = [
  { key: 'name', label: 'Name' },
  { key: 'age', label: 'Age', render: (r) => <span data-testid={`age-${r.id}`}>{r.age}</span> },
];

describe('DataTable', () => {
  it('renders a row per item with column data', () => {
    render(<DataTable<Row> rows={rows} columns={columns} rowKey={(r) => r.id} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByTestId('age-a').textContent).toBe('30');
    expect(screen.getAllByTestId('datatable-row')).toHaveLength(2);
  });

  it('shows the empty state when there are no rows', () => {
    render(
      <DataTable<Row>
        rows={[]}
        columns={columns}
        rowKey={(r) => r.id}
        emptyState="Nothing to see"
      />,
    );
    expect(screen.getByText(/nothing to see/i)).toBeInTheDocument();
  });

  it('fires onRowClick with the row when a row is clicked', async () => {
    const onRowClick = vi.fn();
    const user = userEvent.setup();
    render(
      <DataTable<Row> rows={rows} columns={columns} rowKey={(r) => r.id} onRowClick={onRowClick} />,
    );
    await user.click(screen.getByText('Bob'));
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onRowClick).toHaveBeenCalledWith(rows[1]);
  });
});
