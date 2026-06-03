import { render, screen } from '@testing-library/react'
import { StatusBadge, RunStatusBadge } from '../badges'

describe('badges', () => {
  it('StatusBadge maps intent → text', () => {
    render(<StatusBadge intent="success">Active</StatusBadge>)
    expect(screen.getByText('Active')).toBeInTheDocument()
  })
  it('RunStatusBadge renders a localized label for a FAILED status (PATTERN-ENUMLABEL)', () => {
    render(<RunStatusBadge status="FAILED" />)
    // i18n resolves 'runs:vertexStatus.FAILED' → 'Failed' in test locale
    expect(screen.getByText(/failed/i)).toBeInTheDocument()
  })
  it('RunStatusBadge never renders the raw enum value as text for a known status', () => {
    render(<RunStatusBadge status="RUNNING" />)
    // The raw "RUNNING" should be replaced by the localized label
    expect(screen.queryByText('RUNNING')).not.toBeInTheDocument()
    expect(screen.getByText(/running/i)).toBeInTheDocument()
  })
  it('RunStatusBadge falls back to the raw status string for unknown values', () => {
    render(<RunStatusBadge status="UNKNOWN_STATUS" />)
    expect(screen.getByText('UNKNOWN_STATUS')).toBeInTheDocument()
  })
})
