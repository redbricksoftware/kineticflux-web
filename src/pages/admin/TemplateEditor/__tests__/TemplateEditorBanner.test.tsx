import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { TemplateEditorBanner } from '../TemplateEditorBanner';

describe('TemplateEditorBanner', () => {
  it('shows scope badge and template name', () => {
    render(<TemplateEditorBanner name="Customer Onboarding" scope="PLATFORM" orgName={null} />);
    expect(screen.getByText(/Editing template/i)).toBeInTheDocument();
    expect(screen.getByText('Customer Onboarding')).toBeInTheDocument();
    expect(screen.getByText('PLATFORM')).toBeInTheDocument();
  });

  it('shows org name when provided', () => {
    render(<TemplateEditorBanner name="Foo" scope="ORG" orgName="Acme" />);
    expect(screen.getByText(/Acme/)).toBeInTheDocument();
  });
});
