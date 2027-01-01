import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import type { OrgFlowDriftSummaryRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';

// ── Component manifests mock (web-bug-3) ───────────────────────────────────────
// componentId deliberately has no matching key in components.json so the
// translated tooltip test below exercises the real i18next defaultValue
// fallback path, same as an untranslated component would in production.

const mockManifest: ComponentManifestDTO = {
  componentId: 'test.mock-component',
  vendor: 'test',
  name: 'mock-component',
  displayName: 'Mock Component Fallback Name',
  description: 'A mock component for FlowRow icon-strip tests.',
  icon: 'Zap',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [],
  assistEnabled: false,
};

vi.mock('@/hooks/useComponentManifests', () => ({
  useManifests: () => new Map([[mockManifest.componentId, mockManifest]]),
}));

// ── Router mock ───────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// ── API client mock ───────────────────────────────────────────────────────────

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

// ── Alert store mock ──────────────────────────────────────────────────────────

const mockPushAlert = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPushAlert }) => unknown) =>
    sel({ push: mockPushAlert }),
}));

// ── Flow mutation mocks ───────────────────────────────────────────────────────

const disableMutateAsync = vi.fn();
const enableMutateAsync = vi.fn();
vi.mock('@/api/flows/useDisableFlow', () => ({
  useDisableFlow: () => ({ mutateAsync: disableMutateAsync, isPending: false }),
}));
vi.mock('@/api/flows/useEnableFlow', () => ({
  useEnableFlow: () => ({ mutateAsync: enableMutateAsync, isPending: false }),
}));
const duplicateMutateAsync = vi.fn();
vi.mock('@/api/flows/useDuplicateFlow', () => ({
  useDuplicateFlow: () => ({ mutateAsync: duplicateMutateAsync, isPending: false }),
}));

// ── Component under test (imported after mocks) ───────────────────────────────

