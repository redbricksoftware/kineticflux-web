import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SlackBotTokenCredentialsForm } from '../SlackBotTokenCredentialsForm';

describe('SlackBotTokenCredentialsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the bot token input', () => {
    render(<SlackBotTokenCredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(/bot token/i)).toBeInTheDocument();
  });

  it('emits botToken via onChange when the user types', () => {
    const onChange = vi.fn();
    render(<SlackBotTokenCredentialsForm value={{}} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(/bot token/i), {
      target: { value: 'xoxb-123456789-123456789-AbCdEfGhIjKlMnOpQrSt' },
    });
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ botToken: 'xoxb-123456789-123456789-AbCdEfGhIjKlMnOpQrSt' }),
    );
  });

  it('shows an inline error when the token is non-empty and malformed', () => {
    render(
      <SlackBotTokenCredentialsForm value={{ botToken: 'not-a-slack-token' }} onChange={vi.fn()} />,
    );
    expect(screen.getByText(/bot token must start with xoxb-/i)).toBeInTheDocument();
  });

  it('does not show an error when the token is blank', () => {
    render(<SlackBotTokenCredentialsForm value={{ botToken: '' }} onChange={vi.fn()} />);
    expect(screen.queryByText(/bot token must start with xoxb-/i)).not.toBeInTheDocument();
  });

  it('does not show an error for a well-formed token', () => {
    render(
      <SlackBotTokenCredentialsForm
        value={{ botToken: 'xoxb-111-222-abc' }}
        onChange={vi.fn()}
      />,
    );
    expect(screen.queryByText(/bot token must start with xoxb-/i)).not.toBeInTheDocument();
  });

  it('renders a hint about where to find the token', () => {
    render(<SlackBotTokenCredentialsForm value={{}} onChange={vi.fn()} />);
    expect(screen.getByText(/api\.slack\.com\/apps/i)).toBeInTheDocument();
  });
});
