import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EnterpriseTerms } from './EnterpriseTerms';

describe('EnterpriseTerms', () => {
  it('renders the negotiated terms as read-only text — no inputs, textareas, or selects', () => {
    render(
      <EnterpriseTerms
        terms={{
          allotmentCredits: '5000000',
          billingPeriod: 'ANNUALLY',
          overageCapCredits: '750000',
          negotiatedOverageRateMicroCents: '1200',
          rolloverPercent: 25,
        }}
      />,
    );

    expect(screen.getByText('5,000,000')).toBeInTheDocument();
    expect(screen.getByText('750,000')).toBeInTheDocument();
    expect(screen.getByText('1,200')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText(/annually/i)).toBeInTheDocument();

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('renders "no cap" / "not set" fallbacks for null overage fields', () => {
    render(
      <EnterpriseTerms
        terms={{
          allotmentCredits: '1000000',
          billingPeriod: 'MONTHLY',
          overageCapCredits: null,
          negotiatedOverageRateMicroCents: null,
          rolloverPercent: 0,
        }}
      />,
    );

    expect(screen.getByText(/no cap/i)).toBeInTheDocument();
    expect(screen.getByText(/not set/i)).toBeInTheDocument();
  });
});
