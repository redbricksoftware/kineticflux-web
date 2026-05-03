import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  height?: number;
  children: React.ReactNode;
}

export function BottomSheet({ open, onClose, title, subtitle, height = 280, children }: Props) {
  if (!open) return null;
  return (
    <div
      className="absolute left-0 right-0 bottom-0 bg-white border-t border-zinc-200 shadow-[0_-8px_16px_rgba(0,0,0,0.08)] flex flex-col z-30"
      style={{ height }}
      data-testid="bottom-sheet"
    >
      <header className="flex items-center justify-between px-3 py-2 border-b border-zinc-200">
        <div>
          <strong className="text-[13px]">{title}</strong>
          {subtitle && <div className="text-[10px] text-zinc-500">{subtitle}</div>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-zinc-700">
          <X size={14} />
        </button>
      </header>
      <div className="flex-1 overflow-auto">{children}</div>
    </div>
  );
}
