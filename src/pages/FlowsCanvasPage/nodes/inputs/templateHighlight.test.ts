import { describe, it, expect } from 'vitest';
import { decodeTemplate } from './templateHighlight';

const nameOf = (id: string) => `Node(${id})`;

describe('decodeTemplate', () => {
  it('empty string returns empty array', () => {
    expect(decodeTemplate('', nameOf)).toEqual([]);
  });

  it('plain text with no {{ returns a single text segment', () => {
    const result = decodeTemplate('hello world', nameOf);
    expect(result).toEqual([{ kind: 'text', text: 'hello world' }]);
  });

  it('single ref returns text + chip segments', () => {
    const result = decodeTemplate('Hello {{node1.result}}!', nameOf);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ kind: 'text', text: 'Hello ' });
    expect(result[1]).toMatchObject({ kind: 'chip', nodeId: 'node1', nodeName: 'Node(node1)', path: 'result' });
    expect(result[2]).toEqual({ kind: 'text', text: '!' });
  });

  it('chip segment carries the source nodeId separate from the resolved nodeName', () => {
    // Regression guard: DecodedPreview must be able to tell "reserved now
    // token" apart from "any node ref with an empty path" by identity, not by
    // inferring it from path emptiness — a bare `{{someNode}}` ref legally
    // parses to an empty path too.
    const result = decodeTemplate('{{someNode}}', nameOf);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ kind: 'chip', nodeId: 'someNode', nodeName: 'Node(someNode)', path: '' });
  });

  it('ref with default filter carries defaultValue on chip', () => {
    const result = decodeTemplate("{{node1.user.name | default('there')}}", nameOf);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ kind: 'chip', defaultValue: 'there', path: 'user.name' });
  });

  it('parse error returns silent passthrough as single text segment', () => {
    // Deliberately malformed template — unclosed {{
    const malformed = 'value: {{broken';
    const result = decodeTemplate(malformed, nameOf);
    expect(result).toEqual([{ kind: 'text', text: malformed }]);
  });

  it('uses nodeDisplayName to resolve node ids', () => {
    const result = decodeTemplate('{{myNode.output}}', (id) => `Display of ${id}`);
    expect(result[0]).toMatchObject({ kind: 'chip', nodeName: 'Display of myNode' });
  });

  it('index path steps format correctly', () => {
    const result = decodeTemplate('{{node1.items[0].name}}', nameOf);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ kind: 'chip', path: 'items[0].name' });
  });

  it('ref with date filter carries dateArgs on chip', () => {
    const result = decodeTemplate("{{now|date('yyyy-MM-dd','America/New_York')}}", nameOf);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      kind: 'chip',
      nodeId: 'now',
      nodeName: 'Node(now)',
      path: '',
      dateArgs: ['yyyy-MM-dd', 'America/New_York'],
    });
  });

  it('ref with both default and date filters carries both on chip', () => {
    const result = decodeTemplate("{{trig.createdAt | default('n/a') | date('HH:mm')}}", nameOf);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      kind: 'chip',
      defaultValue: 'n/a',
      dateArgs: ['HH:mm'],
    });
  });

  it('ref without date filter leaves dateArgs undefined', () => {
    const result = decodeTemplate('{{node1.result}}', nameOf);
    expect(result[0]).toMatchObject({ kind: 'chip' });
    expect((result[0] as { dateArgs?: readonly string[] }).dateArgs).toBeUndefined();
  });
});
