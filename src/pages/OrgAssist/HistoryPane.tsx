/* eslint-disable react-refresh/only-export-components -- co-locates the testable groupByRecency helper with HistoryPane; splitting a single pure function into its own file for this adds indirection with no benefit */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { useNavigate } from 'react-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { fetchOrgConversations, deleteOrgConversation } from '@/api/orgAssist';
import type { AssistConversationSummaryDTO } from '@/api/assist/types';
import { PrimaryButton, SecondaryButton, IconButton } from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { useOrgAssistStore } from '@/stores/orgAssistStore';

type GroupKey = 'today' | 'yesterday' | 'previous7Days' | 'older';
const GROUP_ORDER: GroupKey[] = ['today', 'yesterday', 'previous7Days', 'older'];

export function groupByRecency(items: AssistConversationSummaryDTO[], now: Date): Record<GroupKey, AssistConversationSummaryDTO[]> {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(now);
  const dayMs = 86_400_000;
  const out: Record<GroupKey, AssistConversationSummaryDTO[]> = { today: [], yesterday: [], previous7Days: [], older: [] };
  for (const it of items) {
    const ts = startOfDay(new Date(it.updatedAt));
    if (ts >= today) out.today.push(it);
    else if (ts >= today - dayMs) out.yesterday.push(it);
    else if (ts >= today - 7 * dayMs) out.previous7Days.push(it);
    else out.older.push(it);
  }
  return out;
}

interface HistoryPaneProps {
  orgId: string;
  activeConversationId: string | null;
}

export function HistoryPane({ orgId, activeConversationId }: HistoryPaneProps) {
  const { t } = useTranslation('org-assist');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const streaming = useOrgAssistStore((s) => s.streaming);
  const resetConversation = useOrgAssistStore((s) => s.resetConversation);

  const q = useInfiniteQuery({
    queryKey: ['org-assist-conversations', orgId],
    queryFn: ({ pageParam }) => fetchOrgConversations(orgId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(orgId),
  });

  const del = useMutation({
    mutationFn: (conversationId: string) => deleteOrgConversation(orgId, conversationId),
    onSuccess: (_data, conversationId) => {
      void queryClient.invalidateQueries({ queryKey: ['org-assist-conversations', orgId] });
      if (conversationId === activeConversationId) {
        resetConversation();
        void navigate('/assist');
      }
    },
    onError: (err) => {
      useAlertStore.getState().push({ variant: 'error', title: t('error.deleteFailed'), description: refusalReasonOf(err, t) });
    },
  });

  const items = useMemo(() => (q.data?.pages ?? []).flatMap((p) => p.items), [q.data]);
  const groups = useMemo(() => groupByRecency(items, new Date()), [items]);

  const onNewChat = () => {
    resetConversation();
    void navigate('/assist');
  };

  const onDelete = (conversationId: string) => {
    if (!window.confirm(t('history.deleteConfirm'))) return;
    del.mutate(conversationId);
  };

  return (
    <aside
      className="flex w-72 shrink-0 flex-col border-l border-border bg-sidebar-bg"
      data-testid="org-assist-history-pane"
      aria-label={t('history.title')}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-3">
        <span className="text-sm font-semibold text-fg">{t('history.title')}</span>
        <PrimaryButton type="button" onClick={onNewChat} disabled={streaming !== null} data-testid="org-assist-new-chat">
          <Plus size={13} aria-hidden="true" />
          {t('history.newChat')}
        </PrimaryButton>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {items.length === 0 && q.isError && (
          <div role="alert" className="mt-6 space-y-2 text-center text-xs text-muted-fg">
            <p>{t('history.loadFailed')}</p>
            <SecondaryButton type="button" disabled={q.isFetching} onClick={() => void q.refetch()}>{t('error.retry')}</SecondaryButton>
          </div>
        )}
        {items.length === 0 && q.isSuccess && (
          <p className="mt-6 text-center text-xs text-muted-fg">{t('history.empty')}</p>
        )}
        {GROUP_ORDER.map((g) =>
          groups[g].length === 0 ? null : (
            <section key={g} className="mb-3">
              <h3 className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-fg">{t(`history.${g}`)}</h3>
              <ul className="space-y-0.5">
                {groups[g].map((it) => (
                  <li key={it.id} className="group relative">
                    {/* eslint-disable-next-line no-restricted-syntax -- history row is an active/inactive/disabled state-machine className (bg-muted when selected, dimmed while streaming); no intent variant covers a full-width list-row nav button */}
                    <button
                      type="button"
                      onClick={streaming !== null ? undefined : () => void navigate(`/assist/${it.id}`)}
                      aria-disabled={streaming !== null ? 'true' : undefined}
                      title={streaming !== null ? t('history.disabledWhileStreaming') : undefined}
                      className={`w-full truncate rounded-md px-2 py-1.5 pr-8 text-left text-sm transition-colors ${
                        it.id === activeConversationId ? 'bg-muted font-medium text-fg' : 'text-fg hover:bg-muted'
                      } ${streaming !== null ? 'cursor-not-allowed opacity-50' : ''}`}
                      aria-current={it.id === activeConversationId ? 'true' : undefined}
                    >
                      {it.title ?? t('history.untitled')}
                    </button>
                    {/* FIX (final-review R7, micro-round): row navigation already locks
                        while streaming, but this delete kebab did not — deleting the
                        ACTIVE conversation mid-turn triggered resetConversation() +
                        navigate('/assist') underneath a live stream. Locked the same
                        way "New chat" is (native disabled, since IconButton is an
                        intent-layer component), reusing the row's tooltip copy. */}
                    <IconButton
                      type="button"
                      aria-label={t('history.deleteAriaLabel')}
                      onClick={() => onDelete(it.id)}
                      disabled={streaming !== null}
                      title={streaming !== null ? t('history.disabledWhileStreaming') : undefined}
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-muted-fg opacity-0 transition-opacity hover:text-destructive focus:opacity-100 group-hover:opacity-100"
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}
        {q.isFetchNextPageError && !q.isFetchingNextPage && (
          <p role="alert" className="px-2 pt-1 text-center text-xs text-red-600 dark:text-red-400">{t('history.loadMoreFailed')}</p>
        )}
        {q.hasNextPage && (
          // eslint-disable-next-line no-restricted-syntax -- plain inline "load more" pagination trigger; the intent buttons' fixed background/padding don't fit this text-only affordance
          <button
            type="button"
            onClick={() => void q.fetchNextPage()}
            disabled={q.isFetchingNextPage}
            className="mt-1 w-full rounded-md px-2 py-1.5 text-center text-xs text-muted-fg hover:bg-muted"
          >
            {t('history.loadMore')}
          </button>
        )}
      </div>
    </aside>
  );
}
