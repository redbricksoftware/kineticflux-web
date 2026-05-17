import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SftpCredentialsForm } from '../SftpCredentialsForm';

describe('SftpCredentialsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders host, port, and username fields', () => {
    render(<SftpCredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/^host$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/port/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/username/i)).toBeInTheDocument();
  });

  it('renders the three auth-mode tabs', () => {
    render(<SftpCredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /password/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^ssh key$/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /ssh key \+ passphrase/i })).toBeInTheDocument();
  });

  it('starts in password auth mode by default', () => {
    render(<SftpCredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: /password/i })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/private key/i)).not.toBeInTheDocument();
  });

  it('emits credsJson including authMode=password on initial change', () => {
    const onChange = vi.fn();
    render(<SftpCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/^host$/i), { target: { value: 'sftp.example.com' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ host: 'sftp.example.com', authMode: 'password' }),
    );
  });

  it('renders private-key textarea when ssh_key tab is selected', () => {
    render(<SftpCredentialsForm value={{}} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /^ssh key$/i }));
    expect(screen.getByLabelText(/private key/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^password$/i)).not.toBeInTheDocument();
  });

  it('renders private-key + passphrase when ssh_key_with_passphrase tab is selected', () => {
    render(<SftpCredentialsForm value={{}} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /ssh key \+ passphrase/i }));
    expect(screen.getByLabelText(/private key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/passphrase/i)).toBeInTheDocument();
  });

  it('clears the obsolete auth secret when switching modes', () => {
    const onChange = vi.fn();
    render(
      <SftpCredentialsForm
        value={{ host: 'h', username: 'u', authMode: 'password', password: 'secret' }}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /^ssh key$/i }));
    // password field should NOT travel into the new payload when we switch to ssh_key mode.
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ authMode: 'ssh_key' }),
    );
    expect(onChange).toHaveBeenLastCalledWith(expect.not.objectContaining({ password: 'secret' }));
  });

  it('emits port as a number when typed', () => {
    const onChange = vi.fn();
    render(<SftpCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/port/i), { target: { value: '2222' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ port: 2222 }));
  });

  it('shows an inline error when hostKeyFingerprint does not look like SHA256:base64', () => {
    render(
      <SftpCredentialsForm value={{ hostKeyFingerprint: 'not-a-fingerprint' }} onChange={vi.fn()} />,
    );
    expect(screen.getByText(/sha256:/i)).toBeInTheDocument();
  });

  it('reads file.text() into privateKey when a key file is uploaded', async () => {
    const onChange = vi.fn();
    render(<SftpCredentialsForm value={{ authMode: 'ssh_key' }} onChange={onChange} />);
    const file = new File(
      ['-----BEGIN OPENSSH PRIVATE KEY-----\nABCDEF\n-----END OPENSSH PRIVATE KEY-----'],
      'id_rsa',
      { type: 'text/plain' },
    );
    const fileInput = screen.getByTestId('sftp-private-key-file');
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ privateKey: expect.stringContaining('BEGIN OPENSSH PRIVATE KEY') }),
      );
    });
  });
});
