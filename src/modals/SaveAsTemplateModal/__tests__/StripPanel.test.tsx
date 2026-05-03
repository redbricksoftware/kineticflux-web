import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import StripPanel from '../StripPanel';
import type { BlankableFieldInfo } from '../scanBlankableFields';

// ── helpers ─────────────────────────────────────────────────────────────────

function makeField(
  nodeId: string,
  fieldName: string,
  componentDisplayName: string,
  fieldDisplayName: string,
): BlankableFieldInfo {
  return { nodeId, fieldName, componentDisplayName, fieldDisplayName };
}

function fieldKey(nodeId: string, fieldName: string): string {
  return `${nodeId}:${fieldName}`;
}

const FIELDS_5: BlankableFieldInfo[] = [
  makeField('n1', 'api_key', 'Alpha', 'API Key'),
  makeField('n1', 'secret', 'Alpha', 'Secret'),
  makeField('n2', 'token', 'Beta', 'Token'),
  makeField('n2', 'password', 'Beta', 'Password'),
  makeField('n3', 'cert', 'Gamma', 'Certificate'),
];

const noop = () => {};

// Default props: open, all fields blanked (keptKeys empty), no locked fields
function renderPanel(overrides: Partial<Parameters<typeof StripPanel>[0]> = {}) {
  const defaults = {
    fields: FIELDS_5,
    keptKeys: new Set<string>(),
    onToggle: noop,
    open: true,
    onOpenChange: noop,
  };
  return render(<StripPanel {...defaults} {...overrides} />);
}

// ── tests ────────────────────────────────────────────────────────────────────

