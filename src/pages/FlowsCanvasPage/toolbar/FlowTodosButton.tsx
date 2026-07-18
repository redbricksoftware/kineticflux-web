import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useFlowTodos } from '@/api/flow-todos/useFlowTodos';
import { FlowTodosModal } from '@/modals/FlowTodosModal';
import { PillQuietButton } from './pill/pillAtoms';

/**
 * Always-present Section A icon: opens the flow-scoped Todos & Ideas modal.
 * Badge = count of open (uncompleted) items; hidden at zero. The list query
 * doubles as the modal's data source, so opening is instant on cached data.
 */
export function FlowTodosButton({ orgId, flowId, canEdit }: { orgId: string; flowId: string; canEdit: boolean }) {
  const { t } = useTranslation('canvas');
  const [open, setOpen] = useState(false);
  const { data } = useFlowTodos(orgId, flowId);
  const openCount = data?.filter((i) => i.completedAt === null).length ?? 0;

  return (
    <>
      <PillQuietButton
        iconOnly
        active={open}
        aria-pressed={open}
        aria-label={t('todos.buttonLabel')}
        title={t('todos.buttonLabel')}
        data-testid="flow-todos-button"
        className="relative"
        onClick={() => setOpen(true)}
      >
        <ClipboardList className="h-4 w-4" />
        {openCount > 0 && (
          <span
            data-testid="flow-todos-badge"
            aria-label={t('todos.badgeAria', { count: openCount })}
            className="absolute -top-0.5 -right-0.5 min-w-[14px] rounded-full bg-indigo-600 px-1 text-center text-[9px] leading-[14px] font-semibold text-white"
          >
            {openCount > 99 ? '99+' : openCount}
          </span>
        )}
      </PillQuietButton>
      <FlowTodosModal open={open} onClose={() => setOpen(false)} orgId={orgId} flowId={flowId} canEdit={canEdit} />
    </>
  );
}
