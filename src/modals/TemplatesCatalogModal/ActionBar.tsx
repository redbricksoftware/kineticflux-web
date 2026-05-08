import { Button } from '@/components/ui/button';

export interface ActionBarProps {
  selectedKey: string | null;
  submitting?: boolean;
  onCancel: () => void;
  onContinue: () => void;
}

export function ActionBar({
  selectedKey,
  submitting = false,
  onCancel,
  onContinue,
}: ActionBarProps) {
  const disabled = selectedKey === null || submitting;

  return (
    <div className="flex items-center justify-end gap-2 border-t border-border bg-background px-4 py-3">
      <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
        Cancel
      </Button>
      <Button
        type="button"
        onClick={onContinue}
        disabled={disabled}
        aria-disabled={disabled}
      >
        Continue
      </Button>
    </div>
  );
}