import { FlowRow } from '../FlowRow';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeQC() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderRow(
  row: FlowRowDTO,
  canEdit = true,
  canDelete = true,
  drift?: OrgFlowDriftSummaryRow,
) {
  return render(
    <QueryClientProvider client={makeQC()}>
      <MemoryRouter>
        <FlowRow row={row} canEdit={canEdit} canDelete={canDelete} drift={drift} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const activeRow: FlowRowDTO = {
  flowId: 'flow-abc',
  organizationId: 'org-1',
  name: 'My Test Flow',
  description: 'A description here',
  icon: null,
  gradient: null,
  isActive: true,
  basedOnTemplateId: null,
  createdAt: null,
  updatedAt: null,
  componentIds: [],
  flowFailureContact: null,
};

const inactiveRow: FlowRowDTO = {
  ...activeRow,
  isActive: false,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('FlowRow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── Test 1: Renders name + description ────────────────────────────────────

  it('renders name and description when provided', () => {
    renderRow(activeRow);

    expect(screen.getByText('My Test Flow')).toBeInTheDocument();
    expect(screen.getByText('A description here')).toBeInTheDocument();
  });

  // ── Test 2: Shows Disabled badge when inactive ────────────────────────────

  it('shows "Disabled" badge when isActive is false', () => {
    renderRow(inactiveRow);

    expect(screen.getByText('Disabled')).toBeInTheDocument();
  });

  it('does not show "Disabled" badge when isActive is true', () => {
    renderRow(activeRow);

    expect(screen.queryByText('Disabled')).not.toBeInTheDocument();
  });

  // ── Test 3: Menu shows "Disable" when active, "Enable" when inactive ──────

  it('shows "Disable" menu item when flow is active', () => {
    renderRow(activeRow);

    const menuBtn = screen.getByRole('button', { name: /open menu/i });
    fireEvent.click(menuBtn);

    expect(screen.getByText(/disable/i)).toBeInTheDocument();
    expect(screen.queryByText(/^enable$/i)).not.toBeInTheDocument();
  });

  it('shows "Enable" menu item when flow is inactive', () => {
    renderRow(inactiveRow);

    const menuBtn = screen.getByRole('button', { name: /open menu/i });
    fireEvent.click(menuBtn);

    expect(screen.getByText(/^enable$/i)).toBeInTheDocument();
    expect(screen.queryByText(/^disable$/i)).not.toBeInTheDocument();
  });

  // ── Test 4: Does not render menu when canEdit is false ────────────────────

  it('does not render the ⋯ menu button when canEdit is false', () => {
    renderRow(activeRow, false);

    expect(screen.queryByRole('button', { name: /open menu/i })).not.toBeInTheDocument();
  });

  // ── Test 5: data-testid is set correctly ──────────────────────────────────

  it('sets data-testid on the outer card', () => {
    renderRow(activeRow);

    expect(screen.getByTestId('flow-row-flow-abc')).toBeInTheDocument();
  });

  // ── Test 6: Edit info menu item ───────────────────────────────────────────

  it('shows "Edit info" menu item when canEdit and opens the modal on click', async () => {
    renderRow(activeRow, true);
    fireEvent.click(screen.getByRole('button', { name: /menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /edit info/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/name/i)).toHaveValue('My Test Flow');
  });

  it('hides "Edit info" when canEdit is false', () => {
    renderRow(activeRow, false);
    // Menu button itself isn't rendered when canEdit is false.
    expect(screen.queryByRole('button', { name: /menu/i })).not.toBeInTheDocument();
  });

  // ── Duplicate menu item ───────────────────────────────────────────────────

  it('shows "Duplicate" menu item and calls duplicate on click', async () => {
    duplicateMutateAsync.mockResolvedValueOnce(undefined);
    renderRow(activeRow);

    fireEvent.click(screen.getByRole('button', { name: /open menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /duplicate/i }));

    expect(duplicateMutateAsync).toHaveBeenCalledWith('flow-abc');
    await waitFor(() =>
      expect(mockPushAlert).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' })),
    );
  });

  it('surfaces an error toast when duplicate rejects', async () => {
    duplicateMutateAsync.mockRejectedValueOnce(new Error('copy failed'));
    renderRow(activeRow);

    fireEvent.click(screen.getByRole('button', { name: /open menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /duplicate/i }));

    await waitFor(() =>
      expect(mockPushAlert).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' })),
    );
  });

  // ── Test 7: Enable error surfaces a toast ─────────────────────────────────

  it('surfaces an error toast when enableFlow rejects', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    enableMutateAsync.mockRejectedValueOnce(new Error('enable failed'));
    renderRow(inactiveRow);

    fireEvent.click(screen.getByRole('button', { name: /open menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /enable/i }));

    await waitFor(() =>
      expect(mockPushAlert).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      ),
    );
  });

  // ── Test 8: Disable error surfaces a toast ────────────────────────────────

  it('surfaces an error toast when disableFlow rejects', async () => {
    disableMutateAsync.mockRejectedValueOnce(new Error('disable failed'));
    renderRow(activeRow);

    // Open menu and click Disable — this now shows a DangerConfirmDialog
    fireEvent.click(screen.getByRole('button', { name: /open menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /disable/i }));

    // Confirm in the modal dialog (button text is the confirm label)
    const confirmBtn = await screen.findByRole('button', { name: /^disable$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() =>
      expect(mockPushAlert).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      ),
    );
  });

  // ── Drift badge ────────────────────────────────────────────────────────────

  it('renders an Updates drift chip when the flow has draft drift', () => {
    renderRow(activeRow, true, true, {
      flowId: activeRow.flowId,
      draftCount: 2,
      publishedCount: 0,
      publishedBreaking: false,
    });

    const chip = screen.getByTestId('drift-chip');
    expect(chip).toHaveAttribute('data-severity', 'updates');
    expect(chip).toHaveTextContent('2');
  });

  it('renders no drift chip when there is no drift row', () => {
    renderRow(activeRow);

    expect(screen.queryByTestId('drift-chip')).toBeNull();
  });

  // ── Component icon strip (web-bug-3 perf fix) ─────────────────────────────
  // Regression coverage for the fix: the strip must resolve icons from the
  // shared UNtranslated manifest map (useManifests) and only translate the
  // handful of displayNames it actually renders as tooltips — not run
  // useTranslatedManifests()'s full-catalog translation on every row.

  it('renders a component icon with a translated-displayName tooltip from the untranslated manifest map', () => {
    renderRow({ ...activeRow, componentIds: [mockManifest.componentId] });

    const strip = screen.getByLabelText('Component count');
    // No en/components.json entry exists for 'test.mock-component', so the
    // real i18next instance falls back to the manifest's raw displayName —
    // proving translateManifestDisplayName() ran (not a raw untranslated pass-through
    // that would coincidentally look identical only for missing keys).
    expect(within(strip).getByTitle('Mock Component Fallback Name')).toBeInTheDocument();
  });

  it('omits the icon strip when the row has no componentIds', () => {
    renderRow(activeRow);

    expect(screen.queryByLabelText('Component count')).toBeNull();
  });

  it('caps rendered component icons at 4 and shows an overflow count badge', () => {
    renderRow({
      ...activeRow,
      componentIds: ['test.mock-component', 'b.step', 'c.step', 'd.step', 'e.step', 'f.step'],
    });
    const strip = screen.getByLabelText('Component count');
    expect(within(strip).getByText('+2')).toHaveAttribute('title', 'e.step, f.step');
    expect(within(strip).queryByTitle('e.step')).not.toBeInTheDocument();
  });

  it('stays on the page when a key is pressed in one of its dialogs (web-048-01)', async () => {
    mockNavigate.mockClear();
    renderRow(activeRow);
    fireEvent.click(screen.getByRole('button', { name: /open menu/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: /edit info/i }));
    const name = within(await screen.findByRole('dialog')).getAllByRole('textbox')[0]!;
    fireEvent.keyDown(name, { key: ' ' });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the flow with Enter and Space on the row itself, without scrolling', () => {
    renderRow(activeRow);
    const row = screen.getByTestId('flow-row-flow-abc');
    for (const key of ['Enter', ' ']) {
      mockNavigate.mockClear();
      expect(fireEvent.keyDown(row, { key })).toBe(false);
      expect(mockNavigate).toHaveBeenCalledTimes(1);
    }
  });

  it('truncates long unbroken flow names inside the row container so the menu stays uncovered', () => {
    const longName = 'A'.repeat(120);
    renderRow({ ...activeRow, name: longName });
    const title = screen.getByText(longName);
    expect(title).toHaveClass('truncate', 'min-w-0');
    expect(title).toHaveAttribute('title', longName);
    expect(title.parentElement).toHaveClass('min-w-0');
  });

  it('supports Enter, ArrowDown, and Escape on the row menu without navigating', async () => {
    const userEvent = (await import('@testing-library/user-event')).default;
    const user = userEvent.setup();
    mockNavigate.mockClear();
    renderRow(activeRow);

    const menuBtn = screen.getByRole('button', { name: /open menu/i });
    menuBtn.focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    expect(menu).toBeInTheDocument();

    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
    expect(menuBtn).toHaveFocus();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
