import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { UpdateComponentsButton } from './UpdateComponentsButton';

let mockReport:
  | { draft: { drift: unknown[] }; published: { drift: Array<{ hasBreaking: boolean }> } }
  | undefined;
vi.mock('@/api/flows/useFlowComponentDrift', () => ({
  useFlowComponentDrift: () => ({ data: mockReport }),
}));
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org1' }));
// Modal is a heavy component; stub it so we can isolate button behavior
vi.mock('../updateComponents/UpdateComponentsModal', () => ({
  UpdateComponentsModal: () => <div data-testid="update-modal" />,
}));

const row = (hasBreaking: boolean) => ({ hasBreaking });
function renderBtn() {
  return render(
    <MemoryRouter initialEntries={['/flows/f1']}>
      <Routes>
        <Route path="/flows/:id" element={<UpdateComponentsButton />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('UpdateComponentsButton severity', () => {
  it('red alert when the published version is behind a breaking change', () => {
    mockReport = { draft: { drift: [] }, published: { drift: [row(true)] } };
    renderBtn();
    expect(screen.getByTestId('update-components-button')).toHaveAttribute(
      'data-severity',
      'breaking',
    );
  });
  it('orange updates when only the draft is outdated', () => {
    mockReport = { draft: { drift: [row(false)] }, published: { drift: [] } };
    renderBtn();
    expect(screen.getByTestId('update-components-button')).toHaveAttribute(
      'data-severity',
      'updates',
    );
  });
  it('publish-pending when draft clean but published behind (non-breaking)', () => {
    mockReport = { draft: { drift: [] }, published: { drift: [row(false)] } };
    renderBtn();
    expect(screen.getByTestId('update-components-button')).toHaveAttribute(
      'data-severity',
      'publish-pending',
    );
  });
  it('hidden when both clean', () => {
    mockReport = { draft: { drift: [] }, published: { drift: [] } };
    renderBtn();
    expect(screen.queryByTestId('update-components-button')).toBeNull();
  });
});
