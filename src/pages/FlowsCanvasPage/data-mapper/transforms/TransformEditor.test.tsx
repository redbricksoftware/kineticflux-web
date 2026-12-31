import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TransformEditor } from './TransformEditor';

describe('TransformEditor', () => {
  it('renders both tabs when open with a mapping', () => {
    render(
      <TransformEditor
        open
        onClose={vi.fn()}
        mapping={{ id: '1', scope: '$', sourcePath: '$.a', targetPath: '$.b', transforms: [] }}
        initialValue=""
        jsScope={{ value: null }}
        recordSource={{}}
        onChangeTransforms={vi.fn()}
      />
    );
    expect(screen.getByText('Built-in')).toBeInTheDocument();
    expect(screen.getByText('JavaScript')).toBeInTheDocument();
  });
});
