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

  // web-11-F5: intent→color mapping and aria-label were untested.
  // The status MUST NOT be conveyed by color alone (badges.tsx:33-34 comment) —
  // the aria-label pins the accessibility guarantee.
  describe('RunStatusBadge intent→color + aria-label (web-11-F5)', () => {
    it('FAILED maps to the danger intent (bg-red Catalyst class)', () => {
      const { container } = render(<RunStatusBadge status="FAILED" />)
      const span = container.querySelector('span')
      // StatusBadge with intent='danger' applies color='red' → bg-red-* Catalyst class
      expect(span?.className).toContain('bg-red')
    })

    it('COMPLETED maps to the success intent (bg-green Catalyst class)', () => {
      const { container } = render(<RunStatusBadge status="COMPLETED" />)
      const span = container.querySelector('span')
      expect(span?.className).toContain('bg-green')
    })

    it('BUILDING maps to the info intent (bg-sky Catalyst class)', () => {
      const { container } = render(<RunStatusBadge status="BUILDING" />)
      const span = container.querySelector('span')
      expect(span?.className).toContain('bg-sky')
    })

    it('FAILED has an aria-label equal to the rendered label text', () => {
      render(<RunStatusBadge status="FAILED" />)
      // The badge renders with aria-label={label} where label = t('vertexStatus.FAILED')
      const badge = screen.getByText(/failed/i)
      // The span itself carries the aria-label
      const ariaLabel = badge.closest('[aria-label]')?.getAttribute('aria-label')
        ?? badge.getAttribute('aria-label')
      expect(ariaLabel).toMatch(/failed/i)
    })

    it('aria-label matches the visible text (status not color-only — a11y rule)', () => {
      render(<RunStatusBadge status="RUNNING" />)
      const badge = screen.getByText(/running/i)
      const ariaLabel = badge.closest('[aria-label]')?.getAttribute('aria-label')
        ?? badge.getAttribute('aria-label')
      // The aria-label must NOT be the raw enum key and must match the visible text
      expect(ariaLabel).not.toBe('RUNNING')
      expect(ariaLabel?.toLowerCase()).toContain('running')
    })

    it('unknown status: aria-label equals the raw enum value (fallback)', () => {
      render(<RunStatusBadge status="UNKNOWN_STATUS" />)
      const badge = screen.getByText('UNKNOWN_STATUS')
      const ariaLabel = badge.closest('[aria-label]')?.getAttribute('aria-label')
        ?? badge.getAttribute('aria-label')
      expect(ariaLabel).toBe('UNKNOWN_STATUS')
    })
  })
})
