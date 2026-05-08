import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FlowDetailsStep } from '../FlowDetailsStep';

const baseProps = {
  initial: { name: '', description: '', icon: 'Workflow', gradient: '0' },
  submitting: false,
  onBack: vi.fn(),
  onCreate: vi.fn(),
  onCreateWithAssist: vi.fn(),
};

describe('FlowDetailsStep', () => {
  it('renders empty initial values for blank flow', () => {
    render(<FlowDetailsStep {...baseProps} />);
    const input = screen.getByLabelText(/^name/i) as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it('pre-fills name from initial values and selects the text', () => {
    render(
      <FlowDetailsStep
        {...baseProps}
        initial={{ name: 'Slack Notification', description: 'D', icon: 'Slack', gradient: '1' }}
      />,
    );
    const input = screen.getByLabelText(/^name/i) as HTMLInputElement;
    expect(input.value).toBe('Slack Notification');
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('Slack Notification'.length);
  });

  it('disables Create when name is empty/whitespace', () => {
    render(<FlowDetailsStep {...baseProps} />);
    const create = screen.getByRole('button', { name: /^create$/i });
    expect(create).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: '   ' } });
    expect(create).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: 'OK' } });
    expect(create).toBeEnabled();
  });

  it('calls onCreate with trimmed form values', () => {
    const onCreate = vi.fn();
    render(<FlowDetailsStep {...baseProps} onCreate={onCreate} />);
    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: '  My Flow  ' } });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: '  desc  ' } });
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    expect(onCreate).toHaveBeenCalledWith({
      name: 'My Flow',
      description: 'desc',
      icon: 'Workflow',
      gradient: '0',
    });
  });

  it('calls onBack when Back is clicked', () => {
    const onBack = vi.fn();
    render(<FlowDetailsStep {...baseProps} onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: /^back$/i }));
    expect(onBack).toHaveBeenCalled();
  });

  it('calls onCreateWithAssist with trimmed values', () => {
    const onCreateWithAssist = vi.fn();
    render(<FlowDetailsStep {...baseProps} onCreateWithAssist={onCreateWithAssist} />);
    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: 'My Flow' } });
    fireEvent.click(screen.getByRole('button', { name: /assist/i }));
    expect(onCreateWithAssist).toHaveBeenCalledWith({
      name: 'My Flow',
      description: '',
      icon: 'Workflow',
      gradient: '0',
    });
  });

  it('shows "Creating..." when submitting and disables footer buttons', () => {
    render(<FlowDetailsStep {...baseProps} submitting initial={{ ...baseProps.initial, name: 'X' }} />);
    expect(screen.getByRole('button', { name: /creating/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^back$/i })).toBeDisabled();
  });
});