describe('StripPanel', () => {
  describe('grouping', () => {
    it('renders fields grouped by componentDisplayName', () => {
      renderPanel();
      // Group headers
      expect(screen.getByText('Alpha')).toBeInTheDocument();
      expect(screen.getByText('Beta')).toBeInTheDocument();
      expect(screen.getByText('Gamma')).toBeInTheDocument();
      // Field labels
      expect(screen.getByText('API Key')).toBeInTheDocument();
      expect(screen.getByText('Secret')).toBeInTheDocument();
      expect(screen.getByText('Token')).toBeInTheDocument();
      expect(screen.getByText('Password')).toBeInTheDocument();
      expect(screen.getByText('Certificate')).toBeInTheDocument();
    });

    it('sorts groups alphabetically (case-insensitive)', () => {
      const fields: BlankableFieldInfo[] = [
        makeField('n1', 'f1', 'Zebra', 'F1'),
        makeField('n2', 'f2', 'alpha', 'F2'),
        makeField('n3', 'f3', 'Mango', 'F3'),
      ];
      renderPanel({ fields });
      const headings = screen.getAllByRole('heading', { level: 4 });
      const names = headings.map((h) => h.textContent);
      expect(names).toEqual(['alpha', 'Mango', 'Zebra']);
    });
  });

  describe('locked fields', () => {
    it('renders Lock icon for locked fields and no checkbox', () => {
      const isLocked = (info: BlankableFieldInfo) =>
        info.nodeId === 'n1' && info.fieldName === 'api_key';

      renderPanel({ isLocked });

      // The locked row's label text should still be visible
      expect(screen.getByText('API Key')).toBeInTheDocument();

      // "Always blanked" hint should appear
      expect(screen.getByText('Always blanked')).toBeInTheDocument();

      // Lock SVG: lucide renders class "lucide lucide-lock"
      const lockIcons = document.querySelectorAll('svg.lucide-lock');
      expect(lockIcons.length).toBeGreaterThan(0);

      // The locked field's row should NOT have a checkbox
      const checkboxes = screen.getAllByRole('checkbox');
      // 5 total fields, 1 locked → 4 checkboxes
      expect(checkboxes).toHaveLength(4);
    });

    it('no Lock icons when no fields are locked', () => {
      renderPanel();
      const lockIcons = document.querySelectorAll('svg.lucide-lock');
      expect(lockIcons).toHaveLength(0);
    });
  });

  describe('counter copy', () => {
    it('shows "What gets stripped (3 of 5)" when 3 of 5 are blanked', () => {
      const keptKeys = new Set([fieldKey('n1', 'api_key'), fieldKey('n2', 'token')]);
      renderPanel({ keptKeys });
      expect(screen.getByText('What gets stripped (3 of 5)')).toBeInTheDocument();
    });

    it('shows "What gets stripped (5)" when all 5 are blanked (keptCount = 0)', () => {
      renderPanel({ keptKeys: new Set() });
      expect(screen.getByText('What gets stripped (5)')).toBeInTheDocument();
    });

    it('hides the counter entirely when all 5 are kept (keptCount = 5)', () => {
      const keptKeys = new Set(FIELDS_5.map((f) => fieldKey(f.nodeId, f.fieldName)));
      renderPanel({ keptKeys });
      expect(screen.queryByText(/What gets stripped/)).not.toBeInTheDocument();
    });
  });

  describe('warning box', () => {
    it('shows yellow warning box when keptCount > 0', () => {
      const keptKeys = new Set([fieldKey('n1', 'api_key')]);
      renderPanel({ keptKeys });
      // warning box has role="status"
      const statusEls = screen.getAllByRole('status');
      expect(statusEls.length).toBeGreaterThan(0);
      // At least one should contain the credentials text
      const hasWarning = statusEls.some((el) =>
        el.textContent?.includes('credential'),
      );
      expect(hasWarning).toBe(true);
    });

    it('does NOT show warning box when keptCount = 0', () => {
      renderPanel({ keptKeys: new Set() });
      // No "credentials will be saved" text
      expect(screen.queryByText(/credentials? will be saved/)).not.toBeInTheDocument();
    });
  });

  describe('empty state', () => {
    it('shows "No credential fields detected." when fields is empty', () => {
      renderPanel({ fields: [] });
      expect(screen.getByText('No credential fields detected.')).toBeInTheDocument();
    });

    it('does not show empty state when fields are present', () => {
      renderPanel();
      expect(
        screen.queryByText('No credential fields detected.'),
      ).not.toBeInTheDocument();
    });
  });

  describe('onToggle', () => {
    it('calls onToggle with correct (nodeId, fieldName) when checkbox clicked', () => {
      const onToggle = vi.fn();
      renderPanel({ onToggle });
      // Click the checkbox for 'Alpha / API Key' (n1, api_key)
      const checkboxes = screen.getAllByRole('checkbox');
      // checkboxes should be in DOM order: n1/api_key, n1/secret, n2/token, n2/password, n3/cert
      fireEvent.click(checkboxes[0]!);
      expect(onToggle).toHaveBeenCalledWith('n1', 'api_key');
    });

    it('calls onToggle once per click', () => {
      const onToggle = vi.fn();
      renderPanel({ onToggle });
      const checkboxes = screen.getAllByRole('checkbox');
      fireEvent.click(checkboxes[2]!);
      expect(onToggle).toHaveBeenCalledTimes(1);
      expect(onToggle).toHaveBeenCalledWith('n2', 'token');
    });
  });

  describe('bulk buttons', () => {
    it('calls onBulkToggle("blank") when "Blank all" is clicked', () => {
      const onBulkToggle = vi.fn();
      renderPanel({ onBulkToggle });
      fireEvent.click(screen.getByRole('button', { name: 'Blank all' }));
      expect(onBulkToggle).toHaveBeenCalledWith('blank');
    });

    it('calls onBulkToggle("keep") when "Keep all" is clicked', () => {
      const onBulkToggle = vi.fn();
      renderPanel({ onBulkToggle });
      fireEvent.click(screen.getByRole('button', { name: 'Keep all' }));
      expect(onBulkToggle).toHaveBeenCalledWith('keep');
    });

    it('does NOT render bulk buttons when onBulkToggle is not provided', () => {
      renderPanel({ onBulkToggle: undefined });
      expect(screen.queryByRole('button', { name: 'Blank all' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Keep all' })).not.toBeInTheDocument();
    });
  });

  describe('open/close', () => {
    it('calls onOpenChange(false) when summary is clicked while open', () => {
      const onOpenChange = vi.fn();
      renderPanel({ open: true, onOpenChange });
      // The summary element intercepts click
      const summary = document.querySelector('summary')!;
      fireEvent.click(summary);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('calls onOpenChange(true) when summary is clicked while closed', () => {
      const onOpenChange = vi.fn();
      renderPanel({ open: false, onOpenChange });
      const summary = document.querySelector('summary')!;
      fireEvent.click(summary);
      expect(onOpenChange).toHaveBeenCalledWith(true);
    });

    it('does not render field list when closed', () => {
      renderPanel({ open: false });
      expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
    });
  });
});
