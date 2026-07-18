import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { TodoRow } from './TodoRow';

export interface CompletedGroupProps {
  items: FlowTodoItemRead[];
  canEdit: boolean;
  selectedId: string | null;
  onToggle: (item: FlowTodoItemRead) => void;
  onDelete: (item: FlowTodoItemRead) => void;
  onSelect: (item: FlowTodoItemRead) => void;
}

export function CompletedGroup({ items, canEdit, selectedId, onToggle, onDelete, onSelect }: CompletedGroupProps) {
  const { t } = useTranslation('canvas');
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      {/* eslint-disable-next-line no-restricted-syntax -- collapse-toggle for the completed-items group; aria-expanded disclosure; no intent toggle variant exists */}
      <button
        type="button"
        data-testid="todos-completed-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center gap-1 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        <ChevronRight className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`} />
        {t('todos.completed.heading', { count: items.length })}
      </button>
      {expanded && (
        <ul className="mt-2 space-y-1.5 opacity-75">
          {items.map((item) => (
            <TodoRow
              key={item.flowTodoItemId}
              item={item}
              canEdit={canEdit}
              selected={selectedId === item.flowTodoItemId}
              sortable={false}
              onSelect={() => onSelect(item)}
              onToggle={() => onToggle(item)}
              onDelete={() => onDelete(item)}
              onAssist={() => undefined}
              assistEnabled={false}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
