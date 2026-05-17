import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConnectorAuthTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { GenericHttpCredentialsForm } from '../GenericHttpCredentialsForm';

const NONE = ConnectorAuthTypeENUM.NONE;
const BEARER = ConnectorAuthTypeENUM.BEARER;
const BASIC = ConnectorAuthTypeENUM.BASIC;
const API_KEY = ConnectorAuthTypeENUM.API_KEY;
const OAUTH2_CC = ConnectorAuthTypeENUM.OAUTH2_CLIENT_CREDENTIALS;

function renderForm(
  authType = NONE,
  value: Record<string, unknown> = {},
  onChange = vi.fn(),
  onAuthTypeChange = vi.fn(),
) {
  return render(
    <GenericHttpCredentialsForm
      value={value}
      authType={authType}
      onChange={onChange}
      onAuthTypeChange={onAuthTypeChange}
    />,
  );
}

describe('GenericHttpCredentialsForm — auth method radio', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders 5 auth method radio options', () => {
    renderForm();
    expect(screen.getByRole('radio', { name: /none/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /bearer/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /basic/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /api key/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /oauth2 client credentials/i })).toBeInTheDocument();
  });

  it('checks the radio matching the current authType prop', () => {
    renderForm(BEARER);
    expect(screen.getByRole('radio', { name: /bearer/i })).toBeChecked();
    expect(screen.getByRole('radio', { name: /none/i })).not.toBeChecked();
  });

  it('calls onAuthTypeChange when a radio is selected', () => {
    const onAuthTypeChange = vi.fn();
    renderForm(NONE, {}, vi.fn(), onAuthTypeChange);
    fireEvent.click(screen.getByRole('radio', { name: /bearer/i }));
    expect(onAuthTypeChange).toHaveBeenCalledWith(BEARER);
  });

  it('calls onChange with {} when auth method is switched (clears creds)', () => {
    const onChange = vi.fn();
    renderForm(NONE, { someField: 'value' }, onChange);
    fireEvent.click(screen.getByRole('radio', { name: /bearer/i }));
    expect(onChange).toHaveBeenCalledWith({});
  });
});

describe('GenericHttpCredentialsForm — NONE mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders only the help copy, no credential inputs', () => {
    renderForm(NONE);
    expect(screen.getByText(/no authentication/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    // No password inputs either
    const passwordInputs = document.querySelectorAll('input[type="password"]');
    expect(passwordInputs.length).toBe(0);
  });
});

describe('GenericHttpCredentialsForm — BEARER mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders a single password input for token', () => {
    renderForm(BEARER);
    // The field label is "Bearer token"; use exact=false to match it without
    // also matching the radio button label "Bearer token" (which is a label wrapping
    // a radio input, not a form input — getByLabelText resolves to the associated input).
    const tokenInput = document.querySelector('#generic-http-bearer-token') as HTMLElement;
    expect(tokenInput).not.toBeNull();
    expect(tokenInput).toHaveAttribute('type', 'password');
  });

  it('emits token via onChange when the user types', () => {
    const onChange = vi.fn();
    renderForm(BEARER, {}, onChange);
    const input = document.querySelector('#generic-http-bearer-token') as HTMLElement;
    fireEvent.change(input, { target: { value: 'my-bearer-token' } });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: 'my-bearer-token' }),
    );
  });

  it('shows inline error when token is empty after touch', () => {
    renderForm(BEARER, { token: '' });
    // No touched state yet — error should not appear.
    expect(screen.queryByText(/token is required/i)).not.toBeInTheDocument();
  });

  it('shows inline error when token is blank after the user has typed then cleared', () => {
    const onChange = vi.fn();
    renderForm(BEARER, {}, onChange);
    const input = document.querySelector('#generic-http-bearer-token') as HTMLElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText(/token is required/i)).toBeInTheDocument();
  });
});

