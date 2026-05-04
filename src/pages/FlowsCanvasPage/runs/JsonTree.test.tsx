import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { JsonTree } from './JsonTree';

describe('JsonTree', () => {
  beforeEach(() => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });

  it('renders primitive values', () => {
    render(<JsonTree value={42} />);
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('renders strings in quotes', () => {
    render(<JsonTree value={'hello'} />);
    expect(screen.getByText('"hello"')).toBeInTheDocument();
  });

  it('renders null', () => {
    render(<JsonTree value={null} />);
    expect(screen.getByText('null')).toBeInTheDocument();
  });

  it('renders an object with collapsible keys', () => {
    render(<JsonTree value={{ a: 1, b: 'x' }} />);
    expect(screen.getByText('a')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('b')).toBeInTheDocument();
    expect(screen.getByText('"x"')).toBeInTheDocument();
  });

  it('collapses a nested object on click and re-expands', () => {
    render(<JsonTree value={{ outer: { inner: 1 } }} />);
    expect(screen.getByText('inner')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Collapse outer'));
    expect(screen.queryByText('inner')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Expand outer'));
    expect(screen.getByText('inner')).toBeInTheDocument();
  });

  it('renders array indices', () => {
    render(<JsonTree value={['a', 'b']} />);
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('"a"')).toBeInTheDocument();
    expect(screen.getByText('"b"')).toBeInTheDocument();
  });

  it('copies the entire value to clipboard from the root copy button', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<JsonTree value={{ a: 1 }} />);
    fireEvent.click(screen.getByLabelText('Copy root'));
    expect(writeText).toHaveBeenCalledWith(JSON.stringify({ a: 1 }, null, 2));
  });
});
