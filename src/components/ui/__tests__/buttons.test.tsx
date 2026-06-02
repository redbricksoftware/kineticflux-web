import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { SaveButton, CancelButton, DeleteButton, SecondaryButton } from '../buttons'

const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('intent buttons', () => {
  it('SaveButton defaults to submit and renders its label', () => {
    wrap(<SaveButton>Save changes</SaveButton>)
    const btn = screen.getByRole('button', { name: 'Save changes' })
    expect(btn).toHaveAttribute('type', 'submit')
  })
  it('SaveButton type is overridable', () => {
    wrap(<SaveButton type="button">Save</SaveButton>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button')
  })
  it('renders Cancel, Delete, Secondary by role', () => {
    wrap(
      <>
        <CancelButton>Cancel</CancelButton>
        <DeleteButton>Delete</DeleteButton>
        <SecondaryButton>More</SecondaryButton>
      </>,
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument()
  })
})