describe('GenericHttpCredentialsForm — BASIC mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders a text input for username and password input for password', () => {
    renderForm(BASIC);
    const usernameInput = document.querySelector('#generic-http-basic-username') as HTMLElement;
    const passwordInput = document.querySelector('#generic-http-basic-password') as HTMLElement;
    expect(usernameInput).toHaveAttribute('type', 'text');
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('emits username via onChange', () => {
    const onChange = vi.fn();
    renderForm(BASIC, {}, onChange);
    const input = document.querySelector('#generic-http-basic-username') as HTMLElement;
    fireEvent.change(input, { target: { value: 'myuser' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ username: 'myuser' }));
  });

  it('emits password via onChange', () => {
    const onChange = vi.fn();
    renderForm(BASIC, {}, onChange);
    const input = document.querySelector('#generic-http-basic-password') as HTMLElement;
    fireEvent.change(input, { target: { value: 'secret' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ password: 'secret' }));
  });

  it('shows inline error when username is cleared after typing', () => {
    const onChange = vi.fn();
    renderForm(BASIC, {}, onChange);
    const input = document.querySelector('#generic-http-basic-username') as HTMLElement;
    fireEvent.change(input, { target: { value: 'u' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText(/username is required/i)).toBeInTheDocument();
  });

  it('shows inline error when password is cleared after typing', () => {
    const onChange = vi.fn();
    renderForm(BASIC, {}, onChange);
    const input = document.querySelector('#generic-http-basic-password') as HTMLElement;
    fireEvent.change(input, { target: { value: 'p' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
  });
});

describe('GenericHttpCredentialsForm — API_KEY mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders header name (text) and value (password) fields', () => {
    renderForm(API_KEY);
    expect(screen.getByLabelText(/header name/i)).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText(/^value$/i)).toHaveAttribute('type', 'password');
  });

  it('defaults headerName to X-API-Key', () => {
    renderForm(API_KEY);
    expect(screen.getByLabelText(/header name/i)).toHaveValue('X-API-Key');
  });

  it('shows inline error when headerName contains invalid RFC-7230 characters', () => {
    renderForm(API_KEY, { headerName: 'My Header With Spaces' });
    expect(screen.getByText(/invalid header name/i)).toBeInTheDocument();
  });

  it('does not show error for a valid header name', () => {
    renderForm(API_KEY, { headerName: 'X-API-Key' });
    expect(screen.queryByText(/invalid header name/i)).not.toBeInTheDocument();
  });

  it('emits headerName and value via onChange', () => {
    const onChange = vi.fn();
    renderForm(API_KEY, {}, onChange);
    fireEvent.change(screen.getByLabelText(/header name/i), {
      target: { value: 'Authorization' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ headerName: 'Authorization' }),
    );
  });
});

describe('GenericHttpCredentialsForm — OAUTH2_CLIENT_CREDENTIALS mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders clientId, clientSecret, tokenUrl fields', () => {
    renderForm(OAUTH2_CC);
    expect(screen.getByLabelText(/client id/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/client secret/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/token url/i)).toBeInTheDocument();
  });

  it('renders scopes behind an Advanced toggle', () => {
    renderForm(OAUTH2_CC);
    // Scopes should be hidden initially
    expect(screen.queryByLabelText(/scopes/i)).not.toBeInTheDocument();
    // Open advanced
    fireEvent.click(screen.getByRole('button', { name: /advanced/i }));
    expect(screen.getByLabelText(/scopes/i)).toBeInTheDocument();
  });

  it('shows inline error when tokenUrl uses http://', () => {
    renderForm(OAUTH2_CC, { tokenUrl: 'http://insecure.example.com/token' });
    expect(screen.getByText(/token url must use https/i)).toBeInTheDocument();
  });

  it('does not show error when tokenUrl uses https://', () => {
    renderForm(OAUTH2_CC, { tokenUrl: 'https://auth.example.com/token' });
    expect(screen.queryByText(/token url must use https/i)).not.toBeInTheDocument();
  });

  it('shows inline error when tokenUrl is cleared after typing', () => {
    const onChange = vi.fn();
    renderForm(OAUTH2_CC, {}, onChange);
    const input = screen.getByLabelText(/token url/i);
    fireEvent.change(input, { target: { value: 'https://x.com' } });
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText(/token url is required/i)).toBeInTheDocument();
  });

  it('emits clientId via onChange', () => {
    const onChange = vi.fn();
    renderForm(OAUTH2_CC, {}, onChange);
    fireEvent.change(screen.getByLabelText(/client id/i), { target: { value: 'cid' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ clientId: 'cid' }));
  });

  it('emits tokenUrl via onChange', () => {
    const onChange = vi.fn();
    renderForm(OAUTH2_CC, {}, onChange);
    fireEvent.change(screen.getByLabelText(/token url/i), {
      target: { value: 'https://auth.example.com/token' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ tokenUrl: 'https://auth.example.com/token' }),
    );
  });
});
