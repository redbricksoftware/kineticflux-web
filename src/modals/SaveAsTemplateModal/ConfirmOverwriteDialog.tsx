import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatRelativeTime(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diffMs = now - then;

  if (isNaN(then)) return 'Unknown date';

  const seconds = Math.floor(diffMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const weeks = Math.floor(days / 7);
  const months = Math.floor(days / 30);
  const years = Math.floor(days / 365);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  if (days < 7) return days === 1 ? '1 day ago' : `${days} days ago`;
  if (weeks < 5) return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
  if (months < 12) return months === 1 ? '1 month ago' : `${months} months ago`;
  return years === 1 ? '1 year ago' : `${years} years ago`;
}

// ── Types ────────────────────────────────────────────────────────────────────

export interface ConfirmOverwriteDialogProps {
  open: boolean;
  templateName: string;
  description: string | null;
  updatedAt: string; // ISO date
  submitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

// ── Component ────────────────────────────────────────────────────────────────

export function ConfirmOverwriteDialog({
  open,
  templateName,
  description,
  updatedAt,
  submitting,
  onCancel,
  onConfirm,
}: ConfirmOverwriteDialogProps) {
  const { t } = useTranslation('flows');
  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('saveAsTemplate.overwriteTitle')}</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-fg">
              <p>
                <span className="font-semibold text-fg">{templateName}</span>
              </p>
              {description && <p>{description}</p>}
              <p>{t('saveAsTemplate.overwriteLastUpdated', { when: formatRelativeTime(updatedAt) })}</p>
              <p>
                {t('saveAsTemplate.overwriteBody2')}
              </p>
            </div>
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={submitting}
          >
            {t('create.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={onConfirm}
            disabled={submitting}
          >
            {submitting ? t('saveAsTemplate.overwriting') : t('saveAsTemplate.overwrite')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
