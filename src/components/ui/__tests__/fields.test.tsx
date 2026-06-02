import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { TextField } from '../fields'

function Harness() {
  const { control, handleSubmit } = useForm({ defaultValues: { name: '' } })
  return (
    <form onSubmit={handleSubmit(() => {})}>
      <TextField control={control} name="name" label="Name" rules={{ required: 'Name is required' }} />
      <button type="submit">Submit</button>
    </form>
  )
}

describe('TextField', () => {
  it('renders label bound to input and shows validation error', async () => {
    render(<Harness />)
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    expect(await screen.findByText('Name is required')).toBeInTheDocument()
  })

  it('marks the input invalid via data-invalid attribute on error', async () => {
    render(<Harness />)
    const input = screen.getByLabelText('Name')
    // Before submit: no error state.
    expect(input).not.toHaveAttribute('data-invalid')
    // Trigger validation.
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
    await screen.findByText('Name is required')
    // Headless UI Input renders data-invalid="" when invalid={true}.
    expect(input).toHaveAttribute('data-invalid')
  })
})
