import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { TemplateScopeENUM } from '@kineticflux/shared-dto/enums/index';
import { TemplateEditorBanner } from '../TemplateEditorBanner';

describe('TemplateEditorBanner', () => {
  it('shows scope badge and template name', () => {
    render(<TemplateEditorBanner name="Customer Onboarding" scope={TemplateScopeENUM.PLATFORM} orgName={null} />);
    expect(screen.getByText(/Editing template/i)).toBeInTheDocument();
    expect(screen.getByText('Customer Onboarding')).toBeInTheDocument();
    expect(screen.getByText('PLATFORM')).toBeInTheDocument();
  });

  it('shows org name when provided', () => {
    render(<TemplateEditorBanner name="Foo" scope={TemplateScopeENUM.ORG} orgName="Acme" />);
    expect(screen.getByText(/Acme/)).toBeInTheDocument();
  });

  it('renders a COMMUNITY scope (type-completeness — legacy list never returns this row today)', () => {
    render(<TemplateEditorBanner name="Bar" scope={TemplateScopeENUM.COMMUNITY} orgName={null} />);
    expect(screen.getByText('COMMUNITY')).toBeInTheDocument();
  });
});
