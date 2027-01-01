import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { ConfirmDialog, FormDialog } from '../dialogs'

describe('ConfirmDialog', () => {
  it('shows title + actions and fires callbacks', async () => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <ConfirmDialog
          open
          title="Delete connector?"
          confirmLabel="Delete"
          cancelLabel="Cancel"
          danger
          onConfirm={onConfirm}
          onClose={onClose}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Delete connector?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})

describe('FormDialog', () => {
  it('renders a top-right close button that calls onClose', async () => {
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <FormDialog open title="Edit item" onClose={onClose} footer={null}>
          <p>Body</p>
        </FormDialog>
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })
})
