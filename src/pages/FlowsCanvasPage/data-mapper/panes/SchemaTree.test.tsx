import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { SchemaTree } from './SchemaTree';

describe('SchemaTree', () => {
  it('renders a leaf per field with a pip', () => {
    const schema: SchemaTreeDTO = {
      kind: 'object',
      optional: false,
      fields: {
        firstName: { kind: 'scalar', scalarType: 'string', optional: false },
        age: { kind: 'scalar', scalarType: 'number', optional: true },
      },
    };
    render(<SchemaTree side="source" schema={schema} />);
    expect(screen.getByText('firstName')).toBeInTheDocument();
    expect(screen.getByText('age')).toBeInTheDocument();
    expect(screen.getByText('number?')).toBeInTheDocument();
    expect(screen.getAllByTestId('schema-tree-source').length).toBe(1);
    expect(document.querySelectorAll('[data-mapper-pip="true"]').length).toBe(2);
  });

  it('renders pips on the LEFT for target side', () => {
    const schema: SchemaTreeDTO = {
      kind: 'object',
      optional: false,
      fields: { firstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    };
    render(<SchemaTree side="target" schema={schema} />);
    const pip = document.querySelector('[data-mapper-pip="true"]')!;
    expect(pip.getAttribute('data-side')).toBe('left');
  });

  it('renders nothing for non-object schemas', () => {
    const schema: SchemaTreeDTO = { kind: 'scalar', scalarType: 'string', optional: false };
    render(<SchemaTree side="source" schema={schema} />);
    expect(document.querySelectorAll('[data-mapper-pip="true"]').length).toBe(0);
  });

  // WEB-TEST-006: the Enter/Space activate + Escape cancel + aria-pressed
  // keyboard affordance (SchemaTree.tsx lines 95-124) had zero assertions.
  describe('keyboard activation (R3 finding #19)', () => {
    const schema: SchemaTreeDTO = {
      kind: 'object',
      optional: false,
      fields: { firstName: { kind: 'scalar', scalarType: 'string', optional: false } },
    };

    it('activates on Enter, calling onPipKeyboardActivate with the field path', () => {
      const onActivate = vi.fn();
      render(<SchemaTree side="source" schema={schema} onPipKeyboardActivate={onActivate} />);
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      fireEvent.keyDown(pip, { key: 'Enter' });
      expect(onActivate).toHaveBeenCalledWith('$.firstName');
    });

    it('activates on Space, calling onPipKeyboardActivate with the field path', () => {
      const onActivate = vi.fn();
      render(<SchemaTree side="source" schema={schema} onPipKeyboardActivate={onActivate} />);
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      fireEvent.keyDown(pip, { key: ' ' });
      expect(onActivate).toHaveBeenCalledWith('$.firstName');
    });

    it('activates on click, calling onPipKeyboardActivate with the field path', () => {
      const onActivate = vi.fn();
      render(<SchemaTree side="source" schema={schema} onPipKeyboardActivate={onActivate} />);
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      fireEvent.click(pip);
      expect(onActivate).toHaveBeenCalledWith('$.firstName');
    });

    it('signals cancel on Escape via the __cancel__ sentinel', () => {
      const onActivate = vi.fn();
      render(<SchemaTree side="source" schema={schema} onPipKeyboardActivate={onActivate} />);
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      fireEvent.keyDown(pip, { key: 'Escape' });
      expect(onActivate).toHaveBeenCalledWith('__cancel__');
    });

    it('does not activate for other keys', () => {
      const onActivate = vi.fn();
      render(<SchemaTree side="source" schema={schema} onPipKeyboardActivate={onActivate} />);
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      fireEvent.keyDown(pip, { key: 'Tab' });
      expect(onActivate).not.toHaveBeenCalled();
    });

    it('sets aria-pressed=true on the source pip currently picked up', () => {
      render(
        <SchemaTree
          side="source"
          schema={schema}
          onPipKeyboardActivate={vi.fn()}
          keyboardPickedPath="$.firstName"
        />,
      );
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      expect(pip).toHaveAttribute('aria-pressed', 'true');
    });

    it('sets aria-pressed=false on a source pip that is not the picked one', () => {
      render(
        <SchemaTree
          side="source"
          schema={schema}
          onPipKeyboardActivate={vi.fn()}
          keyboardPickedPath="$.someOtherField"
        />,
      );
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      expect(pip).toHaveAttribute('aria-pressed', 'false');
    });

    it('sets aria-pressed=true on a target pip whenever any source is picked up', () => {
      render(
        <SchemaTree
          side="target"
          schema={schema}
          onPipKeyboardActivate={vi.fn()}
          keyboardPickedPath="$.firstName"
        />,
      );
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      expect(pip).toHaveAttribute('aria-pressed', 'true');
    });

    it('has no keydown handler and is not focusable-active when onPipKeyboardActivate is omitted', () => {
      render(<SchemaTree side="source" schema={schema} />);
      const pip = document.querySelector('[data-mapper-pip="true"]')!;
      // tabIndex is still 0 (focusable, per the finding's note that the tile
      // signals activatable), but keydown is a no-op with no handler wired.
      expect(pip).toHaveAttribute('tabindex', '0');
      expect(() => fireEvent.keyDown(pip, { key: 'Enter' })).not.toThrow();
    });
  });

  it('offers no line for a field whose path a run cannot read, and says why (web-909-02)', () => {
    const field = { kind: 'scalar', scalarType: 'string', optional: false } as const;
    const schema: SchemaTreeDTO = { kind: 'object', optional: false, fields: { ok: field, 'first-name': field, "it's": field, 'a{b}': field, constructor: field } };
    render(<SchemaTree side="source" schema={schema} />);
    expect([...document.querySelectorAll('[data-mapper-pip]')].map((p) => p.getAttribute('data-field-path'))).toEqual(['$.ok', "$['first-name']", "$['it\\'s']"]);
    expect(screen.getByText(/cannot be used here/)).toHaveTextContent(/: a\{b\}, constructor$/);
  });

  describe('fields inside of an object', () => {
    const text = { kind: 'scalar', scalarType: 'string', optional: false } as const;
    const number = { kind: 'scalar', scalarType: 'number', optional: false } as const;
    const schema: SchemaTreeDTO = {
      kind: 'object',
      optional: false,
      fields: {
        totals: { kind: 'object', optional: false, fields: { subtotal: number, 'tax-rate': number } },
        lineItems: { kind: 'array', optional: false, element: { kind: 'object', optional: false, fields: { unit: text } } },
        'a{b}': { kind: 'object', optional: false, fields: { inside: text } },
      },
    };

    it('expands objects and arrays of objects, skipping fields that a run cannot read', () => {
      render(<SchemaTree side="source" schema={schema} />);
      expect([...document.querySelectorAll('[data-mapper-pip]')].map((p) => p.getAttribute('data-field-path'))).toEqual([
        '$.totals', '$.totals.subtotal', "$.totals['tax-rate']", '$.lineItems', '$.lineItems[0].unit',
      ]);
      expect(screen.getByText(/cannot be used here/)).toHaveTextContent(/: a\{b\}$/);
    });

    it('hides array item fields when the parent array is collapsed and previews item 0 values when expanded', () => {
      const { rerender } = render(
        <SchemaTree side="source" schema={schema} values={{ totals: { subtotal: 880 }, lineItems: [{ unit: 'kg' }] }} onToggle={vi.fn()} />,
      );
      expect(screen.getByText('"kg"')).toBeInTheDocument();
      expect(screen.queryByText(/\[\{"unit":"kg"\}\]/)).not.toBeInTheDocument();
      expect(screen.getByText(/array · first item/)).toBeInTheDocument();

      rerender(
        <SchemaTree
          side="source"
          schema={schema}
          values={{ totals: { subtotal: 880 }, lineItems: [{ unit: 'kg' }] }}
          collapsed={new Set(['$.lineItems'])}
          onToggle={vi.fn()}
        />,
      );
      expect(screen.queryByText('unit')).not.toBeInTheDocument();
      expect(screen.getByText('[{"unit":"kg"}]')).toBeInTheDocument();
    });

    it('shows their sample, which the object then does not repeat, while keeping empty arrays visible', () => {
      render(<SchemaTree side="source" schema={schema} values={{ totals: { subtotal: 880 }, lineItems: [] }} />);
      expect(screen.getByText('880')).toBeInTheDocument();
      expect(screen.getByText('[]')).toBeInTheDocument();
      expect(screen.queryByText(/"subtotal"/)).not.toBeInTheDocument();
    });
  });
});
