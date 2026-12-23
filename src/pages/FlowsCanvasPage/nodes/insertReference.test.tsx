import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type * as Picker from './inputs/TemplatePickerModal';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { NodeInputForm } from './NodeInputForm';

vi.mock('./inputs/TemplatePickerModal', async (importOriginal) => ({
  ...(await importOriginal<typeof Picker>()),
  TemplatePickerModal: ({ onInsert, onClose }: { onInsert: (e: string) => void; onClose: () => void }) => (
    <button type="button" onClick={() => { onInsert('{{node.a.b}}'); onClose(); }}>pick</button>
  ),
}));

/** Inserts a reference into the only field (web-044-08). */
function insertInto(input: object, data: object) {
  const manifest = { componentId: 'x', name: 'x', displayName: 'X', inputs: [{ name: 'f', displayName: 'F', ...input }], outputs: [] } as unknown as ComponentManifestDTO;
  const onChange = vi.fn();
  render(
    <NodeInputForm manifest={manifest} data={data as Record<string, unknown>} organizationId="o" onChange={onChange} nodeId="n1" allNodes={[{ id: 'n1', data: { componentId: 'x' } }]} allEdges={[]} manifests={new Map([['x', manifest]])} />,
  );
  fireEvent.click(screen.getByRole('button', { name: /insert reference/i }));
  fireEvent.click(screen.getByRole('button', { name: 'pick' }));
  return onChange;
}

it('adds a reference to the default that the field shows', () => {
  expect(insertInto({ type: InputTypeENUM.STRING, value: 'Hello ' }, {})).toHaveBeenCalledWith('f', 'Hello {{node.a.b}}');
});

it('leaves a default alone that was emptied', () => {
  expect(insertInto({ type: InputTypeENUM.STRING, value: 'Hello ' }, { f: '' })).toHaveBeenCalledWith('f', '{{node.a.b}}');
});

it('asks before it replaces a value that is not text', () => {
  const onChange = insertInto({ type: InputTypeENUM.DATA }, { f: [1, 2] });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
  expect(onChange).toHaveBeenCalledWith('f', '{{node.a.b}}');
});

it('keeps that value if the answer is no', () => {
  const onChange = insertInto({ type: InputTypeENUM.DATA }, { f: { a: 1 } });
  fireEvent.click(screen.getByRole('button', { name: 'Keep the value' }));
  expect(onChange).not.toHaveBeenCalled();
});
