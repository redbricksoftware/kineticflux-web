import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaginationPrevious, PaginationNext } from './pagination';

// PaginationPrevious and PaginationNext default href to null, which renders a
// disabled Headless.Button (no router link) — no router wrapper is needed for
// these tests.

describe('PaginationPrevious', () => {
  it('renders the English default aria-label when no prop is passed', () => {
    render(<PaginationPrevious />);
    expect(screen.getByLabelText('Previous page')).toBeInTheDocument();
  });

  it('uses a custom aria-label when one is passed', () => {
    render(<PaginationPrevious aria-label="Page précédente" />);
    expect(screen.getByLabelText('Page précédente')).toBeInTheDocument();
    expect(screen.queryByLabelText('Previous page')).not.toBeInTheDocument();
  });
});

describe('PaginationNext', () => {
  it('renders the English default aria-label when no prop is passed', () => {
    render(<PaginationNext />);
    expect(screen.getByLabelText('Next page')).toBeInTheDocument();
  });

  it('uses a custom aria-label when one is passed', () => {
    render(<PaginationNext aria-label="Page suivante" />);
    expect(screen.getByLabelText('Page suivante')).toBeInTheDocument();
    expect(screen.queryByLabelText('Next page')).not.toBeInTheDocument();
  });
});
