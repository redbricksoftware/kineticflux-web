import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '@/components/ui';

interface Props {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  height?: number;
  children: React.ReactNode;
}

export function BottomSheet({ open, onClose, title, subtitle, height = 280, children }: Props) {
  // R3 finding #18 (W1): aria-label must go through t(), not a hardcoded literal
  const { t } = useTranslation('canvas');
  if (!open) return null;
  return (
    <div
      className="absolute left-0 right-0 bottom-0 bg-card-bg border-t border-border shadow-[0_-8px_16px_rgba(0,0,0,0.08)] flex flex-col z-30"
      style={{ height }}
      data-testid="bottom-sheet"
    >
      <header className="flex items-center justify-between px-3 py-2 border-b border-border">
        <div>
          <strong className="text-[13px] text-fg">{title}</strong>
          {subtitle && <div className="text-[10px] text-muted-fg">{subtitle}</div>}
        </div>
        <IconButton type="button" onClick={onClose} aria-label={t('dataMapper.bottomSheet.close')}>
          <X data-slot="icon" size={14} />
        </IconButton>
      </header>
      <div className="flex-1 overflow-auto">{children}</div>
    </div>
  );
}
