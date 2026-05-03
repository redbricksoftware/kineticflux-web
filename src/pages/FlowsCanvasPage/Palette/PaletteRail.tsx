import { Plus } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onToggle: () => void;
}

export function PaletteRail({ isOpen, onToggle }: Props) {
  return (
    <div className="w-10 bg-zinc-900 text-white flex flex-col items-center py-2 gap-2">
      <button
        type="button"
        aria-label="Add component"
        aria-pressed={isOpen}
        onClick={onToggle}
        className="w-8 h-8 rounded flex items-center justify-center hover:bg-zinc-700"
      >
        <Plus size={16} />
      </button>
    </div>
  );
}
