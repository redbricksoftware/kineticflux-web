import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InputRow } from './InputRow';

describe('InputRow', () => {
  it('renders the label and children', () => {
    render(<InputRow label="Token URL"><span>child</span></InputRow>);
    expect(screen.getByText('Token URL')).toBeInTheDocument();
    expect(screen.getByText('child')).toBeInTheDocument();
  });

  it('renders required indicator when required', () => {
    render(<InputRow label="Client ID" required><span /></InputRow>);
    expect(screen.getByLabelText(/required/i)).toBeInTheDocument();
  });

  it('renders helper text from info', () => {
    render(<InputRow label="x" info="some help"><span /></InputRow>);
    expect(screen.getByText('some help')).toBeInTheDocument();
  });

  it('renders error message when provided', () => {
    render(<InputRow label="x" error="must be set"><span /></InputRow>);
    expect(screen.getByRole('alert')).toHaveTextContent('must be set');
  });
});
