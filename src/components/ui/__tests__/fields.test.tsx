import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { TextField, TextareaField } from '../fields'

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

  // A form that omits defaultValues (e.g. LoginPage) gives react-hook-form a
  // `field.value` of `undefined`, which makes the underlying <input> uncontrolled
  // until the first keystroke — React then logs "changing an uncontrolled input
  // to be controlled". The shared field wrapper must coerce value so the control
  // is controlled from the first render regardless of whether the parent set
  // defaultValues.
  it('does not warn uncontrolled→controlled when the form omits defaultValues', async () => {
    const captured: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      captured.push(args.map(String).join(' '))
    })
    function NoDefaultsHarness() {
      // eslint-disable-next-line no-restricted-syntax -- intentionally omits defaultValues; this is the exact scenario under test
      const { control } = useForm<{ name: string }>()
      return <TextField control={control} name="name" label="Name" />
    }
    render(<NoDefaultsHarness />)
    await userEvent.type(screen.getByLabelText('Name'), 'abc')
    spy.mockRestore()
    expect(
      captured.some((m) => m.includes('changing an uncontrolled input to be controlled')),
    ).toBe(false)
  })

  it('TextareaField does not warn uncontrolled→controlled without defaultValues', async () => {
    const captured: string[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      captured.push(args.map(String).join(' '))
    })
    function NoDefaultsHarness() {
      // eslint-disable-next-line no-restricted-syntax -- intentionally omits defaultValues; this is the exact scenario under test
      const { control } = useForm<{ bio: string }>()
      return <TextareaField control={control} name="bio" label="Bio" />
    }
    render(<NoDefaultsHarness />)
    await userEvent.type(screen.getByLabelText('Bio'), 'hi')
    spy.mockRestore()
    expect(
      captured.some((m) => m.includes('changing an uncontrolled')),
    ).toBe(false)
  })
})
