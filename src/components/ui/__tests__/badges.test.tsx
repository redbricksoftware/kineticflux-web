import { render, screen } from '@testing-library/react'
import { StatusBadge, RunStatusBadge } from '../badges'

describe('badges', () => {
  it('StatusBadge maps intent → text', () => {
    render(<StatusBadge intent="success">Active</StatusBadge>)
    expect(screen.getByText('Active')).toBeInTheDocument()
  })
  it('RunStatusBadge renders a label for a FAILED run', () => {
    render(<RunStatusBadge status="FAILED" />)
    expect(screen.getByText(/failed/i)).toBeInTheDocument()
  })
})
