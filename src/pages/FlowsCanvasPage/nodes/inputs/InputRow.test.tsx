import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { InputRow } from './InputRow';

describe('InputRow', () => {
  it('renders the label and children', () => {
    render(<InputRow label="Token URL"><span>child</span></InputRow>);
    expect(screen.getByText('Token URL')).toBeInTheDocument();
    expect(screen.getByText('child')).toBeInTheDocument();
  });

  it('renders required indicator when required', () => {
    render(<InputRow label="Client ID" required><span /></InputRow>);
    expect(screen.getByLabelText(/required/i)).toBeInTheDocument();
  });

  it('renders helper text from info', () => {
    render(<InputRow label="x" info="some help"><span /></InputRow>);
    expect(screen.getByText('some help')).toBeInTheDocument();
  });

  it('renders error message when provided', () => {
    render(<InputRow label="x" error="must be set"><span /></InputRow>);
    expect(screen.getByRole('alert')).toHaveTextContent('must be set');
  });

  it('renders templatePickerButton in the label row when provided', () => {
    render(
      <InputRow label="Message" templatePickerButton={<button type="button" data-testid="picker-btn">{'{}'}</button>}>
        <input />
      </InputRow>,
    );
    expect(screen.getByTestId('picker-btn')).toBeInTheDocument();
  });

  it('renders decodedPreview below children when provided', () => {
    render(
      <InputRow label="Message" decodedPreview={<span data-testid="preview">decoded</span>}>
        <input />
      </InputRow>,
    );
    expect(screen.getByTestId('preview')).toBeInTheDocument();
    expect(screen.getByText('decoded')).toBeInTheDocument();
  });

  it('uses role=group with aria-labelledby to avoid nested-label for multi-control children', () => {
    render(
      <InputRow label="Options">
        <label><input type="checkbox" /> foo</label>
        <label><input type="checkbox" /> bar</label>
      </InputRow>,
    );
    const group = screen.getByRole('group');
    expect(group).toBeInTheDocument();
    // The group must be labelled — aria-labelledby should point to the label span
    expect(group).toHaveAttribute('aria-labelledby');
    const labelledById = group.getAttribute('aria-labelledby')!;
    const labelEl = document.getElementById(labelledById);
    expect(labelEl).not.toBeNull();
    expect(labelEl!.textContent).toContain('Options');
  });
});

describe('InputRow — connected state', () => {
  it('renders the connected badge instead of the editor when `connected` is supplied', () => {
    render(
      <InputRow
        label="Input"
        connected={{ upstreamLabel: 'LLM #1', sourceHandle: 'llm' }}
      >
        <input data-testid="editor" />
      </InputRow>,
    );
    expect(screen.queryByTestId('editor')).toBeNull();
    expect(screen.getByText(/from LLM #1\.llm/i)).toBeInTheDocument();
  });

  it('renders the editor when `connected` is undefined', () => {
    render(
      <InputRow label="Input">
        <input data-testid="editor" />
      </InputRow>,
    );
    expect(screen.getByTestId('editor')).toBeInTheDocument();
  });
});
