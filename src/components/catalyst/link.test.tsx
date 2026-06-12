import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Link } from './link';

function renderInRouter(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('<Link /> — external branch rel safety (web-09-F2 / SEV-M)', () => {
  it('sets rel=noopener noreferrer on an https external link', () => {
    renderInRouter(<Link href="https://example.com">External</Link>);
    const a = screen.getByRole('link', { name: 'External' });
    expect(a.getAttribute('rel')).toContain('noopener');
    expect(a.getAttribute('rel')).toContain('noreferrer');
  });

  it('sets rel=noopener noreferrer on a protocol-relative external link', () => {
    renderInRouter(<Link href="//example.com">Proto-relative</Link>);
    const a = screen.getByRole('link', { name: 'Proto-relative' });
    expect(a.getAttribute('rel')).toContain('noopener');
    expect(a.getAttribute('rel')).toContain('noreferrer');
  });

  it('sets rel=noopener noreferrer on a mailto link', () => {
    renderInRouter(<Link href="mailto:foo@example.com">Mail</Link>);
    const a = screen.getByRole('link', { name: 'Mail' });
    expect(a.getAttribute('rel')).toContain('noopener');
    expect(a.getAttribute('rel')).toContain('noreferrer');
  });

  // SEV-M regression: a caller passing rel="opener" MUST NOT defeat the
  // noopener noreferrer default. The fix places rel AFTER {...props} so the
  // safe value always wins; the caller's token is appended, not substituted.
  it('cannot be overridden — caller rel="opener" still produces noopener noreferrer in the rendered rel', () => {
    renderInRouter(
      <Link href="https://evil.example.com" target="_blank" rel="opener">
        Dangerous
      </Link>,
    );
    const a = screen.getByRole('link', { name: 'Dangerous' });
    const rel = a.getAttribute('rel') ?? '';
    // The safe tokens MUST be present regardless of caller rel value.
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');
  });

  it('appends caller-supplied rel tokens after the safe defaults', () => {
    renderInRouter(
      <Link href="https://example.com" rel="nofollow">
        No-follow
      </Link>,
    );
    const a = screen.getByRole('link', { name: 'No-follow' });
    const rel = a.getAttribute('rel') ?? '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');
    expect(rel).toContain('nofollow');
  });

  it('does not set rel on internal links (react-router renders them differently)', () => {
    renderInRouter(<Link href="/internal/path">Internal</Link>);
    const a = screen.getByRole('link', { name: 'Internal' });
    // RouterLink renders an <a> without rel — no unsafe leakage either way.
    expect(a.getAttribute('rel')).toBeNull();
  });
});
