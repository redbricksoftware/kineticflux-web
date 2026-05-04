import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ActionBarProps {
  selectedKey: string | null;
  submitting?: boolean;
  onCancel: () => void;
  onStartBuilding: () => void;
  onBuildWithAssist: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ActionBar({
  selectedKey,
  submitting = false,
  onCancel,
  onStartBuilding,
  onBuildWithAssist,
}: ActionBarProps) {
  const disabled = selectedKey === null || submitting;

  return (
    <div className="flex items-center justify-end gap-2 border-t border-border bg-background px-4 py-3">
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={submitting}
      >
        Cancel
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={onBuildWithAssist}
        disabled={disabled}
        aria-disabled={disabled}
      >
        <Sparkles size={16} aria-hidden="true" className="mr-1.5" />
        Build with Assist
      </Button>
      <Button
        type="button"
        onClick={onStartBuilding}
        disabled={disabled}
        aria-disabled={disabled}
      >
        {submitting ? 'Creating…' : 'Start building'}
      </Button>
    </div>
  );
}
