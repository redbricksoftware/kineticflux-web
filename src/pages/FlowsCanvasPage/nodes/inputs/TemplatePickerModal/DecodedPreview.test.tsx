import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { DecodedPreview } from './DecodedPreview';

const nameOf = (id: string) => `Node(${id})`;

describe('DecodedPreview', () => {
  // Regression guard for the chip-identity bug: DecodedPreview used to branch
  // on path EMPTINESS to detect the reserved `now` token, but any node ref may
  // legally have an empty path too (`{{someNode}}` parses to path: []). A
  // bare, pre-existing ref chip must keep rendering through chip_label — not
  // fall back to the bare node name, which is reserved for `now`.
  it('a bare non-now ref renders through chip_label, not bare nodeName', () => {
    render(<DecodedPreview literal="{{someNode}}" nodeDisplayName={nameOf} />);
    // chip_label: "{{nodeName}} › {{path}}" — path is empty here, so the
    // rendered label is "Node(someNode) › " (testing-library's default title
    // matcher trims trailing whitespace before comparing).
    expect(screen.getByTitle('Node(someNode) ›')).toBeInTheDocument();
    expect(screen.queryByTitle('Node(someNode)')).not.toBeInTheDocument();
  });

  it('the reserved now token with a date filter renders as bare nodeName plus date decoration', () => {
    render(<DecodedPreview literal="{{now | date('date')}}" nodeDisplayName={nameOf} />);
    // chip_label_with_date: "{{base}} · date({{format}})" — base is the bare
    // nodeName (no " › path") because nodeId === RESERVED_NOW_REF.
    expect(screen.getByTitle("Node(now) · date(date)")).toBeInTheDocument();
  });
});
