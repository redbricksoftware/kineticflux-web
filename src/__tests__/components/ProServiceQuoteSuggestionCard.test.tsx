import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProServiceQuoteSuggestionCard } from '../../components/proServiceQuote/ProServiceQuoteSuggestionCard';

describe('ProServiceQuoteSuggestionCard', () => {
  it('renders the reason and CTA', () => {
    render(<ProServiceQuoteSuggestionCard reason="You hit this error twice." onRequest={() => {}} />);
    expect(screen.getByText(/You hit this error twice/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /request quote/i })).toBeInTheDocument();
  });

  it('fires onRequest on CTA click', async () => {
    const onRequest = vi.fn();
    render(<ProServiceQuoteSuggestionCard reason="r" onRequest={onRequest} />);
    await userEvent.click(screen.getByRole('button', { name: /request quote/i }));
    expect(onRequest).toHaveBeenCalled();
  });
});
