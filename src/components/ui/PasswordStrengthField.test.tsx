import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import {
  PasswordStrengthField,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MIN_SCORE,
  type PasswordValidity,
} from './PasswordStrengthField';

function Harness({ onValidity, userInputs }: { onValidity: (v: PasswordValidity) => void; userInputs?: string[] }) {
  const [value, setValue] = useState('');
  return (
    <PasswordStrengthField
      inputId="pw"
      ariaLabel="Password"
      value={value}
      userInputs={userInputs}
      onChange={(v, validity) => {
        setValue(v);
        onValidity(validity);
      }}
    />
  );
}

describe('PasswordStrengthField', () => {
  it('exposes the policy thresholds', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(12);
    expect(PASSWORD_MIN_SCORE).toBe(3);
  });

  it('reports invalid for a long-but-guessable password (score < 3)', async () => {
    const onValidity = vi.fn();
    const user = userEvent.setup();
    render(<Harness onValidity={onValidity} />);
    await user.type(screen.getByLabelText('Password'), 'password1234');
    const last = onValidity.mock.calls.at(-1)![0];
    expect(last.length).toBe(12);
    expect(last.score).toBeLessThan(PASSWORD_MIN_SCORE);
    expect(last.valid).toBe(false);
  });

  it('reports invalid for a strong-but-too-short password', async () => {
    const onValidity = vi.fn();
    const user = userEvent.setup();
    render(<Harness onValidity={onValidity} />);
    await user.type(screen.getByLabelText('Password'), 'aB3$xZ9!');
    const last = onValidity.mock.calls.at(-1)![0];
    expect(last.length).toBeLessThan(PASSWORD_MIN_LENGTH);
    expect(last.valid).toBe(false);
  });

  it('reports valid for a long high-entropy passphrase', async () => {
    const onValidity = vi.fn();
    const user = userEvent.setup();
    render(<Harness onValidity={onValidity} />);
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery-staple-92');
    const last = onValidity.mock.calls.at(-1)![0];
    expect(last.score).toBeGreaterThanOrEqual(PASSWORD_MIN_SCORE);
    expect(last.valid).toBe(true);
  });

  it('penalizes a password equal to a user identifier', async () => {
    const onValidity = vi.fn();
    const user = userEvent.setup();
    render(<Harness onValidity={onValidity} userInputs={['jane.doe@acme.com']} />);
    await user.type(screen.getByLabelText('Password'), 'jane.doe@acme.com');
    const last = onValidity.mock.calls.at(-1)![0];
    expect(last.valid).toBe(false);
  });

  it('renders a strength meter once a value is entered', async () => {
    const user = userEvent.setup();
    render(<Harness onValidity={vi.fn()} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Password'), 'a');
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });
});
