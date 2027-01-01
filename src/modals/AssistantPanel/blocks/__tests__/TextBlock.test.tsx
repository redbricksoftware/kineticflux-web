import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TextBlock } from '../TextBlock';

describe('TextBlock', () => {
  it('renders bold, inline code, lists, and pipe tables as semantic HTML', () => {
    const markdown = [
      'Check **status** using `list_flows`.',
      '',
      '- First item',
      '- Second item',
      '',
      '| Flow | Status |',
      '| --- | --- |',
      '| **Payroll** | `Healthy` |',
    ].join('\n');

    const { container } = render(<TextBlock text={markdown} />);
    expect(container.querySelector('strong')?.textContent).toBe('status');
    expect(container.querySelector('ul')).toBeInTheDocument();
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Flow' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Payroll' }).querySelector('strong')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Healthy' }).querySelector('code')).toBeInTheDocument();
  });

  it('escapes raw HTML payloads safely', () => {
    const { container } = render(
      <TextBlock text={'Hello <script>alert(1)</script> <img src="x" onerror="alert(2)" />'} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
  });

  it('does not parse pipe lines inside fenced code blocks as tables', () => {
    const markdown = ['```', '| a | b |', '| --- | --- |', '| 1 | 2 |', '```'].join('\n');
    const { container } = render(<TextBlock text={markdown} />);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('pre')).toBeInTheDocument();
  });
});
