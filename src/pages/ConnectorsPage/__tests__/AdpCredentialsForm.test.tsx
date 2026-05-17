import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AdpCredentialsForm } from '../AdpCredentialsForm';

/** Open the "Advanced" collapsed section so its fields are visible. */
function openAdvanced() {
  const advancedBtn = screen.getByRole('button', { name: /advanced/i });
  fireEvent.click(advancedBtn);
}

describe('AdpCredentialsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders all 5 fields (tokenUrl behind advanced toggle)', () => {
    render(<AdpCredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/client id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/client secret/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/certificate/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/private key/i)).toBeInTheDocument();
    // tokenUrl is collapsed by default; open advanced to expose it
    openAdvanced();
    expect(screen.getByLabelText(/token url/i)).toBeInTheDocument();
  });

  it('emits clientId via onChange when the user types', () => {
    const onChange = vi.fn();
    render(<AdpCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/client id/i), {
      target: { value: 'my-client-id' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ clientId: 'my-client-id' }),
    );
  });

  it('emits clientSecret via onChange when the user types', () => {
    const onChange = vi.fn();
    render(<AdpCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/client secret/i), {
      target: { value: 'super-secret' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ clientSecret: 'super-secret' }),
    );
  });

  it('emits certificatePem via onChange when the user types in the cert textarea', () => {
    const onChange = vi.fn();
    render(<AdpCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/certificate/i), {
      target: { value: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        certificatePem: '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----',
      }),
    );
  });

  it('emits privateKeyPem via onChange when the user types in the key textarea', () => {
    const onChange = vi.fn();
    render(<AdpCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/private key/i), {
      target: { value: '-----BEGIN RSA PRIVATE KEY-----\nxyz\n-----END RSA PRIVATE KEY-----' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        privateKeyPem: '-----BEGIN RSA PRIVATE KEY-----\nxyz\n-----END RSA PRIVATE KEY-----',
      }),
    );
  });

  it('emits tokenUrl via onChange when the user types (advanced section)', () => {
    const onChange = vi.fn();
    render(<AdpCredentialsForm value={{}} onChange={onChange} />);
    openAdvanced();
    fireEvent.change(screen.getByLabelText(/token url/i), {
      target: { value: 'https://accounts.adp.com/auth/oauth/v2/token' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ tokenUrl: 'https://accounts.adp.com/auth/oauth/v2/token' }),
    );
  });

  it('tokenUrl is optional — submitting without it does not include the key', () => {
    const onChange = vi.fn();
    render(<AdpCredentialsForm value={{}} onChange={onChange} />);
    // Type into clientId so onChange fires; tokenUrl should not appear in the payload
    fireEvent.change(screen.getByLabelText(/client id/i), {
      target: { value: 'cid' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ tokenUrl: expect.anything() }),
    );
  });

  it('shows inline error when certificatePem is set but malformed', () => {
    render(
      <AdpCredentialsForm
        value={{ certificatePem: 'not-a-pem' }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/invalid certificate pem/i)).toBeInTheDocument();
  });

  it('does not show cert error when certificatePem is blank', () => {
    render(<AdpCredentialsForm value={{ certificatePem: '' }} onChange={vi.fn()} />);
    expect(screen.queryByText(/invalid certificate pem/i)).not.toBeInTheDocument();
  });

  it('shows inline error when privateKeyPem is set but malformed', () => {
    render(
      <AdpCredentialsForm
        value={{ privateKeyPem: 'not-a-pem' }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/invalid private key pem/i)).toBeInTheDocument();
  });

  it('does not show key error when privateKeyPem is blank', () => {
    render(<AdpCredentialsForm value={{ privateKeyPem: '' }} onChange={vi.fn()} />);
    expect(screen.queryByText(/invalid private key pem/i)).not.toBeInTheDocument();
  });

  it('shows inline error when tokenUrl is set but not https (advanced section)', () => {
    render(
      <AdpCredentialsForm
        value={{ tokenUrl: 'http://insecure.example.com/token' }}
        onChange={vi.fn()}
      />,
    );
    openAdvanced();
    expect(screen.getByText(/token url must use https/i)).toBeInTheDocument();
  });

  it('renders file upload buttons for cert and private key', () => {
    render(<AdpCredentialsForm value={{}} onChange={vi.fn()} />);
    // Should have two upload buttons
    const uploadButtons = screen.getAllByRole('button', { name: /upload/i });
    expect(uploadButtons.length).toBeGreaterThanOrEqual(2);
  });
});
